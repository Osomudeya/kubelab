#!/bin/bash
# A real cluster on this computer, with KubeLab on it. Needs Docker, kind and kubectl.
#
#   ./scripts/local-cluster.sh up      create the cluster (if needed), build, deploy
#   ./scripts/local-cluster.sh down    delete the cluster and the orders saved in it
#
# It keeps its own kubeconfig in this project, so your other clusters are never touched.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export KUBECONFIG="$PWD/kubelab.kubeconfig"
CLUSTER=kubelab
TAG=local-$(date +%Y%m%d%H%M%S)

if [ "${1:-}" = down ]; then kind delete cluster --name "$CLUSTER"; exit; fi
if [ "${1:-}" != up ]; then sed -n '2,7p' "$0"; exit 1; fi

docker info >/dev/null 2>&1 || { echo "Docker isn't running. Start Docker Desktop and try again."; exit 1; }

echo "1/4  Building the two images"
docker build -q -t "kubelab-backend:$TAG" backend & backend=$!
docker build -q -t "kubelab-frontend:$TAG" frontend & frontend=$!
wait $backend; wait $frontend

echo "2/4  Cluster"
if kind get clusters 2>/dev/null | grep -qx "$CLUSTER"; then kind export kubeconfig --name "$CLUSTER"
else kind create cluster --config setup/kind-cluster.yaml --wait 120s; fi
kind load docker-image "kubelab-backend:$TAG" "kubelab-frontend:$TAG" --name "$CLUSTER" --nodes "$CLUSTER-worker,$CLUSTER-worker2"

echo "3/4  Deploying"
kubectl apply -f k8s/base/namespace.yaml
./scripts/create-secrets.sh
kubectl apply -f k8s/security/
kubectl apply -f k8s/base/postgres.yaml
for app in backend frontend; do
  sed -E "s#veeno/(kubelab-$app):[^[:space:]]+#\1:$TAG#" "k8s/base/$app.yaml" | kubectl apply -f -
done
kubectl apply -f k8s/observability/

echo "4/4  Waiting for the pods"
kubectl -n kubelab rollout status statefulset/postgres --timeout=240s
for d in backend frontend prometheus grafana; do kubectl -n kubelab rollout status "deployment/$d" --timeout=240s; done
# Only this script's own images from earlier runs
for app in backend frontend; do
  docker images "kubelab-$app" --format '{{.Repository}}:{{.Tag}}' | grep ':local-' | grep -v ":$TAG$" | xargs -r docker rmi >/dev/null 2>&1 || true
done
echo
for _ in $(seq 1 30); do curl -fs http://localhost:30080/api/cluster/status | grep -q '"mock":false' && real=yes && break; sleep 2; done
[ "${real:-}" = yes ] || { echo "The pods are up, but KubeLab can't read the cluster. Check: kubectl logs -n kubelab -l app=backend"; exit 1; }
echo "KubeLab is connected to your real cluster:"
kubectl get nodes
echo
echo "KubeLab:  http://localhost:30080"
echo "Grafana:  http://localhost:30300"
echo "In your own terminal:  export KUBECONFIG=$KUBECONFIG"
