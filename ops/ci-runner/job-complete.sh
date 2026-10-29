#!/bin/bash -p
set +x
set -euo pipefail
[ "$(/usr/bin/id -u)" = 1001 ] || exit 125
# Listener must remain alive for the two gated deployment jobs. Runner's normal
# process cleanup handles tracked job children; the root supervisor kills all
# remaining UID1001 processes and PostgreSQL when this temporary runner exits.
# Never reset DB/work files from a job-owned hook while Listener is running.
echo 'base_ci_hook: job_complete'
