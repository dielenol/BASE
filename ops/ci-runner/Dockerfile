# Temporary, repository-only Linux runner. No Docker socket or production volumes.
FROM node:24-bookworm-slim AS node
FROM mcr.microsoft.com/playwright:v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48

USER root
ENV DEBIAN_FRONTEND=noninteractive PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -sf ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -sf ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git openssh-client jq python3 procps iptables \
      build-essential libicu74 libssl3t64 libkrb5-3 zlib1g \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl --fail --silent --show-error --proto '=https' --tlsv1.2 \
      https://www.postgresql.org/media/keys/ACCC4CF8.asc \
      -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
 && printf '%s\n' 'Types: deb' 'URIs: https://apt.postgresql.org/pub/repos/apt' 'Suites: noble-pgdg' \
      "Architectures: $(dpkg --print-architecture)" 'Components: main' \
      'Signed-By: /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc' > /etc/apt/sources.list.d/pgdg.sources \
 && printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d \
 && chmod 755 /usr/sbin/policy-rc.d \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17 postgresql-client-17 \
 && apt-get purge -y sudo \
 && rm -rf /var/lib/apt/lists/* /etc/sudoers.d /var/lib/postgresql/17/main \
 && npm install --global pnpm@10.32.1 \
 && test "$(node -p 'process.versions.node.split(".")[0]')" = 24 \
 && test "$(pnpm --version)" = 10.32.1 \
 && if getent passwd pwuser >/dev/null; then userdel --remove pwuser; fi \
 && if getent group pwuser >/dev/null; then groupdel pwuser; fi \
 && if getent passwd 1001 >/dev/null || getent group 1001 >/dev/null; then exit 1; fi \
 && find / -xdev -uid 1001 -exec chown root:root {} + \
 && groupadd --gid 1001 base-ci \
 && useradd --uid 1001 --gid 1001 --home-dir /runner-state/home --no-create-home --shell /bin/bash base-ci \
 && install -d -m 755 /opt/actions-runner /opt/base-ci /runner-state \
 && install -d -m 700 /runner-state/root-tmp \
 && install -d -o 1001 -g 1001 -m 700 /runner-state/work /runner-state/diag /runner-state/toolcache /runner-state/tmp /runner-state/home /runner-state/evidence \
 && install -d -o postgres -g postgres -m 700 /runner-state/postgres /runner-state/postgres-socket \
 && find /usr /bin /sbin -xdev -type f -perm /6000 -exec chmod a-s {} + \
 && find / -xdev \( -type d -o -type f \) -perm -0002 -exec chmod o-w {} + \
 && chmod 755 /tmp /var/tmp

ARG RUNNER_VERSION
ARG RUNNER_SHA256
RUN python3 -c 'import os,re; assert re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",os.environ["RUNNER_VERSION"]); assert re.fullmatch(r"[0-9a-f]{64}",os.environ["RUNNER_SHA256"])' \
 && case "$(dpkg --print-architecture)" in amd64) runner_arch=x64 ;; arm64) runner_arch=arm64 ;; *) exit 1 ;; esac \
 && curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --tlsv1.2 \
      --connect-timeout 20 --max-time 300 \
      "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-${runner_arch}-${RUNNER_VERSION}.tar.gz" \
      -o /tmp/actions-runner.tar.gz \
 && printf '%s  %s\n' "$RUNNER_SHA256" /tmp/actions-runner.tar.gz | sha256sum --check --status \
 && tar --extract --gzip --file /tmp/actions-runner.tar.gz --directory /opt/actions-runner \
 && rm /tmp/actions-runner.tar.gz \
 && rm -rf /opt/actions-runner/_diag \
 && ln -s /runner-state/diag /opt/actions-runner/_diag \
 && touch /opt/actions-runner/.env \
 && chown -R root:root /opt/actions-runner \
 && chmod -R go-w /opt/actions-runner \
 && chown 1001:1001 /runner-state/diag

COPY --chown=root:root ops/ci-runner/start.py ops/ci-runner/job-start.sh ops/ci-runner/job-complete.sh ops/ci-runner/network.sh /opt/base-ci/
RUN chmod 755 /opt/base-ci/start.py /opt/base-ci/job-start.sh /opt/base-ci/job-complete.sh /opt/base-ci/network.sh \
 && chmod 644 /opt/actions-runner/.env
WORKDIR /opt/actions-runner
ENTRYPOINT ["/usr/bin/python3", "-I", "/opt/base-ci/start.py"]
