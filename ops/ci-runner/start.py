#!/usr/bin/python3
"""One temporary repo-only CI runner, with isolated synthetic loopback PostgreSQL."""
import ctypes
import json
import os
from pathlib import Path
import pwd
import re
import signal
import stat
import subprocess
import sys
import time

INSTALL = Path("/opt/actions-runner")
STATE = Path("/runner-state")
SECRET = Path("/run/secrets/base_ci_registration")
CI_UID = CI_GID = 1001
REPO = "https://github.com/dielenol/BASE"
LABEL = "base-ci-isolated"
PG_BIN = "/usr/lib/postgresql/17/bin/"
PATH = "/usr/local/bin:/usr/bin:/bin"
BASE_ENV = {"PATH": PATH, "LANG": "C.UTF-8", "TZ": "Asia/Seoul"}


class RunnerError(Exception):
    pass


def registration_token(path=SECRET):
    descriptor = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077:
            raise RunnerError("unsafe_registration_secret")
        raw = os.read(descriptor, 4097)
        if len(raw) > 4096:
            raise RunnerError("invalid_registration_secret")
        value = raw.decode().strip()
        if not re.fullmatch(r"[A-Za-z0-9_.-]{20,4096}", value):
            raise RunnerError("invalid_registration_secret")
        return value
    finally:
        os.close(descriptor)


def runner_name(value):
    if not isinstance(value, str) or not re.fullmatch(r"base-ci-[A-Za-z0-9-]{1,60}", value):
        raise RunnerError("invalid_runner_name")
    return value


def no_new_privileges():
    # Called after subprocess has setuid/setgid and cleared supplementary groups.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise OSError("no_new_privileges_failed")
    status = Path("/proc/self/status").read_text()
    if not re.search(r"^CapEff:\s+0+$", status, re.MULTILINE):
        raise OSError("non_root_capabilities_present")


def user_options(uid, gid):
    return {"user": uid, "group": gid, "extra_groups": (), "preexec_fn": no_new_privileges}


def run_private(args, *, env=None, uid=None, gid=None, timeout=60, input=None):
    options = user_options(uid, gid) if uid is not None else {}
    try:
        result = subprocess.run(args, cwd=INSTALL, env=env or BASE_ENV, input=input,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                timeout=timeout, check=False, **options)
    except (OSError, subprocess.SubprocessError):
        raise RunnerError("setup_command_failed") from None
    if result.returncode:
        raise RunnerError("setup_command_failed")


def owned_directory(path, uid, gid):
    # These are fixed container-owned paths, never mounts from a job/repo/host.
    path.mkdir(exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or path.is_symlink():
        raise RunnerError("unsafe_state_directory")
    os.chown(path, 0, 0)
    path.chmod(0o700)
    if any(path.iterdir()):
        raise RunnerError("fresh_container_required")
    os.chown(path, uid, gid)


def prepare_state(pg_uid, pg_gid):
    for name in ("work", "toolcache", "tmp", "home", "evidence"):
        owned_directory(STATE / name, CI_UID, CI_GID)
    owned_directory(STATE / "diag", 0, 0)
    owned_directory(STATE / "root-tmp", 0, 0)
    for name in ("postgres", "postgres-socket"):
        owned_directory(STATE / name, pg_uid, pg_gid)
    if (INSTALL / ".runner").exists() or (INSTALL / ".credentials").exists():
        raise RunnerError("fresh_container_required")


def configure(token, name):
    env = {**BASE_ENV, "HOME": "/root", "TMPDIR": str(STATE / "root-tmp"), "RUNNER_ALLOW_RUNASROOT": "1", "ACTIONS_RUNNER_INPUT_TOKEN": token}
    run_private([str(INSTALL / "bin/Runner.Listener"), "configure", "--unattended", "--url", REPO,
                 "--name", name, "--labels", LABEL, "--no-default-labels", "--work", str(STATE / "work/_work"), "--disableupdate"], env=env, timeout=120)
    # The root configure stage may write diagnostics; do not expose those files
    # to a job. Subsequent non-root diagnostics live in this separate directory.
    for path in (STATE / "diag").iterdir():
        if not path.is_file() or path.is_symlink():
            raise RunnerError("unexpected_registration_diagnostics")
        path.unlink()
    os.chown(STATE / "diag", CI_UID, CI_GID)
    for filename in (".runner", ".credentials", ".credentials_rsaparams", ".env", ".path"):
        path = INSTALL / filename
        if not path.exists():
            if filename in (".runner", ".credentials", ".credentials_rsaparams"):
                raise RunnerError("runner_configuration_missing")
            continue
        if not stat.S_ISREG(path.lstat().st_mode):
            raise RunnerError("unsafe_runner_configuration")
        os.chown(path, 0, CI_GID)
        path.chmod(0o640)
    try:
        settings = json.loads((INSTALL / ".runner").read_text(encoding="utf-8-sig"))
        if settings.get("gitHubUrl") != REPO or settings.get("agentName") != name or settings.get("disableUpdate") is not True:
            raise RunnerError("runner_scope_mismatch")
    except (ValueError, UnicodeError):
        raise RunnerError("runner_scope_mismatch") from None


def postgres(pg_uid, pg_gid):
    data, socket = STATE / "postgres", STATE / "postgres-socket"
    env = {**BASE_ENV, "HOME": "/var/lib/postgresql", "TMPDIR": str(socket)}
    run_private([PG_BIN + "initdb", "--pgdata=" + str(data), "--username=postgres", "--auth-local=trust",
                 "--auth-host=scram-sha-256", "--locale=C.UTF-8", "--encoding=UTF8"], env=env, uid=pg_uid, gid=pg_gid)
    process = subprocess.Popen([PG_BIN + "postgres", "-D", str(data), "-c", "listen_addresses=127.0.0.1", "-p", "5432",
                                "-c", "unix_socket_directories=" + str(socket), "-c", "shared_buffers=128MB", "-c", "max_connections=80"],
                               env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               start_new_session=True, **user_options(pg_uid, pg_gid))
    try:
        deadline = time.monotonic() + 20
        while True:
            if process.poll() is not None or time.monotonic() >= deadline:
                raise RunnerError("postgres_not_ready")
            result = subprocess.run([PG_BIN + "pg_isready", "-h", "127.0.0.1", "-p", "5432"], env=BASE_ENV,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=3, check=False)
            if result.returncode == 0:
                break
            time.sleep(0.2)
        # Synthetic, dedicated test credentials; never import .env.local.
        run_private([PG_BIN + "psql", "-h", str(socket), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                    env=env, uid=pg_uid, gid=pg_gid,
                    input=b"CREATE ROLE life_os LOGIN SUPERUSER PASSWORD 'life_os';\nCREATE DATABASE life_os_e2e OWNER life_os;\n")
        return process
    except BaseException:
        stop_group(process)
        raise


def listener_environment():
    return {**BASE_ENV, "HOME": str(STATE / "home"), "CI": "true", "RUNNER_TOOL_CACHE": str(STATE / "toolcache"),
            "AGENT_TOOLSDIRECTORY": str(STATE / "toolcache"), "TMPDIR": str(STATE / "tmp"),
            "PLAYWRIGHT_BROWSERS_PATH": "/ms-playwright",
            "ACTIONS_RUNNER_HOOK_JOB_STARTED": "/opt/base-ci/job-start.sh",
            "ACTIONS_RUNNER_HOOK_JOB_COMPLETED": "/opt/base-ci/job-complete.sh"}


def stop_group(process):
    if process is None:
        return
    for number, seconds in ((signal.SIGTERM, 5), (signal.SIGINT, 5), (signal.SIGKILL, 3)):
        if process.poll() is not None:
            return
        try:
            os.killpg(process.pid, number)
            process.wait(timeout=seconds)
            return
        except ProcessLookupError:
            return
        except subprocess.TimeoutExpired:
            continue


def stop_ci_children():
    # Only call from the root supervisor inside this dedicated PID namespace.
    for option in ("-TERM", "-KILL"):
        subprocess.run(["/usr/bin/pkill", option, "-u", str(CI_UID)], stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5, check=False)
        if option == "-TERM":
            time.sleep(1)


def main():
    if sys.platform != "linux" or os.geteuid() != 0:
        raise RunnerError("linux_root_startup_required")
    os.umask(0o077)
    name = runner_name(os.environ.get("BASE_CI_RUNNER_NAME"))
    pg_account = pwd.getpwnam("postgres")
    prepare_state(pg_account.pw_uid, pg_account.pw_gid)
    database = listener = None
    stopping = False
    def interrupted(_number, _frame):
        nonlocal stopping
        stopping = True
    for number in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(number, interrupted)
    try:
        print("base_ci_runner: starting_loopback_postgres", flush=True)
        database = postgres(pg_account.pw_uid, pg_account.pw_gid)
        token = registration_token()
        try:
            print("base_ci_runner: registering_repository_runner", flush=True)
            configure(token, name)
        finally:
            token = None
            # This fixed private file is copied into the temporary container,
            # never a host bind mount. No registration token remains for jobs.
            SECRET.unlink(missing_ok=True)
        if stopping:
            return 0
        listener = subprocess.Popen([str(INSTALL / "bin/Runner.Listener"), "run"], cwd=INSTALL,
                                    env=listener_environment(), stdin=subprocess.DEVNULL, start_new_session=True,
                                    **user_options(CI_UID, CI_GID))
        print("base_ci_runner: listening", flush=True)
        while not stopping and listener.poll() is None and database.poll() is None:
            time.sleep(0.5)
        if stopping:
            return 0
        if database.poll() is not None:
            raise RunnerError("postgres_exited")
        return 0 if listener.returncode == 0 else 70
    finally:
        stop_group(listener)
        stop_ci_children()
        stop_group(database)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        # Configuration tools/registration credentials never enter startup logs.
        code = str(error) if isinstance(error, RunnerError) else "startup_or_runtime_failed"
        print("base_ci_runner: " + code, file=sys.stderr, flush=True)
        sys.exit(70)
