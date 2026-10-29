"""Offline tests for temporary runner policy/lifecycle, without real UID killing."""
import importlib.util
import json
import os
from pathlib import Path
import shlex
import signal
import stat
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("ci_runner_start", ROOT / "ops/ci-runner/start.py")
start = importlib.util.module_from_spec(spec)
spec.loader.exec_module(start)
TOKEN = "fixture_registration_token_never_log_12345"
METADATA = {"GITHUB_REPOSITORY_ID": "1300047178", "GITHUB_REPOSITORY": "dielenol/BASE", "GITHUB_REF": "refs/heads/main",
            "GITHUB_EVENT_NAME": "push", "GITHUB_WORKFLOW_REF": "dielenol/BASE/.github/workflows/ci.yml@refs/heads/main"}


class HookTests(unittest.TestCase):
    def execute_hook(self, metadata, uid="1001", kill_group=False):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary)
            id_tool = path / "id"
            id_tool.write_text("#!/bin/sh\nprintf '%s\\n' " + shlex.quote(uid) + "\n")
            id_tool.chmod(0o755)
            marker = path / "always-ran"
            pkill_tool = path / "pkill"
            pkill_tool.write_text("#!" + sys.executable + "\nimport os,signal,sys\nassert sys.argv[1:]==['-KILL','-u','1001']\nos.killpg(os.getpgrp(),signal.SIGKILL)\n")
            pkill_tool.chmod(0o755)
            # Instrument a private copy, never the real hook or a production
            # test bypass. Emulate UID-wide killing inside one private session.
            source = (ROOT / "ops/ci-runner/job-start.sh").read_text().replace("/usr/bin/id", shlex.quote(str(id_tool)))
            if kill_group:
                source = source.replace("/usr/bin/pkill", shlex.quote(str(pkill_tool)))
            hook = path / "job-start.sh"
            hook.write_text(source)
            hook.chmod(0o755)
            command = [str(hook)]
            if kill_group:
                command = ["/bin/bash", "-p", "-c", shlex.quote(str(hook)) + "; printf always > " + shlex.quote(str(marker))]
            env = {"PATH": os.environ["PATH"], **metadata, "PRIVATE_TOKEN": TOKEN,
                   # bash -p must ignore injected startup code.
                   "BASH_ENV": str(path / "untrusted-env.sh")}
            (path / "untrusted-env.sh").write_text("printf injected > " + shlex.quote(str(path / "injected")))
            result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=5, start_new_session=True)
            self.assertNotIn(TOKEN, result.stdout + result.stderr)
            self.assertFalse((path / "injected").exists())
            return result, marker.exists()

    def test_only_fixed_main_push_and_manual_workflow_are_allowed(self):
        for event in ("push", "workflow_dispatch"):
            result, _ = self.execute_hook({**METADATA, "GITHUB_EVENT_NAME": event})
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("main_job_allowed", result.stdout)

    def test_denial_kills_the_listener_worker_identity_before_always_steps(self):
        for change in ({"GITHUB_REPOSITORY_ID": "1"}, {"GITHUB_REPOSITORY": "other/BASE"}, {"GITHUB_REF": "refs/pull/1/merge"},
                       {"GITHUB_EVENT_NAME": "pull_request"}, {"GITHUB_EVENT_NAME": "pull_request_target"},
                       {"GITHUB_WORKFLOW_REF": "dielenol/BASE/.github/workflows/other.yml@refs/heads/main"},
                       {"GITHUB_WORKFLOW_REF": "dielenol/BASE/.github/workflows/ci.yml@refs/heads/feature"},
                       {"GITHUB_REPOSITORY_ID": ""}):
            with self.subTest(change=change):
                result, always_ran = self.execute_hook({**METADATA, **change}, kill_group=True)
                self.assertEqual(result.returncode, -signal.SIGKILL)
                self.assertIn("job_metadata_denied", result.stderr)
                self.assertFalse(always_ran, "failing only the hook would still run this always-step marker")

    def test_wrong_local_uid_never_tries_to_kill_real_uid1001(self):
        result, _ = self.execute_hook({**METADATA, "GITHUB_REPOSITORY_ID": "wrong"}, uid="501")
        self.assertEqual(result.returncode, 125)
        self.assertIn("unexpected_uid", result.stderr)
        self.assertNotIn("job_metadata_denied", result.stderr)

    def test_completion_keeps_listener_and_database_alive(self):
        source = (ROOT / "ops/ci-runner/job-complete.sh").read_text()
        self.assertNotIn("pkill", source)
        self.assertNotIn("kill -", source)
        self.assertNotIn("dropdb", source)
        self.assertNotIn("rm -", source)


class ConfigurationTests(unittest.TestCase):
    def test_registration_secret_must_be_private_root_owned_and_bounded(self):
        safe = SimpleNamespace(st_mode=stat.S_IFREG | 0o400, st_uid=0)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "token"
            path.write_text(TOKEN + "\n")
            with patch.object(start.os, "fstat", return_value=safe):
                self.assertEqual(start.registration_token(path), TOKEN)
                path.write_text("x" * 4097)
                with self.assertRaises(start.RunnerError):
                    start.registration_token(path)
            for info in (SimpleNamespace(st_mode=stat.S_IFREG | 0o444, st_uid=0), SimpleNamespace(st_mode=stat.S_IFREG | 0o400, st_uid=1001)):
                with patch.object(start.os, "fstat", return_value=info), self.assertRaises(start.RunnerError):
                    start.registration_token(path)

    def test_name_is_explicit_and_safe(self):
        self.assertEqual(start.runner_name("base-ci-release-20261029"), "base-ci-release-20261029")
        for value in (None, "", "other-repo", "base-ci-name; shell", "base-ci-" + "x" * 61):
            with self.subTest(value=value), self.assertRaises(start.RunnerError):
                start.runner_name(value)

    def test_bom_configuration_uses_token_only_in_environment_and_protects_credentials(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary)
            install, state = path / "runner", path / "state"
            install.mkdir()
            (state / "diag").mkdir(parents=True)
            def configure(args, **kwargs):
                self.assertEqual(args[:2], [str(install / "bin/Runner.Listener"), "configure"])
                self.assertIn("--disableupdate", args)
                self.assertIn("--no-default-labels", args)
                self.assertIn("--unattended", args)
                self.assertEqual(args[args.index("--url") + 1], start.REPO)
                self.assertEqual(args[args.index("--labels") + 1], "base-ci-isolated")
                self.assertNotIn(TOKEN, " ".join(args))
                self.assertEqual(kwargs["env"]["ACTIONS_RUNNER_INPUT_TOKEN"], TOKEN)
                self.assertEqual(kwargs["env"]["RUNNER_ALLOW_RUNASROOT"], "1")
                (install / ".runner").write_text(json.dumps({"gitHubUrl": start.REPO, "agentName": "base-ci-test", "disableUpdate": True}), encoding="utf-8-sig")
                for filename in (".credentials", ".credentials_rsaparams", ".env"):
                    (install / filename).write_text("private config fixture")
                (state / "diag/config.log").write_text(TOKEN)
            with patch.object(start, "INSTALL", install), patch.object(start, "STATE", state), patch.object(start, "run_private", side_effect=configure), patch.object(start.os, "chown") as chown:
                start.configure(TOKEN, "base-ci-test")
            self.assertFalse(any((state / "diag").iterdir()), "root registration diagnostics must not reach jobs")
            for filename in (".runner", ".credentials", ".credentials_rsaparams", ".env"):
                self.assertEqual((install / filename).stat().st_mode & 0o777, 0o640)
                self.assertIn(((install / filename, 0, 1001),), [(call.args,) for call in chown.call_args_list])

    def test_listener_environment_excludes_registration_and_parent_secrets(self):
        with patch.dict(os.environ, {"ACTIONS_RUNNER_INPUT_TOKEN": TOKEN, "DATABASE_URL": "production-secret", "BASH_ENV": "/untrusted", "RUNNER_ALLOW_RUNASROOT": "1"}):
            env = start.listener_environment()
        for key in ("ACTIONS_RUNNER_INPUT_TOKEN", "DATABASE_URL", "BASH_ENV", "RUNNER_ALLOW_RUNASROOT"):
            self.assertNotIn(key, env)
        self.assertEqual(env["ACTIONS_RUNNER_HOOK_JOB_STARTED"], "/opt/base-ci/job-start.sh")
        self.assertEqual(env["HOME"], "/runner-state/home")
        options = start.user_options(1001, 1001)
        self.assertEqual(options["user"], 1001)
        self.assertEqual(options["group"], 1001)
        self.assertEqual(options["extra_groups"], ())
        self.assertIs(options["preexec_fn"], start.no_new_privileges)

    def test_setup_failure_never_logs_external_private_output(self):
        result = subprocess.CompletedProcess([], 1, stdout=TOKEN.encode(), stderr=TOKEN.encode())
        with patch.object(start.subprocess, "run", return_value=result) as run, self.assertRaisesRegex(start.RunnerError, "setup_command_failed") as error:
            start.run_private(["immutable-tool"], env={"ACTIONS_RUNNER_INPUT_TOKEN": TOKEN})
        self.assertNotIn(TOKEN, str(error.exception))
        self.assertEqual(run.call_args.kwargs["stdout"], subprocess.DEVNULL)
        self.assertEqual(run.call_args.kwargs["stderr"], subprocess.DEVNULL)

    def test_nonempty_or_symlink_state_requires_fresh_container(self):
        with tempfile.TemporaryDirectory() as temporary, patch.object(start.os, "chown"):
            path = Path(temporary)
            (path / "work").mkdir()
            (path / "work/leftover").write_text("old job")
            with self.assertRaisesRegex(start.RunnerError, "fresh_container_required"):
                start.owned_directory(path / "work", 1001, 1001)
            (path / "link").symlink_to(path / "work", target_is_directory=True)
            with self.assertRaisesRegex(start.RunnerError, "unsafe_state_directory"):
                start.owned_directory(path / "link", 1001, 1001)


class LifecycleTests(unittest.TestCase):
    def test_postgres_is_separate_uid_loopback_only_with_synthetic_test_database(self):
        process = Mock()
        process.poll.return_value = None
        ready = subprocess.CompletedProcess([], 0)
        with patch.object(start, "run_private") as run, patch.object(start.subprocess, "Popen", return_value=process) as popen, patch.object(start.subprocess, "run", return_value=ready):
            self.assertIs(start.postgres(110, 111), process)
        args = popen.call_args.args[0]
        self.assertIn("listen_addresses=127.0.0.1", args)
        self.assertEqual(popen.call_args.kwargs["user"], 110)
        self.assertNotEqual(popen.call_args.kwargs["user"], 1001)
        self.assertNotIn("0.0.0.0", " ".join(args))
        self.assertIn(b"CREATE DATABASE life_os_e2e", run.call_args.kwargs["input"])
        self.assertIn(b"PASSWORD 'life_os'", run.call_args.kwargs["input"])
        self.assertNotIn("DATABASE_URL", popen.call_args.kwargs["env"])

    def test_shutdown_signals_process_groups_with_bounded_escalation(self):
        process = Mock(pid=123)
        process.poll.return_value = None
        process.wait.side_effect = [subprocess.TimeoutExpired("pg", 5), subprocess.TimeoutExpired("pg", 5), 0]
        with patch.object(start.os, "killpg") as kill:
            start.stop_group(process)
        self.assertEqual([call.args for call in kill.call_args_list], [(123, signal.SIGTERM), (123, signal.SIGINT), (123, signal.SIGKILL)])

    def test_listener_exit_stops_its_children_and_postgres(self):
        database = Mock()
        database.poll.return_value = None
        listener = Mock(returncode=-9)
        listener.poll.return_value = -9
        account = SimpleNamespace(pw_uid=110, pw_gid=111)
        with patch.object(start.sys, "platform", "linux"), patch.object(start.os, "geteuid", return_value=0), patch.object(start.os, "umask"), patch.dict(os.environ, {"BASE_CI_RUNNER_NAME": "base-ci-test"}), patch.object(start.pwd, "getpwnam", return_value=account), patch.object(start, "prepare_state"), patch.object(start, "postgres", return_value=database), patch.object(start, "registration_token", return_value=TOKEN), patch.object(start, "SECRET") as secret, patch.object(start, "configure"), patch.object(start.signal, "signal"), patch.object(start.subprocess, "Popen", return_value=listener) as popen, patch.object(start, "stop_group") as stop, patch.object(start, "stop_ci_children") as children:
            self.assertEqual(start.main(), 70)
        self.assertEqual(popen.call_args.args[0], [str(start.INSTALL / "bin/Runner.Listener"), "run"])
        self.assertEqual(popen.call_args.kwargs["user"], 1001)
        self.assertNotIn(TOKEN, repr(popen.call_args))
        self.assertEqual([call.args for call in stop.call_args_list], [(listener,), (database,)])
        children.assert_called_once()
        secret.unlink.assert_called_once_with(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
