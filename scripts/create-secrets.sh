#!/bin/bash
# Gives the cluster the two passwords KubeLab needs, and never replaces ones it already has.
#   k8s/secrets.yaml exists   → use it
#   otherwise                 → a random database password, and the Grafana login from the README
# Uses the cluster kubectl points to. Set KUBECTL="microk8s kubectl" if you need to.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
k() { ${KUBECTL:-kubectl} "$@"; }

if [ -f k8s/secrets.yaml ]; then k apply -f k8s/secrets.yaml; exit; fi

if ! k get secret postgres-secret -n kubelab >/dev/null 2>&1; then
  # Passed on stdin, so the password never shows up in the process list
  db=$(openssl rand -hex 16)
  k create -f - <<EOF
apiVersion: v1
kind: Secret
metadata: { name: postgres-secret, namespace: kubelab }
type: Opaque
stringData:
  password: "$db"
  connection-string: "postgresql://kubelab:$db@postgres:5432/kubelab"
EOF
fi
if ! k get secret grafana-secret -n kubelab >/dev/null 2>&1; then
  k create secret generic grafana-secret -n kubelab --from-literal=admin-user=admin --from-literal=admin-password=kubelab-grafana-2026
fi
