#!/bin/bash
# Only the task-owned network namespace; never use --network host.
set -euo pipefail
test "$(cat /proc/sys/net/ipv6/conf/all/disable_ipv6)" = 1
iptables -w -P INPUT DROP
iptables -w -P OUTPUT DROP
iptables -w -P FORWARD DROP
iptables -w -F INPUT
iptables -w -F OUTPUT
iptables -w -A INPUT -i lo -j ACCEPT
iptables -w -A OUTPUT -o lo -j ACCEPT
iptables -w -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -w -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
for resolver in 1.1.1.1 9.9.9.9; do
  iptables -w -A OUTPUT -d "$resolver" -p udp --dport 53 -j ACCEPT
  iptables -w -A OUTPUT -d "$resolver" -p tcp --dport 53 -j ACCEPT
done
# Only the fixed deploy host accepts SSH. HTTPS is needed for the existing
# notification worker's authenticated readiness and Dokploy deployment webhook.
iptables -w -A OUTPUT -d 46.250.253.225 -p tcp -m multiport --dports 22,443 -j ACCEPT
iptables -w -A OUTPUT -d 46.250.253.225 -j REJECT
for blocked in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4; do
  iptables -w -A OUTPUT -d "$blocked" -j REJECT
done
iptables -w -A OUTPUT -p tcp --dport 443 -j ACCEPT
echo 'base_ci_network: rules_ready'
exec sleep infinity
