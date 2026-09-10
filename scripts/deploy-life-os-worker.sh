#!/usr/bin/env bash
set -euo pipefail

for name in DOKPLOY_WEBHOOK_URL WORKER_READY_URL WORKER_READY_TOKEN EXPECTED_SOURCE_REVISION; do
  if [ -z "${!name:-}" ]; then
    echo "::error::${name} is required."
    exit 1
  fi
done

force_deploy="${FORCE_WORKER_DEPLOY:-false}"
readiness_timeout="${WORKER_READY_TIMEOUT_SECONDS:-600}"
if [[ "$force_deploy" != "true" && "$force_deploy" != "false" ]]; then
  echo "::error::FORCE_WORKER_DEPLOY must be true or false."
  exit 1
fi
# Allow a shorter verification budget for diagnostics, never a longer CI wait.
if [[ ! "$readiness_timeout" =~ ^[1-9][0-9]{0,2}$ ]] || ((readiness_timeout > 600)); then
  echo "::error::WORKER_READY_TIMEOUT_SECONDS must be between 1 and 600."
  exit 1
fi

response_file="$(mktemp)"
readiness_file="$(mktemp)"
trap 'rm -f "$response_file" "$readiness_file"' EXIT

last_status="unreachable"
fetch_readiness() {
  if ! last_status="$(curl --silent --show-error \
    --connect-timeout 5 \
    --max-time 10 \
    -H "Authorization: Bearer $WORKER_READY_TOKEN" \
    --output "$readiness_file" \
    --write-out "%{http_code}" \
    "$WORKER_READY_URL")"; then
    last_status="unreachable"
  fi
  if [ "$last_status" = "401" ] || [ "$last_status" = "403" ]; then
    echo "::error::life-os-worker readiness authentication failed (HTTP $last_status)."
    exit 1
  fi
}

matches_expected_revision() {
  [ "$last_status" = "200" ] && jq -e \
    --arg expected "$EXPECTED_SOURCE_REVISION" \
    '.ready == true and .sourceRevision == $expected' \
    "$readiness_file" >/dev/null 2>&1
}

fetch_readiness
if [ "$force_deploy" = "false" ] && matches_expected_revision; then
  echo "life-os-worker is already ready at source revision $EXPECTED_SOURCE_REVISION; skipping deployment."
  exit 0
fi

payload="$(jq -nc \
  --arg ref "$GITHUB_REF" \
  --arg sha "$GITHUB_SHA" \
  --arg repo "$GITHUB_REPOSITORY" \
  '{ref: $ref, repository: {full_name: $repo}, head_commit: {id: $sha, message: "GitHub Actions life-os-worker deploy"}, commits: [{modified: ["apps/life-os-worker/package.json"]}]}')"

http_status="$(curl --silent --show-error \
  --connect-timeout 10 \
  --max-time 30 \
  -X POST \
  -H "Content-Type: application/json" \
  -H "X-GitHub-Event: push" \
  --data "$payload" \
  --output "$response_file" \
  --write-out "%{http_code}" \
  "$DOKPLOY_WEBHOOK_URL")"

if [ "$http_status" != "200" ]; then
  echo "::error::Dokploy rejected the life-os-worker deployment (HTTP $http_status)."
  exit 1
fi

deadline=$((SECONDS + readiness_timeout))
while ((SECONDS < deadline)); do
  fetch_readiness
  if matches_expected_revision; then
    echo "life-os-worker is ready at source revision $EXPECTED_SOURCE_REVISION."
    exit 0
  fi
  remaining=$((deadline - SECONDS))
  if ((remaining > 0)); then
    sleep "$((remaining < 5 ? remaining : 5))"
  fi
done

echo "::error::life-os-worker readiness verification timed out (HTTP $last_status)."
exit 1
