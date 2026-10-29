#!/usr/bin/env bash
# The GitHub token travels only through stdin, never SSH arguments or files.
set +x
set -euo pipefail
umask 077

fail() { echo "::error::Agent deployment configuration is invalid ($1)." >&2; exit 1; }
for name in LIFE_OS_AGENT_DEPLOY_HOST LIFE_OS_AGENT_DEPLOY_USER LIFE_OS_AGENT_DEPLOY_PORT LIFE_OS_AGENT_DEPLOY_SSH_KEY LIFE_OS_AGENT_DEPLOY_KNOWN_HOSTS GITHUB_TOKEN GITHUB_SHA GITHUB_RUN_ID GITHUB_RUN_ATTEMPT; do
  [ -n "${!name:-}" ] || fail "$name"
done
[ "${GITHUB_REPOSITORY:-}" = "dielenol/BASE" ] || fail repository
[ "${GITHUB_REPOSITORY_ID:-}" = "1300047178" ] || fail repository_id
[ "${GITHUB_REF:-}" = "refs/heads/main" ] || fail ref
[[ "$LIFE_OS_AGENT_DEPLOY_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || fail host
[ "$LIFE_OS_AGENT_DEPLOY_USER" = deploy ] || fail user
[[ "$LIFE_OS_AGENT_DEPLOY_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && ((LIFE_OS_AGENT_DEPLOY_PORT <= 65535)) || fail port
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]] || fail sha
[[ "$GITHUB_RUN_ID" =~ ^[1-9][0-9]{0,19}$ ]] || fail run_id
[[ "$GITHUB_RUN_ATTEMPT" =~ ^[1-9][0-9]{0,5}$ ]] || fail attempt
((${#GITHUB_TOKEN} <= 4096)) || fail token

private_dir="$(mktemp -d)"
trap 'rm -rf -- "$private_dir"' EXIT
printf '%s\n' "$LIFE_OS_AGENT_DEPLOY_SSH_KEY" > "$private_dir/key"
printf '%s\n' "$LIFE_OS_AGENT_DEPLOY_KNOWN_HOSTS" > "$private_dir/known_hosts"
chmod 600 "$private_dir/key" "$private_dir/known_hosts"
# Python reads environment values directly; shell tracing stays disabled. The
# forced command validates repository/run/quality/current-main again remotely.
python3 - <<'PY' | timeout --signal=TERM --kill-after=15s 1100s ssh \
  -F /dev/null -T -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o "UserKnownHostsFile=$private_dir/known_hosts" -o GlobalKnownHostsFile=/dev/null \
  -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
  -i "$private_dir/key" -p "$LIFE_OS_AGENT_DEPLOY_PORT" \
  "$LIFE_OS_AGENT_DEPLOY_USER@$LIFE_OS_AGENT_DEPLOY_HOST" deploy-v1
import json, os, sys
payload = {"sha": os.environ["GITHUB_SHA"], "runId": os.environ["GITHUB_RUN_ID"],
           "runAttempt": int(os.environ["GITHUB_RUN_ATTEMPT"]), "token": os.environ["GITHUB_TOKEN"]}
sys.stdout.write(json.dumps(payload, separators=(",", ":")))
PY
