#!/bin/bash -p
# Installed root-owned outside the writable workspace. Never source job files.
set +x
set -euo pipefail

# Never let a local invocation target another user's processes. In the runner,
# Listener, Worker and this hook all use exactly UID 1001.
if [ "$(/usr/bin/id -u)" != 1001 ]; then
  echo 'base_ci_hook: unexpected_uid' >&2
  exit 125
fi

deny() {
  echo 'base_ci_hook: job_metadata_denied' >&2
  # Merely failing a hook still permits if:always() steps. Kill the whole job
  # identity, including Listener and Worker, before any such step can execute.
  /usr/bin/pkill -KILL -u 1001
  exit 126
}

[ "${GITHUB_REPOSITORY_ID:-}" = 1300047178 ] || deny
[ "${GITHUB_REPOSITORY:-}" = dielenol/BASE ] || deny
[ "${GITHUB_REF:-}" = refs/heads/main ] || deny
case "${GITHUB_EVENT_NAME:-}" in push|workflow_dispatch) ;; *) deny ;; esac
[ "${GITHUB_WORKFLOW_REF:-}" = dielenol/BASE/.github/workflows/ci.yml@refs/heads/main ] || deny

echo 'base_ci_hook: main_job_allowed'
# Workspace and PG cleanup is intentionally root-controlled at fresh container
# startup. Deleting _work/_temp here would remove Runner's current event/files.
