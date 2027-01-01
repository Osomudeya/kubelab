#!/usr/bin/env bash
# Load locally built v2 images into MicroK8s and deploy KubeLab with them.
# Run on the host where both Docker (with built images) and MicroK8s are available.
#
# Usage: ./scripts/deploy-microk8s-v2.sh [version]
#   version defaults to 2. Example: ./scripts/deploy-microk8s-v2.sh 2
#
# If MicroK8s runs in a VM (e.g. Multipass): build on your Mac, then copy the
# image tarballs into the VM and run the import + deploy steps there, or push
# to Docker Hub and run: ./scripts/update-manifests.sh veeno 2 && ./scripts/deploy-all-microk8s.sh

set -e

VERSION="${1:-2}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$SCRIPT_DIR/.."
K8S_DIR="$PROJECT_ROOT/k8s"
BACKEND_IMAGE="veeno/kubelab-backend:${VERSION}"
FRONTEND_IMAGE="veeno/kubelab-frontend:${VERSION}"
TMP_DIR="${TMPDIR:-/tmp}/kubelab-v2-$$"

echo "Deploying KubeLab v${VERSION} to MicroK8s (local images)"
echo "  Backend:  $BACKEND_IMAGE"
echo "  Frontend: $FRONTEND_IMAGE"
echo ""

# Check MicroK8s (no API check — if API is unreachable, deploy will fail with a clear error)
if ! command -v microk8s &> /dev/null; then
    echo "microk8s not found. Install: sudo snap install microk8s --classic"
    exit 1
fi
if ! microk8s status 2>/dev/null | grep -q "is running"; then
    echo "MicroK8s is not running. Start it with: microk8s start"
    exit 1
fi
echo "MicroK8s is running. Proceeding (use 'microk8s kubectl' for cluster access)."
echo ""

# Ensure images exist locally
for img in "$BACKEND_IMAGE" "$FRONTEND_IMAGE"; do
    if ! docker image inspect "$img" &> /dev/null; then
        echo "Image $img not found. Build it first: docker build -t $img backend   (or frontend)"
        exit 1
    fi
done

# Save and import into MicroK8s
mkdir -p "$TMP_DIR"
trap "rm -rf '$TMP_DIR'" EXIT

for name in backend frontend; do
    if [[ "$name" == "backend" ]]; then img="$BACKEND_IMAGE"; else img="$FRONTEND_IMAGE"; fi
    tar_path="$TMP_DIR/${name}.tar"
    echo "  Saving $img to tar (may take 30-60s)..."
    docker save "$img" -o "$tar_path"
    echo "  Importing $img into MicroK8s..."
    # Prefer cluster-wide (MicroK8s 1.25+); fallback to node-local
    if microk8s images import < "$tar_path" 2>/dev/null; then
        echo "  Imported $img (cluster-wide)"
    elif microk8s ctr image import - < "$tar_path" 2>/dev/null; then
        echo "  Imported $img (node-local; for multi-node, run this on each node or use a registry)"
    else
        echo "  Failed to import $img (run without 2>/dev/null to see errors)"
        exit 1
    fi
done
echo ""

# Point manifests at v2 images
echo "Updating manifests to use :${VERSION} images..."
"$SCRIPT_DIR/update-manifests.sh" veeno "$VERSION"
echo ""

# Deploy
echo "Deploying to MicroK8s..."
"$SCRIPT_DIR/deploy-all-microk8s.sh"
echo ""

echo "Done. To test:"
echo "  microk8s kubectl port-forward -n kubelab svc/frontend 8080:80"
echo "  Open http://localhost:8080 and run Simulation #2 (Drain worker node)."
echo ""
echo "Note: Use 'microk8s kubectl' for MicroK8s. Plain 'kubectl' may point at another cluster (e.g. EKS)."
echo ""
echo "To revert to :latest from Docker Hub:"
echo "  ./scripts/update-manifests.sh veeno latest"
echo "  ./scripts/deploy-all-microk8s.sh"
