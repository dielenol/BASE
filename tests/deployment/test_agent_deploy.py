"""Offline behavior tests for the forced-command entrypoint; no Docker/DB/API access."""
import copy
import importlib.util
import io
import json
import os
import signal
import stat
from pathlib import Path
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("agent_deploy", ROOT / "scripts/life-os-agent-deploy.py")
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)
SHA = "a" * 40
OLD = "b" * 40
IMAGE_ID = "sha256:" + "1" * 64
OLD_ID = "sha256:" + "2" * 64
SERVICE_ID = "d117gxwdhwg946btpuqvmrax4"
TOKEN = "fixture_token_must_never_be_logged_123456"
REQUEST = {"sha": SHA, "runId": "12345", "runAttempt": 2, "token": TOKEN}
REPO = {"id": deploy.REPOSITORY_ID, "full_name": deploy.REPOSITORY, "private": True,
        "default_branch": "main", "archived": False}


def archive_bytes(extra=(), code="hello"):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as archive:
        files = {"package.json": "{}", "pnpm-lock.yaml": "lockfileVersion: 9", "pnpm-workspace.yaml": "packages: []",
                 ".dockerignore": ".git\n", deploy.APP + "/Dockerfile": "FROM node:24", deploy.APP + "/package.json": "{}",
                 deploy.APP + "/src/index.ts": code, "src/unrelated.ts": "ignored"}
        for name, content in files.items():
            info = tarfile.TarInfo("source/" + name)
            info.mode, info.size = 0o644, len(content)
            archive.addfile(info, io.BytesIO(content.encode()))
        for name, kind, mode, content in extra:
            info = tarfile.TarInfo(name)
            info.type, info.mode = kind, mode
            if kind == tarfile.REGTYPE:
                info.size = len(content)
                archive.addfile(info, io.BytesIO(content))
            else:
                info.linkname = "../outside"
                archive.addfile(info)
    return output.getvalue()


def extract_fixture(raw):
    with tempfile.TemporaryDirectory() as temporary:
        path = Path(temporary)
        (path / "source.gz").write_bytes(raw)
        destination = path / "context"
        destination.mkdir()
        result = deploy.extract_context(path / "source.gz", destination)
        names = sorted(str(value.relative_to(destination)) for value in destination.rglob("*") if value.is_file())
        return result, names


class FakeGitHub(deploy.GitHub):
    def __init__(self):
        super().__init__(TOKEN, deploy.Deadline(30))
        self.repository = copy.deepcopy(REPO)
        self.run = {"id": 12345, "run_attempt": 2, "head_sha": SHA, "head_branch": "main", "event": "push",
                    "path": ".github/workflows/ci.yml", "status": "in_progress", "conclusion": None,
                    "repository": copy.deepcopy(REPO), "head_repository": copy.deepcopy(REPO)}
        self.jobs = [{"name": "quality", "status": "completed", "conclusion": "success", "run_id": 12345,
                      "head_sha": SHA}]
        self.head = SHA
        self.validations, self.archives = 0, 0

    def json(self, path):
        if path == "":
            return self.repository
        if path == "/actions/runs/12345":
            return self.run
        if path.startswith("/actions/runs/12345/attempts/2/jobs?"):
            return {"jobs": self.jobs}
        if path == "/git/ref/heads/main":
            return {"ref": "refs/heads/main", "object": {"type": "commit", "sha": self.head}}
        raise AssertionError("Unexpected API path: " + path)

    def validate(self, request):
        self.validations += 1
        return super().validate(request)

    def archive(self, sha, path):
        self.archives += 1
        path.write_bytes(archive_bytes())


def service_fixture():
    return {"ID": SERVICE_ID, "Version": {"Index": 42}, "UpdateStatus": {"State": "completed"}, "Spec": {
        "Name": deploy.SERVICE, "Labels": {"operator-label": "preserve"}, "Mode": {"Replicated": {"Replicas": 1}},
        "UpdateConfig": {"Order": "stop-first", "Parallelism": 1, "Monitor": 30_000_000_000, "FailureAction": "rollback"},
        "RollbackConfig": {"Order": "stop-first", "Parallelism": 1, "Monitor": 30_000_000_000},
        "TaskTemplate": {"ContainerSpec": {"Image": deploy.SERVICE + ":" + OLD, "Env": ["PRIVATE_SECRET=never-print"],
                                           "Command": ["dumb-init", "--"], "Args": ["node", "dist/index.js"],
                                           "Mounts": [{"Type": "volume", "Source": "private-codex", "Target": "/codex"}],
                                           "Secrets": [{"SecretID": "preserve-secret"}], "StopGracePeriod": 30_000_000_000},
                         "Placement": {"Constraints": ["node.hostname == " + deploy.HOSTNAME]}, "Networks": [{"Target": "private-network"}]}}}


def image_fixture(revision, image_id, context_hash=None):
    labels = {deploy.REVISION_LABEL: revision}
    if context_hash:
        labels[deploy.CONTEXT_LABEL] = context_hash
    return {"Id": image_id, "Config": {"Labels": labels, "Env": ["LIFE_OS_AGENT_SOURCE_REVISION=" + revision]}}


class FakeDocker(deploy.Docker):
    def __init__(self):
        super().__init__(SERVICE_ID, deploy.Deadline(30))
        self.current = service_fixture()
        self.old_image = image_fixture(OLD, OLD_ID)
        self.image_name, self.new_image = None, None
        self.updates, self.builds = [], 0
        self.is_ready, self.new_ready, self.old_ready = False, True, True
        self.after_build = None

    def verify_node(self):
        self.node_id = "node1"

    def service(self):
        deploy.service_policy(self.current, self.service_id)
        return copy.deepcopy(self.current)

    def image(self, name):
        if name == self.image_name:
            return self.new_image
        return self.old_image

    def ready(self, revision, image_id, baseline):
        self.assert_unchanged(baseline)
        return self.is_ready

    def pin_previous(self, image_id):
        return deploy.SERVICE + ":rollback-" + image_id.removeprefix("sha256:")

    def build(self, context, sha, context_hash):
        self.builds += 1
        self.image_name = deploy.SERVICE + ":image-" + IMAGE_ID.removeprefix("sha256:")
        self.new_image = image_fixture(sha, IMAGE_ID, context_hash)
        if self.after_build:
            self.after_build()
        return self.image_name, self.new_image

    def update(self, image, labels, expected):
        if expected["Version"] != self.current["Version"]:
            raise deploy.DeployError("service_version_conflict")
        self.current["Version"]["Index"] += 1
        self.updates.append((image, labels))
        self.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"] = image
        for key in deploy.OWN_LABELS:
            self.current["Spec"]["Labels"].pop(key, None)
        self.current["Spec"]["Labels"].update(labels)

    def wait_ready(self, revision, image_id, baseline, seconds):
        self.assert_unchanged(baseline)
        return self.new_ready if revision == SHA else self.old_ready


def reconcile(github, docker):
    with tempfile.TemporaryDirectory() as temporary:
        return deploy.reconcile(REQUEST, github, docker, Path(temporary))


class RequestAndGitHubTests(unittest.TestCase):
    def test_request_is_bounded_and_exact(self):
        self.assertEqual(deploy.parse_request(json.dumps(REQUEST).encode()), REQUEST)
        for change in ({"service": "another"}, {"sha": "bad"}, {"runId": "001"}, {"runAttempt": True}, {"token": "bad\nheader"}):
            value = {**REQUEST, **change}
            with self.subTest(change=change), self.assertRaises(deploy.DeployError):
                deploy.parse_request(json.dumps(value).encode())
        with self.assertRaises(deploy.DeployError):
            deploy.parse_request(b" " * (deploy.MAX_INPUT + 1))

    def test_current_in_progress_run_is_allowed_after_same_attempt_quality(self):
        self.assertTrue(FakeGitHub().validate(REQUEST))

    def test_identity_event_workflow_branch_sha_and_attempt_fail_closed(self):
        cases = [("repository", "id", 10), ("repository", "private", False), ("repository", "full_name", "attacker/BASE"),
                 ("run", "event", "pull_request"), ("run", "head_branch", "feature"), ("run", "head_sha", OLD),
                 ("run", "run_attempt", 1), ("run", "path", ".github/workflows/other.yml"),
                 ("run", "repository", {**REPO, "id": 42}), ("run", "head_repository", {**REPO, "private": False})]
        for attribute, key, value in cases:
            github = FakeGitHub()
            getattr(github, attribute)[key] = value
            with self.subTest(attribute=attribute, key=key), self.assertRaises(deploy.DeployError):
                github.validate(REQUEST)

    def test_quality_success_cannot_come_from_another_attempt_or_sha(self):
        for key, value in (("conclusion", "failure"), ("status", "in_progress"), ("run_attempt", 1), ("head_sha", OLD), ("run_id", 999)):
            github = FakeGitHub()
            github.jobs[0][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(deploy.DeployError, "quality_not_successful"):
                github.validate(REQUEST)
        for jobs in ([], FakeGitHub().jobs * 2):
            github = FakeGitHub()
            github.jobs = jobs
            with self.assertRaisesRegex(deploy.DeployError, "quality_not_successful"):
                github.validate(REQUEST)

    def test_manual_main_is_allowed_and_superseded_main_is_skipped(self):
        github = FakeGitHub()
        github.run["event"] = "workflow_dispatch"
        self.assertTrue(github.validate(REQUEST))
        github.head = OLD
        self.assertFalse(github.validate(REQUEST))

    def test_archive_redirect_is_https_allowlisted_and_strips_authorization(self):
        redirect = deploy.ArchiveRedirect(SHA)
        request = urllib.request.Request(deploy.API + "/tarball/" + SHA, headers={"Authorization": "Bearer " + TOKEN})
        result = redirect.redirect_request(request, None, 302, "", {}, f"https://codeload.github.com/{deploy.REPOSITORY}/legacy.tar.gz/{SHA}?token=signed")
        self.assertIsNone(result.get_header("Authorization"))
        for target in ("http://codeload.github.com/" + deploy.REPOSITORY + "/legacy.tar.gz/" + SHA,
                       "https://evil.test/archive", f"https://codeload.github.com/attacker/BASE/tar.gz/{SHA}",
                       f"https://codeload.github.com/{deploy.REPOSITORY}/tar.gz/{OLD}"):
            with self.subTest(target=target), self.assertRaises(deploy.DeployError):
                redirect.redirect_request(request, None, 302, "", {}, target)
        with self.assertRaises(deploy.DeployError):
            deploy.NoRedirect().redirect_request(request, None, 302, "", {}, "https://evil.test")

    def test_archive_download_is_stream_bounded(self):
        github = FakeGitHub()
        with tempfile.TemporaryDirectory() as temporary, patch.object(github, "open", return_value=io.BytesIO(b"x" * 100)), patch.object(deploy, "MAX_ARCHIVE", 32):
            # Use the real downloader, not the fixture's archive method.
            with self.assertRaisesRegex(deploy.DeployError, "archive_too_large"):
                deploy.GitHub.archive(github, SHA, Path(temporary) / "source.gz")


class ArchiveTests(unittest.TestCase):
    def test_allowlist_and_content_hash_ignore_unrelated_app_code(self):
        context_hash, names = extract_fixture(archive_bytes())
        self.assertEqual(len(context_hash), 64)
        self.assertEqual(set(names), deploy.ROOT_FILES | {deploy.APP + "/Dockerfile", deploy.APP + "/package.json", deploy.APP + "/src/index.ts"})
        unrelated = [("source/src/new.ts", tarfile.REGTYPE, 0o644, b"web-only-change")]
        self.assertEqual(extract_fixture(archive_bytes(extra=unrelated))[0], context_hash)
        self.assertNotEqual(extract_fixture(archive_bytes(code="changed"))[0], context_hash)

    def test_traversal_symlink_hardlink_duplicate_and_dangerous_modes_are_rejected(self):
        for extra in (("source/../escape", tarfile.REGTYPE, 0o644, b"x"), ("/absolute", tarfile.REGTYPE, 0o644, b"x"),
                      ("source/apps/link", tarfile.SYMTYPE, 0o755, b""), ("source/hard", tarfile.LNKTYPE, 0o644, b""),
                      ("source/package.json", tarfile.REGTYPE, 0o644, b"{}"), ("source/mode", tarfile.REGTYPE, 0o4755, b""),
                      ("source/writable", tarfile.REGTYPE, 0o777, b""), ("source/pipe", tarfile.FIFOTYPE, 0o644, b""),
                      ("other/root", tarfile.REGTYPE, 0o644, b""), ("source/dir\\escape", tarfile.REGTYPE, 0o644, b"")):
            with self.subTest(name=extra[0]), self.assertRaises(deploy.DeployError):
                extract_fixture(archive_bytes(extra=[extra]))

    def test_normal_git_archive_group_modes_are_normalized_not_rejected(self):
        additions = [("source", tarfile.DIRTYPE, 0o775, b""),
                     ("source/" + deploy.APP + "/script.sh", tarfile.REGTYPE, 0o775, b"echo ok"),
                     ("source/" + deploy.APP + "/data.json", tarfile.REGTYPE, 0o664, b"{}")]
        self.assertEqual(len(extract_fixture(archive_bytes(extra=additions))[0]), 64)

    def test_expanded_size_and_file_count_are_bounded(self):
        for bound, value in (("MAX_EXPANDED", 512), ("MAX_FILES", 2)):
            with self.subTest(bound=bound), patch.object(deploy, bound, value), self.assertRaises(deploy.DeployError):
                extract_fixture(archive_bytes())


class ReconciliationTests(unittest.TestCase):
    def test_current_main_builds_and_preserves_all_non_owned_service_settings(self):
        docker, github = FakeDocker(), FakeGitHub()
        before = deploy.invariant(docker.current["Spec"])
        self.assertEqual(reconcile(github, docker), "deployed_ready")
        self.assertEqual(github.validations, 2)
        self.assertEqual(docker.builds, 1)
        self.assertEqual(deploy.invariant(docker.current["Spec"]), before)
        self.assertEqual(docker.current["Spec"]["Labels"][deploy.REVISION_LABEL], SHA)
        self.assertEqual(len(docker.updates), 1)

    def test_unchanged_healthy_context_keeps_existing_source_revision_without_restart(self):
        docker, github = FakeDocker(), FakeGitHub()
        context_hash = extract_fixture(archive_bytes())[0]
        docker.old_image["Config"]["Labels"][deploy.CONTEXT_LABEL] = context_hash
        docker.current["Spec"]["Labels"].update({deploy.CONTEXT_LABEL: context_hash, deploy.REVISION_LABEL: OLD})
        docker.is_ready = True
        self.assertEqual(reconcile(github, docker), "unchanged_ready source_revision=" + OLD + " current_main=" + SHA)
        self.assertEqual(docker.builds, 0)
        self.assertEqual(docker.updates, [])

    def test_unchanged_but_unready_or_inconsistent_labels_cannot_skip(self):
        for healthy, matching in ((False, True), (True, False)):
            docker = FakeDocker()
            context_hash = extract_fixture(archive_bytes())[0]
            docker.old_image["Config"]["Labels"].update({deploy.CONTEXT_LABEL: context_hash})
            docker.current["Spec"]["Labels"].update({deploy.CONTEXT_LABEL: context_hash, deploy.REVISION_LABEL: OLD if matching else SHA})
            docker.is_ready = healthy
            self.assertEqual(reconcile(FakeGitHub(), docker), "deployed_ready")
            self.assertEqual(docker.builds, 1)

    def test_latest_main_or_attempt_changes_during_build_cannot_update(self):
        for change in ("main", "attempt"):
            docker, github = FakeDocker(), FakeGitHub()
            docker.after_build = lambda: setattr(github, "head", OLD) if change == "main" else github.run.update({"run_attempt": 3})
            if change == "main":
                self.assertEqual(reconcile(github, docker), "superseded")
            else:
                with self.assertRaisesRegex(deploy.DeployError, "run_identity_mismatch"):
                    reconcile(github, docker)
            self.assertEqual(docker.updates, [])

    def test_configuration_drift_during_build_fails_before_mutation(self):
        docker = FakeDocker()
        docker.after_build = lambda: docker.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"].append("OPERATOR_EDIT=yes")
        with self.assertRaisesRegex(deploy.DeployError, "service_configuration_changed"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual(docker.updates, [])

    def test_readiness_failure_rolls_back_previous_image_without_reporting_deploy_success(self):
        docker = FakeDocker()
        docker.new_ready = False
        with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_ready"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual([name for name, _ in docker.updates], [deploy.SERVICE + ":image-" + IMAGE_ID.removeprefix("sha256:"), deploy.SERVICE + ":rollback-" + OLD_ID.removeprefix("sha256:")])
        self.assertEqual(docker.current["Spec"]["Labels"], {"operator-label": "preserve"})

    def test_budget_blocking_both_revisions_does_not_claim_rollback_ready(self):
        docker = FakeDocker()
        docker.new_ready = docker.old_ready = False
        with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_unverified"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual(len(docker.updates), 2)

    def test_operator_configuration_drift_after_update_prevents_rollback(self):
        docker = FakeDocker()
        original_wait = docker.wait_ready
        def changed_wait(revision, image_id, baseline, seconds):
            if revision == SHA:
                docker.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"].append("OPERATOR_EDIT=preserved")
            return original_wait(revision, image_id, baseline, seconds)
        docker.wait_ready = changed_wait
        with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_unverified"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual(len(docker.updates), 1)
        self.assertIn("OPERATOR_EDIT=preserved", docker.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"])

    def test_interrupt_after_update_attempt_rolls_back(self):
        docker = FakeDocker()
        original_update = docker.update
        def interrupted_update(image, labels, expected):
            original_update(image, labels, expected)
            if len(docker.updates) == 1:
                signal.raise_signal(signal.SIGTERM)
        docker.update = interrupted_update
        previous_handler = signal.signal(signal.SIGTERM, deploy.interrupted)
        try:
            with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_ready"):
                reconcile(FakeGitHub(), docker)
        finally:
            signal.signal(signal.SIGTERM, previous_handler)
        self.assertEqual(len(docker.updates), 2)

    def test_operator_image_or_managed_labels_are_never_overwritten(self):
        for field in ("image", "labels"):
            docker = FakeDocker()
            def operator_edit(*_args):
                if field == "image":
                    docker.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"] = "operator:emergency-fix"
                else:
                    docker.current["Spec"]["Labels"][deploy.REVISION_LABEL] = "c" * 40
                raise deploy.DeployError("new_revision_not_ready")
            docker.wait_ready = operator_edit
            with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_concurrent_change"):
                reconcile(FakeGitHub(), docker)
            self.assertEqual(len(docker.updates), 1)

    def test_swarm_automatic_rollback_is_verified_without_another_update(self):
        docker = FakeDocker()
        baseline = copy.deepcopy(docker.current["Spec"])
        def auto_rollback(revision, *_args):
            if revision == SHA:
                docker.current["Spec"] = copy.deepcopy(baseline)
                docker.current["UpdateStatus"]["State"] = "rollback_completed"
                return False
            return True
        docker.wait_ready = auto_rollback
        with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_ready"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual(len(docker.updates), 1)

    def test_same_sha_rebuild_keeps_old_image_identity_available_for_rollback(self):
        docker = FakeDocker()
        context_hash = extract_fixture(archive_bytes())[0]
        docker.current["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"] = deploy.SERVICE + ":" + SHA
        docker.current["Spec"]["Labels"].update({deploy.CONTEXT_LABEL: context_hash, deploy.REVISION_LABEL: SHA})
        docker.old_image = image_fixture(SHA, OLD_ID, context_hash)
        docker.new_ready = False
        docker.wait_ready = lambda _revision, image_id, _baseline, _seconds: image_id == OLD_ID
        # Keep the same Git SHA and content labels but use distinct image IDs.
        with self.assertRaisesRegex(deploy.DeployError, "deployment_failed_rollback_ready"):
            reconcile(FakeGitHub(), docker)
        self.assertEqual(len(docker.updates), 2)
        self.assertEqual(docker.updates[0][0], deploy.SERVICE + ":image-" + IMAGE_ID.removeprefix("sha256:"))
        self.assertEqual(docker.updates[1][0], deploy.SERVICE + ":rollback-" + OLD_ID.removeprefix("sha256:"))

    def test_wrong_service_policy_or_source_override_fails_closed(self):
        for change in (lambda s: s.update({"Name": "other"}), lambda s: s["Mode"]["Replicated"].update({"Replicas": 2}),
                       lambda s: s["TaskTemplate"]["ContainerSpec"]["Env"].append("LIFE_OS_AGENT_SOURCE_REVISION=spoof"),
                       lambda s: s["TaskTemplate"]["Placement"].update({"Constraints": []}),
                       lambda s: s["UpdateConfig"].update({"Order": "start-first"})):
            service = service_fixture()
            change(service["Spec"])
            with self.assertRaises(deploy.DeployError):
                deploy.service_policy(service, SERVICE_ID)


class DockerBehaviorTests(unittest.TestCase):
    def setUp(self):
        self.docker = deploy.Docker(SERVICE_ID, deploy.Deadline(10))
        self.docker.node_id = "node1"
        self.service = service_fixture()
        self.service["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"] = "test-image"
        self.baseline = copy.deepcopy(self.service["Spec"])
        self.container_id = "c" * 64
        self.task = {"ServiceID": SERVICE_ID, "NodeID": "node1", "Status": {"State": "running", "ContainerStatus": {"ContainerID": self.container_id}}}
        self.container = {"Image": IMAGE_ID, "State": {"Running": True}, "Config": {"Labels": {"com.docker.swarm.service.id": SERVICE_ID, "com.docker.swarm.task.id": "task1"}}}
        self.ready = {"httpStatus": 200, "status": "ok", "wakeProtocol": 2, "idlePollMs": 3_600_000, "sourceRevision": SHA}

    def command(self, args, **_kwargs):
        if args == ["service", "inspect", SERVICE_ID]:
            return json.dumps([self.service])
        if args == ["image", "inspect", "test-image"]:
            return json.dumps([image_fixture(SHA, IMAGE_ID)])
        if args[:2] == ["service", "ps"]:
            return "task1\n"
        if args[:3] == ["inspect", "--type", "task"]:
            return json.dumps([self.task])
        if args[:2] == ["container", "inspect"]:
            return json.dumps([self.container])
        if args[:1] == ["exec"]:
            self.assertIn("/readyz", args[-1])
            self.assertNotIn("/healthz", args[-1])
            return json.dumps(self.ready)
        raise AssertionError(args)

    def test_actual_task_container_protocol_status_and_revision_are_required(self):
        with patch.object(self.docker, "command", side_effect=self.command):
            self.assertTrue(self.docker.ready(SHA, IMAGE_ID, self.baseline))
            self.service["UpdateStatus"]["State"] = "rollback_completed"
            self.assertTrue(self.docker.ready(SHA, IMAGE_ID, self.baseline))
            self.service["UpdateStatus"]["State"] = "completed"
            for field, value in (("httpStatus", 503), ("status", "unavailable"), ("sourceRevision", OLD), ("wakeProtocol", 1), ("idlePollMs", 5_000)):
                original = self.ready[field]
                self.ready[field] = value
                self.assertFalse(self.docker.ready(SHA, IMAGE_ID, self.baseline), field)
                self.ready[field] = original
            self.service["UpdateStatus"]["State"] = "updating"
            self.assertFalse(self.docker.ready(SHA, IMAGE_ID, self.baseline))
            self.service["UpdateStatus"]["State"] = "completed"
            self.container["Image"] = OLD_ID
            self.assertFalse(self.docker.ready(SHA, IMAGE_ID, self.baseline))
            self.container["Image"] = IMAGE_ID
            self.task["NodeID"] = "wrong-node"
            self.assertFalse(self.docker.ready(SHA, IMAGE_ID, self.baseline))

    def test_single_node_guard_rejects_multi_node_swarm(self):
        with patch.object(self.docker, "command", return_value="node1\nnode2\n"), self.assertRaisesRegex(deploy.DeployError, "single_node_required"):
            self.docker.verify_node()

    def test_subprocess_never_receives_token_env_or_prints_private_tool_output(self):
        result = subprocess.CompletedProcess([], 1, stdout=b"private-environment-or-api-error", stderr=b"private-token")
        with patch.dict(os.environ, {"GITHUB_TOKEN": TOKEN}), patch.object(deploy.subprocess, "run", return_value=result) as run:
            with self.assertRaisesRegex(deploy.DeployError, "docker_command_failed") as error:
                self.docker.command(["service", "inspect", SERVICE_ID])
            self.assertNotIn(TOKEN, str(error.exception))
            self.assertNotIn("private", str(error.exception))
            self.assertNotIn("GITHUB_TOKEN", run.call_args.kwargs["env"])
            self.assertEqual(run.call_args.kwargs["stderr"], subprocess.DEVNULL)

    def test_rollback_tag_is_bound_to_the_original_image_id_before_rebuild(self):
        rollback_name = deploy.SERVICE + ":rollback-" + OLD_ID.removeprefix("sha256:")
        with patch.object(self.docker, "command", return_value="") as command, patch.object(self.docker, "image", return_value=image_fixture(OLD, OLD_ID)):
            self.assertEqual(self.docker.pin_previous(OLD_ID), rollback_name)
            self.assertIn((["image", "tag", OLD_ID, rollback_name],), [call.args for call in command.call_args_list])
        with patch.object(self.docker, "command", return_value=IMAGE_ID + "\n"), self.assertRaisesRegex(deploy.DeployError, "rollback_image_identity_mismatch"):
            self.docker.pin_previous(OLD_ID)

    def test_update_uses_expected_version_and_changes_only_image_and_owned_labels(self):
        with patch.object(deploy.http.client, "HTTPConnection") as connect, patch.object(deploy.socket, "socket") as transport:
            connection = connect.return_value
            connection.getresponse.return_value.status = 200
            self.docker.update("new-image", {deploy.REVISION_LABEL: SHA}, self.service)
            call = connection.request.call_args
            self.assertEqual(call.args, ("POST", f"/v1.47/services/{SERVICE_ID}/update?version=42"))
            body = json.loads(call.kwargs["body"])
            self.assertEqual(body["TaskTemplate"]["ContainerSpec"]["Image"], "new-image")
            self.assertEqual(body["Labels"], {"operator-label": "preserve", deploy.REVISION_LABEL: SHA})
            self.assertEqual(deploy.invariant(body), deploy.invariant(self.baseline))
            transport.return_value.connect.assert_called_once_with("/var/run/docker.sock")
            connection.getresponse.return_value.status = 409
            with self.assertRaisesRegex(deploy.DeployError, "service_version_conflict"):
                self.docker.update("new-image", {}, self.service)


class LockAndConfigTests(unittest.TestCase):
    def test_host_file_lock_blocks_another_deployment_and_releases_on_close(self):
        real_deadline = deploy.Deadline
        safe_stat = SimpleNamespace(st_uid=deploy.DEPLOY_UID, st_mode=stat.S_IFREG | 0o600, st_nlink=1)
        with tempfile.TemporaryDirectory() as temporary, patch.object(deploy, "LOCK", Path(temporary) / "deploy.lock"), patch.object(deploy.os, "fstat", return_value=safe_stat), patch.object(deploy, "Deadline", side_effect=lambda seconds: real_deadline(min(seconds, 0.01))):
            descriptor = deploy.acquire_lock(real_deadline(1))
            try:
                with self.assertRaisesRegex(deploy.DeployError, "deploy_lock_busy"):
                    deploy.acquire_lock(real_deadline(1))
            finally:
                os.close(descriptor)
            descriptor = deploy.acquire_lock(real_deadline(1))
            os.close(descriptor)

    def test_service_id_comes_only_from_private_deploy_owned_regular_config(self):
        safe_stat = SimpleNamespace(st_uid=deploy.DEPLOY_UID, st_mode=stat.S_IFREG | 0o600, st_nlink=1)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "config.json"
            path.write_text(json.dumps({"serviceId": SERVICE_ID}))
            with patch.object(deploy.os, "fstat", return_value=safe_stat):
                self.assertEqual(deploy.read_config(path), SERVICE_ID)
                path.write_text(json.dumps({"serviceId": SERVICE_ID, "serviceName": "other"}))
                with self.assertRaisesRegex(deploy.DeployError, "unsafe_config"):
                    deploy.read_config(path)
            for unsafe in (SimpleNamespace(st_uid=1000, st_mode=stat.S_IFREG | 0o600, st_nlink=1),
                           SimpleNamespace(st_uid=0, st_mode=stat.S_IFREG | 0o644, st_nlink=1)):
                with patch.object(deploy.os, "fstat", return_value=unsafe), self.assertRaisesRegex(deploy.DeployError, "unsafe_config"):
                    deploy.read_config(path)


class ShellTests(unittest.TestCase):
    def run_wrapper(self, changes=None):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary)
            (path / "timeout").write_text('#!/bin/sh\n[ "$1 $2 $3" = "--signal=TERM --kill-after=15s 1100s" ] || exit 99\nshift 3\nexec "$@"\n')
            ssh = path / "ssh"
            ssh.write_text('''#!/usr/bin/env python3
import json, os, pathlib, sys
args=sys.argv[1:]
assert args[-2:]==["deploy@fixture.example", "deploy-v1"]
assert os.environ["GITHUB_TOKEN"] not in " ".join(args)
assert "StrictHostKeyChecking=yes" in args and args[:2]==["-F", "/dev/null"]
key=pathlib.Path(args[args.index("-i")+1])
assert key.read_text().strip()==os.environ["LIFE_OS_AGENT_DEPLOY_SSH_KEY"]
assert key.stat().st_mode & 0o777 == 0o600
assert key.parent.stat().st_mode & 0o777 == 0o700
payload=json.load(sys.stdin)
assert payload=={"sha":os.environ["GITHUB_SHA"],"runId":"12345","runAttempt":2,"token":os.environ["GITHUB_TOKEN"]}
print("accepted")
''')
            ssh.chmod(0o755)
            (path / "timeout").chmod(0o755)
            env = {**os.environ, "PATH": str(path) + os.pathsep + os.environ["PATH"], "TMPDIR": str(path),
                   "GITHUB_REPOSITORY": deploy.REPOSITORY, "GITHUB_REPOSITORY_ID": str(deploy.REPOSITORY_ID),
                   "GITHUB_REF": "refs/heads/main", "GITHUB_SHA": SHA, "GITHUB_RUN_ID": "12345", "GITHUB_RUN_ATTEMPT": "2",
                   "GITHUB_TOKEN": TOKEN, "LIFE_OS_AGENT_DEPLOY_HOST": "fixture.example", "LIFE_OS_AGENT_DEPLOY_USER": "deploy",
                   "LIFE_OS_AGENT_DEPLOY_PORT": "22", "LIFE_OS_AGENT_DEPLOY_SSH_KEY": "fixture_private_key",
                   "LIFE_OS_AGENT_DEPLOY_KNOWN_HOSTS": "fixture.example ssh-ed25519 fixture_public_key"}
            env.update(changes or {})
            result = subprocess.run(["bash", "-x", str(ROOT / "scripts/deploy-life-os-agent-worker.sh")], env=env,
                                    capture_output=True, text=True, timeout=5)
            self.assertNotIn(TOKEN, result.stdout + result.stderr)
            self.assertNotIn("fixture_private_key", result.stdout + result.stderr)
            self.assertFalse(any(item.is_dir() for item in path.iterdir()), "temporary key directory must be removed")
            return result

    def test_real_wrapper_transmits_bounded_json_to_fixed_command_and_cleans_key(self):
        result = self.run_wrapper()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "accepted")

    def test_wrapper_fails_before_ssh_for_wrong_identity_or_unsafe_host(self):
        for changes in ({"GITHUB_REPOSITORY_ID": "1"}, {"LIFE_OS_AGENT_DEPLOY_HOST": "-oProxyCommand=evil"},
                        {"GITHUB_REF": "refs/heads/feature"}, {"LIFE_OS_AGENT_DEPLOY_PORT": "70000"}):
            with self.subTest(changes=changes):
                result = self.run_wrapper(changes)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn("accepted", result.stdout)


if __name__ == "__main__":
    unittest.main()
