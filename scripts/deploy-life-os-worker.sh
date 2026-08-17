#!/usr/bin/env bash
set -euo pipefail

for name in DOKPLOY_WEBHOOK_URL WORKER_READY_URL WORKER_READY_TOKEN EXPECTED_SOURCE_REVISION; do
  if [ -z "${!name:-}" ]; then
    echo "::error::${name} is required."
    exit 1
  fi
done

response_file="$(mktemp)"
readiness_file="$(mktemp)"
trap 'rm -f "$response_file" "$readiness_file"' EXIT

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

deadline=$((SECONDS + 600))
last_status="unreachable"
while ((SECONDS < deadline)); do
  if last_status="$(curl --silent --show-error \
    --connect-timeout 5 \
    --max-time 10 \
    -H "Authorization: Bearer $WORKER_READY_TOKEN" \
    --output "$readiness_file" \
    --write-out "%{http_code}" \
    "$WORKER_READY_URL")"; then
    if [ "$last_status" = "200" ] && jq -e \
      --arg expected "$EXPECTED_SOURCE_REVISION" \
      '.ready == true and .sourceRevision == $expected' \
      "$readiness_file" >/dev/null 2>&1; then
      echo "life-os-worker is ready at source revision $EXPECTED_SOURCE_REVISION."
      exit 0
    fi
  else
    last_status="unreachable"
  fi
  sleep 5
done

echo "::error::life-os-worker readiness verification timed out (HTTP $last_status)."
exit 1
