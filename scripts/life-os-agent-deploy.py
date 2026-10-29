#!/usr/bin/python3
"""Deploy-account-owned, fixed-service GitHub Actions deployment entrypoint (Python 3.12)."""
import copy
import fcntl
import gzip
import hashlib
import http.client
import json
import os
from pathlib import Path, PurePosixPath
import re
import signal
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

REPOSITORY = "dielenol/BASE"
REPOSITORY_ID = 1300047178
HOSTNAME = "vmi3243154"
SERVICE = "life-os-agent-worker"
DEPLOY_UID = 1000
PRIVATE = Path("/home/deploy/.local/libexec/life-os-agent-deploy")
CONFIG = PRIVATE / "config.json"
ENTRYPOINT = PRIVATE / "deploy.py"
LOCK = PRIVATE / "deploy.lock"
API = "https://api.github.com/repos/" + REPOSITORY
CONTEXT_LABEL = "io.life-os.agent-worker.context-sha256"
REVISION_LABEL = "io.life-os.agent-worker.source-revision"
OWN_LABELS = (CONTEXT_LABEL, REVISION_LABEL)
ROOT_FILES = {"package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".dockerignore"}
APP = "apps/life-os-agent-worker"
MAX_INPUT = 8192
MAX_ARCHIVE = 64 * 1024 * 1024
MAX_EXPANDED = 256 * 1024 * 1024
MAX_FILES = 20_000
SHA = re.compile(r"[0-9a-f]{40}\Z")
HASH = re.compile(r"[0-9a-f]{64}\Z")
CHILD_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/home/deploy", "LANG": "C.UTF-8"}


class DeployError(Exception):
    """Only fixed, non-sensitive error codes may leave this process."""


class Deadline:
    def __init__(self, seconds):
        self.until = time.monotonic() + seconds

    def remaining(self, cap=None):
        remaining = self.until - time.monotonic()
        if remaining <= 0:
            raise DeployError("deadline_exceeded")
        return min(remaining, cap) if cap is not None else remaining


def parse_request(raw):
    if len(raw) > MAX_INPUT:
        raise DeployError("request_too_large")
    try:
        value = json.loads(raw)
    except (ValueError, UnicodeError):
        raise DeployError("invalid_request") from None
    if not isinstance(value, dict) or set(value) != {"sha", "runId", "runAttempt", "token"}:
        raise DeployError("invalid_request")
    if not isinstance(value["sha"], str) or not SHA.fullmatch(value["sha"]):
        raise DeployError("invalid_sha")
    if not isinstance(value["runId"], str) or not re.fullmatch(r"[1-9][0-9]{0,19}", value["runId"]):
        raise DeployError("invalid_run")
    if type(value["runAttempt"]) is not int or not 1 <= value["runAttempt"] <= 999_999:
        raise DeployError("invalid_attempt")
    if not isinstance(value["token"], str) or not re.fullmatch(r"[A-Za-z0-9_\.\-]{20,4096}", value["token"]):
        raise DeployError("invalid_token")
    return value


def read_config(path=CONFIG):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        info = os.fstat(descriptor)
        if info.st_uid != DEPLOY_UID or not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_nlink != 1:
            raise DeployError("unsafe_config")
        raw = os.read(descriptor, 1025)
        if len(raw) > 1024:
            raise DeployError("unsafe_config")
        value = json.loads(raw)
        if not isinstance(value, dict) or set(value) != {"serviceId"} or not isinstance(value["serviceId"], str) or not re.fullmatch(r"[a-z0-9]{25}", value["serviceId"]):
            raise DeployError("unsafe_config")
        return value["serviceId"]
    finally:
        os.close(descriptor)


def identity(value):
    return (isinstance(value, dict) and type(value.get("id")) is int
            and value["id"] == REPOSITORY_ID and value.get("full_name") == REPOSITORY
            and value.get("private") is True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise DeployError("unexpected_api_redirect")


class ArchiveRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, sha):
        self.source = API + "/tarball/" + sha
        self.paths = {f"/{REPOSITORY}/legacy.tar.gz/{sha}", f"/{REPOSITORY}/tar.gz/{sha}"}

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urlsplit(newurl)
        if (req.full_url != self.source or code not in (301, 302, 303, 307, 308)
                or target.scheme != "https" or target.netloc != "codeload.github.com"
                or target.path not in self.paths or target.fragment):
            raise DeployError("unexpected_archive_redirect")
        # A private archive may have a signed query. Never forward API auth.
        return urllib.request.Request(newurl, headers={"User-Agent": "life-os-agent-deploy", "Accept": "application/octet-stream"})


class GitHub:
    def __init__(self, token, deadline):
        self.token, self.deadline = token, deadline

    def open(self, path, redirect=None):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), redirect or NoRedirect())
        request = urllib.request.Request(API + path, headers={
            "Authorization": "Bearer " + self.token, "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "life-os-agent-deploy"})
        try:
            response = opener.open(request, timeout=self.deadline.remaining(20))
            if response.status != 200:
                response.close()
                raise DeployError("github_api_unavailable")
            return response
        except (OSError, urllib.error.HTTPError, urllib.error.URLError):
            raise DeployError("github_api_unavailable") from None

    def json(self, path):
        with self.open(path) as response:
            raw = response.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            raise DeployError("github_response_too_large")
        try:
            return json.loads(raw)
        except (ValueError, UnicodeError):
            raise DeployError("github_invalid_response") from None

    def main_sha(self):
        value = self.json("/git/ref/heads/main")
        if not isinstance(value, dict):
            raise DeployError("invalid_main_reference")
        obj = value.get("object", {})
        sha = obj.get("sha")
        if (value.get("ref") != "refs/heads/main" or obj.get("type") != "commit"
                or not isinstance(sha, str) or not SHA.fullmatch(sha)):
            raise DeployError("invalid_main_reference")
        return sha

    def validate(self, request):
        repository = self.json("")
        if not identity(repository) or repository.get("default_branch") != "main" or repository.get("archived") is not False:
            raise DeployError("repository_identity_mismatch")
        run = self.json("/actions/runs/" + request["runId"])
        if (not isinstance(run, dict) or str(run.get("id")) != request["runId"]
                or run.get("run_attempt") != request["runAttempt"] or run.get("head_sha") != request["sha"]
                or run.get("head_branch") != "main" or run.get("event") not in ("push", "workflow_dispatch")
                or run.get("path") != ".github/workflows/ci.yml"
                or not identity(run.get("repository")) or not identity(run.get("head_repository"))):
            raise DeployError("run_identity_mismatch")
        # The attempt-scoped endpoint binds jobs to the requested attempt; the
        # documented job schema does not require a run_attempt field.
        quality = []
        for page in range(1, 11):
            result = self.json(f'/actions/runs/{request["runId"]}/attempts/{request["runAttempt"]}/jobs?per_page=100&page={page}')
            jobs = result.get("jobs") if isinstance(result, dict) else None
            if not isinstance(jobs, list) or len(jobs) > 100:
                raise DeployError("invalid_quality_jobs")
            quality.extend(job for job in jobs if isinstance(job, dict) and job.get("name") == "quality")
            if len(jobs) < 100:
                break
        else:
            raise DeployError("too_many_jobs")
        if (len(quality) != 1 or quality[0].get("status") != "completed" or quality[0].get("conclusion") != "success"
                or str(quality[0].get("run_id")) != request["runId"]
                or quality[0].get("run_attempt", request["runAttempt"]) != request["runAttempt"]
                or quality[0].get("head_sha") != request["sha"]):
            raise DeployError("quality_not_successful")
        return self.main_sha() == request["sha"]

    def archive(self, sha, destination):
        total = 0
        with self.open("/tarball/" + sha, ArchiveRedirect(sha)) as source, destination.open("xb") as output:
            while True:
                self.deadline.remaining()
                chunk = source.read(64 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_ARCHIVE:
                    raise DeployError("archive_too_large")
                output.write(chunk)


class BoundedReader:
    def __init__(self, source):
        self.source, self.total = source, 0

    def read(self, size=-1):
        value = self.source.read(min(size, MAX_EXPANDED + 1) if size >= 0 else MAX_EXPANDED + 1)
        self.total += len(value)
        if self.total > MAX_EXPANDED:
            raise DeployError("expanded_archive_too_large")
        return value


def extract_context(archive, destination):
    """Never use extractall: ignore unrelated files and reject unsafe metadata."""
    seen, selected, root = set(), set(), None
    expanded, count = 0, 0
    with gzip.open(archive, "rb") as compressed:
        with tarfile.open(fileobj=BoundedReader(compressed), mode="r|") as contents:
            for member in contents:
                count += 1
                expanded += member.size
                name = member.name.rstrip("/")
                parts = name.split("/")
                if (count > MAX_FILES or expanded > MAX_EXPANDED or member.size < 0
                        or len(name) > 512 or not name or "\\" in name or "\0" in name
                        or any(part in ("", ".", "..") for part in parts)
                        or not re.fullmatch(r"[A-Za-z0-9_.-]+", parts[0])
                        or not (member.isfile() or member.isdir()) or member.mode & 0o7002):
                    raise DeployError("unsafe_archive")
                if root is None:
                    root = parts[0]
                if parts[0] != root or name in seen:
                    raise DeployError("unsafe_archive")
                seen.add(name)
                relative = str(PurePosixPath(*parts[1:])) if len(parts) > 1 else ""
                allowed = relative in ROOT_FILES or relative == APP or relative.startswith(APP + "/")
                if not allowed:
                    continue
                target = destination / relative
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                if relative in selected:
                    raise DeployError("unsafe_archive")
                target.parent.mkdir(parents=True, exist_ok=True)
                source = contents.extractfile(member)
                if source is None:
                    raise DeployError("unsafe_archive")
                with source, target.open("xb") as output:
                    remaining = member.size
                    while remaining:
                        chunk = source.read(min(remaining, 64 * 1024))
                        if not chunk:
                            raise DeployError("truncated_archive")
                        output.write(chunk)
                        remaining -= len(chunk)
                # Git archives commonly use 0664/0775; normalize group writes
                # inside the private directory instead of trusting archive modes.
                target.chmod(0o755 if member.mode & 0o111 else 0o644)
                selected.add(relative)
    if not ROOT_FILES.issubset(selected) or not {APP + "/Dockerfile", APP + "/package.json"}.issubset(selected):
        raise DeployError("incomplete_build_context")
    digest = hashlib.sha256()
    for relative in sorted(selected):
        target = destination / relative
        digest.update(relative.encode() + b"\0" + str(target.stat().st_mode & 0o777).encode() + b"\0" + str(target.stat().st_size).encode() + b"\0")
        digest.update(hashlib.sha256(target.read_bytes()).digest())
    return digest.hexdigest()


def invariant(spec):
    value = copy.deepcopy(spec)
    value["TaskTemplate"]["ContainerSpec"].pop("Image", None)
    labels = value.get("Labels", {})
    for key in OWN_LABELS:
        labels.pop(key, None)
    if not labels:
        value.pop("Labels", None)
    return value


def service_policy(service, service_id):
    spec = service.get("Spec", {})
    template = spec.get("TaskTemplate", {})
    container = template.get("ContainerSpec", {})
    constraints = template.get("Placement", {}).get("Constraints", [])
    if (service.get("ID") != service_id or spec.get("Name") != SERVICE
            or spec.get("Mode", {}).get("Replicated", {}).get("Replicas") != 1
            or f"node.hostname=={HOSTNAME}" not in [re.sub(r"\s", "", item) for item in constraints]
            or container.get("StopGracePeriod") != 30_000_000_000
            or any(item.startswith("LIFE_OS_AGENT_SOURCE_REVISION=") for item in container.get("Env", []))):
        raise DeployError("service_policy_mismatch")
    for key in ("UpdateConfig", "RollbackConfig"):
        value = spec.get(key, {})
        if value.get("Order") != "stop-first" or value.get("Parallelism") != 1 or value.get("Monitor") != 30_000_000_000:
            raise DeployError("service_policy_mismatch")
    if spec["UpdateConfig"].get("FailureAction") != "rollback":
        raise DeployError("service_policy_mismatch")
    return spec


READY_SCRIPT = """(async()=>{try{const r=await fetch('http://127.0.0.1:3003/readyz',{signal:AbortSignal.timeout(4000)});const text=await r.text();if(text.length>4096)process.exit(1);const b=JSON.parse(text);console.log(JSON.stringify({httpStatus:r.status,status:b.status,wakeProtocol:b.wakeProtocol,idlePollMs:b.idlePollMs,sourceRevision:b.sourceRevision}));}catch{process.exit(1)}})()"""


class Docker:
    def __init__(self, service_id, deadline):
        self.service_id, self.deadline = service_id, deadline
        self.node_id = None

    def command(self, args, cap=30, output=True):
        try:
            result = subprocess.run(["/usr/bin/docker", "--host", "unix:///var/run/docker.sock", *args], env=CHILD_ENV, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.PIPE if output else subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, timeout=self.deadline.remaining(cap), check=False)
        except (OSError, subprocess.TimeoutExpired):
            raise DeployError("docker_command_failed") from None
        if result.returncode != 0 or (output and len(result.stdout) > 2 * 1024 * 1024):
            raise DeployError("docker_command_failed")
        return result.stdout.decode() if output else ""

    def json(self, args):
        try:
            return json.loads(self.command(args))
        except (ValueError, UnicodeError):
            raise DeployError("invalid_docker_response") from None

    def service(self):
        values = self.json(["service", "inspect", self.service_id])
        if not isinstance(values, list) or len(values) != 1:
            raise DeployError("invalid_service")
        service_policy(values[0], self.service_id)
        return values[0]

    def verify_node(self):
        ids = self.command(["node", "ls", "--quiet"]).split()
        if len(ids) != 1:
            raise DeployError("single_node_required")
        node = self.json(["node", "inspect", ids[0]])[0]
        if (node.get("Description", {}).get("Hostname") != HOSTNAME
                or node.get("Status", {}).get("State") != "ready"
                or node.get("Spec", {}).get("Availability") != "active"):
            raise DeployError("node_identity_mismatch")
        self.node_id = ids[0]

    def image(self, name):
        values = self.json(["image", "inspect", name])
        if not isinstance(values, list) or len(values) != 1 or not re.fullmatch(r"sha256:[0-9a-f]{64}", values[0].get("Id", "")):
            raise DeployError("invalid_image")
        return values[0]

    def assert_unchanged(self, baseline):
        service = self.service()
        if invariant(service["Spec"]) != invariant(baseline):
            raise DeployError("service_configuration_changed")
        return service

    def ready(self, revision, image_id, baseline):
        service = self.assert_unchanged(baseline)
        if self.image(service["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"])["Id"] != image_id:
            return False
        if service.get("UpdateStatus", {}).get("State") not in ("completed", "rollback_completed"):
            return False
        tasks = self.command(["service", "ps", self.service_id, "--no-trunc", "--filter", "desired-state=running", "--format", "{{.ID}}"]).split()
        if len(tasks) != 1:
            return False
        task = self.json(["inspect", "--type", "task", tasks[0]])[0]
        if task.get("ServiceID") != self.service_id or task.get("NodeID") != self.node_id or task.get("Status", {}).get("State") != "running":
            return False
        container_id = task.get("Status", {}).get("ContainerStatus", {}).get("ContainerID", "")
        if not re.fullmatch(r"[0-9a-f]{64}", container_id):
            return False
        container = self.json(["container", "inspect", container_id])[0]
        labels = container.get("Config", {}).get("Labels", {})
        if (container.get("Image") != image_id or container.get("State", {}).get("Running") is not True
                or labels.get("com.docker.swarm.service.id") != self.service_id or labels.get("com.docker.swarm.task.id") != tasks[0]):
            return False
        try:
            ready = self.json(["exec", container_id, "node", "-e", READY_SCRIPT])
        except DeployError:
            return False
        return (ready.get("httpStatus") == 200 and ready.get("status") == "ok"
                and ready.get("wakeProtocol") == 2 and ready.get("idlePollMs") == 3_600_000 and ready.get("sourceRevision") == revision)

    def wait_ready(self, revision, image_id, baseline, seconds):
        deadline = Deadline(min(seconds, self.deadline.remaining()))
        while True:
            try:
                if self.ready(revision, image_id, baseline):
                    return True
            except DeployError as error:
                if str(error) == "service_configuration_changed":
                    raise
            try:
                time.sleep(min(3, deadline.remaining()))
            except DeployError:
                return False

    def update(self, image, labels, expected):
        # A CLI update re-reads the service and can absorb another operator's
        # change. Bind the full preserved spec to the inspected Swarm version.
        version = expected.get("Version", {}).get("Index")
        if type(version) is not int or version < 1:
            raise DeployError("invalid_service_version")
        spec = copy.deepcopy(expected["Spec"])
        spec["TaskTemplate"]["ContainerSpec"]["Image"] = image
        spec_labels = spec.setdefault("Labels", {})
        for key in OWN_LABELS:
            if key in labels:
                spec_labels[key] = labels[key]
            else:
                spec_labels.pop(key, None)
        connection = http.client.HTTPConnection("localhost", timeout=self.deadline.remaining(45))
        transport = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            transport.settimeout(self.deadline.remaining(45))
            transport.connect("/var/run/docker.sock")
            connection.sock = transport
            connection.request("POST", f"/v1.47/services/{self.service_id}/update?version={version}",
                               body=json.dumps(spec).encode(), headers={"Content-Type": "application/json"})
            response = connection.getresponse()
            response.read(4096)
            if response.status == 409:
                raise DeployError("service_version_conflict")
            if response.status != 200:
                raise DeployError("docker_update_failed")
        except (OSError, http.client.HTTPException):
            raise DeployError("docker_update_failed") from None
        finally:
            connection.close()
            transport.close()

    def pin_previous(self, image_id):
        # Rebuilding an unhealthy same-SHA tag must not overwrite rollback identity.
        name = SERVICE + ":rollback-" + image_id.removeprefix("sha256:")
        existing = self.command(["image", "ls", "--quiet", "--no-trunc", name]).split()
        if existing and existing != [image_id]:
            raise DeployError("rollback_image_identity_mismatch")
        if not existing:
            self.command(["image", "tag", image_id, name], output=False)
        if self.image(name)["Id"] != image_id:
            raise DeployError("rollback_image_identity_mismatch")
        return name

    def build(self, context, sha, context_hash):
        # Never overwrite the tag referenced by a live/prior Swarm spec, even
        # when rebuilding the same SHA after an unhealthy deployment.
        build_name = SERVICE + ":build-" + sha
        self.command(["build", "--tag", build_name, "--build-arg", "SOURCE_COMMIT=" + sha,
                      "--label", CONTEXT_LABEL + "=" + context_hash, "--label", REVISION_LABEL + "=" + sha,
                      "--file", str(context / APP / "Dockerfile"), str(context)], cap=480, output=False)
        built = self.image(build_name)
        name = SERVICE + ":image-" + built["Id"].removeprefix("sha256:")
        self.command(["image", "tag", built["Id"], name], output=False)
        if self.image(name)["Id"] != built["Id"]:
            raise DeployError("built_image_identity_mismatch")
        self.command(["image", "rm", build_name], output=False)
        return name, built


def image_revision(image):
    revision = (image.get("Config", {}).get("Labels") or {}).get(REVISION_LABEL)
    if not revision:
        values = [item.split("=", 1)[1] for item in image.get("Config", {}).get("Env", []) if item.startswith("LIFE_OS_AGENT_SOURCE_REVISION=")]
        revision = values[0] if len(values) == 1 else None
    return revision if isinstance(revision, str) and SHA.fullmatch(revision) else None


def reconcile(request, github, docker, directory):
    if not github.validate(request):
        return "superseded"
    docker.verify_node()
    before = docker.service()
    baseline = before["Spec"]
    previous_name = baseline["TaskTemplate"]["ContainerSpec"]["Image"]
    previous_image = docker.image(previous_name)
    previous_revision = image_revision(previous_image)
    archive = directory / "source.tar.gz"
    github.archive(request["sha"], archive)
    context = directory / "context"
    context.mkdir()
    context_hash = extract_context(archive, context)
    labels = baseline.get("Labels", {})
    image_labels = previous_image.get("Config", {}).get("Labels") or {}
    if (labels.get(CONTEXT_LABEL) == context_hash and image_labels.get(CONTEXT_LABEL) == context_hash
            and previous_revision and labels.get(REVISION_LABEL) == previous_revision
            and image_labels.get(REVISION_LABEL) == previous_revision
            and docker.ready(previous_revision, previous_image["Id"], baseline)):
        if github.main_sha() != request["sha"]:
            return "superseded"
        return "unchanged_ready source_revision=" + previous_revision + " current_main=" + request["sha"]
    if github.main_sha() != request["sha"]:
        return "superseded"
    rollback_name = docker.pin_previous(previous_image["Id"])
    image_name, image = docker.build(context, request["sha"], context_hash)
    if (image_revision(image) != request["sha"] or (image.get("Config", {}).get("Labels") or {}).get(CONTEXT_LABEL) != context_hash):
        raise DeployError("built_image_identity_mismatch")
    # A concurrent operator or Dokploy edit cannot silently be absorbed.
    current = docker.assert_unchanged(baseline)
    if current["Spec"] != baseline:
        raise DeployError("service_changed_during_build")
    if not github.validate(request):
        return "superseded"
    old_labels = {key: labels[key] for key in OWN_LABELS if key in labels}
    try:
        docker.update(image_name, {CONTEXT_LABEL: context_hash, REVISION_LABEL: request["sha"]}, current)
        if not docker.wait_ready(request["sha"], image["Id"], baseline, 180):
            raise DeployError("new_revision_not_ready")
        after = docker.assert_unchanged(baseline)
        if any(after["Spec"].get("Labels", {}).get(key) != value for key, value in {CONTEXT_LABEL: context_hash, REVISION_LABEL: request["sha"]}.items()):
            raise DeployError("deployment_labels_mismatch")
        return "deployed_ready"
    except BaseException:
        # Reserve a fresh bounded rollback window even after the deploy deadline.
        docker.deadline = Deadline(180)
        try:
            rollback_state = docker.assert_unchanged(baseline)
            rollback_spec = rollback_state["Spec"]
            actual_image = rollback_spec["TaskTemplate"]["ContainerSpec"]["Image"]
            actual_labels = {key: rollback_spec.get("Labels", {})[key] for key in OWN_LABELS if key in rollback_spec.get("Labels", {})}
            # Swarm may already have rolled back. Otherwise only replace our
            # own exact image/labels; never overwrite a later operator deploy.
            if actual_image == previous_name and actual_labels == old_labels:
                pass
            elif actual_image == image_name and actual_labels == {CONTEXT_LABEL: context_hash, REVISION_LABEL: request["sha"]}:
                docker.update(rollback_name, old_labels, rollback_state)
            else:
                raise DeployError("deployment_failed_concurrent_change")
            if previous_revision and docker.wait_ready(previous_revision, previous_image["Id"], baseline, 150):
                raise DeployError("deployment_failed_rollback_ready")
        except DeployError as error:
            if str(error) in ("deployment_failed_rollback_ready", "deployment_failed_concurrent_change", "service_version_conflict"):
                raise
        raise DeployError("deployment_failed_rollback_unverified") from None


def acquire_lock(deadline):
    descriptor = os.open(LOCK, os.O_RDWR | os.O_CREAT | os.O_CLOEXEC | os.O_NOFOLLOW, 0o600)
    info = os.fstat(descriptor)
    if info.st_uid != DEPLOY_UID or not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_nlink != 1:
        os.close(descriptor)
        raise DeployError("unsafe_lock")
    until = Deadline(min(45, deadline.remaining()))
    while True:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return descriptor
        except BlockingIOError:
            try:
                time.sleep(min(1, until.remaining()))
            except DeployError:
                os.close(descriptor)
                raise DeployError("deploy_lock_busy") from None


def interrupted(_number, _frame):
    raise DeployError("interrupted")


def main():
    # CI commands and all uploaded paths/options are deliberately not interpreted.
    if os.geteuid() != DEPLOY_UID or os.environ.get("SSH_ORIGINAL_COMMAND") != "deploy-v1" or Path(__file__) != ENTRYPOINT:
        raise DeployError("forced_command_required")
    info = ENTRYPOINT.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != DEPLOY_UID or info.st_mode & 0o022:
        raise DeployError("unsafe_entrypoint")
    parent = PRIVATE.lstat()
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid != DEPLOY_UID or parent.st_mode & 0o077:
        raise DeployError("unsafe_entrypoint_directory")
    for number in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGALRM):
        signal.signal(number, interrupted)
    signal.alarm(1020)  # Less than the CI SSH/job limits, including rollback.
    deadline = Deadline(780)
    request = parse_request(sys.stdin.buffer.read(MAX_INPUT + 1))
    service_id = read_config()
    descriptor = acquire_lock(deadline)
    try:
        with tempfile.TemporaryDirectory(prefix="life-os-agent-deploy-") as temporary:
            os.chmod(temporary, 0o700)
            result = reconcile(request, GitHub(request["token"], deadline), Docker(service_id, deadline), Path(temporary))
        print("agent_deploy: " + result, flush=True)
    finally:
        os.close(descriptor)


if __name__ == "__main__":
    try:
        main()
    except BaseException as error:
        # Neither exception messages from tools nor private API/ready bodies escape.
        code = str(error) if isinstance(error, DeployError) else "internal_error"
        try:
            print("agent_deploy_failed: " + code, file=sys.stderr, flush=True)
        except OSError:
            pass
        sys.exit(1)
