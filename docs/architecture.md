# Architecture

```
Browser → Frontend (React/Nginx :30080)
               ↓ /api/*
          Backend (Node.js :3000)
               ↓                    ↓
          PostgreSQL          Kubernetes API
```

Backend lives inside the cluster and controls it. When you kill a pod, the backend calls `DELETE /api/v1/namespaces/kubelab/pods/<name>` via its ServiceAccount token.

## Components

| Component | Type | Port | Notes |
|-----------|------|------|-------|
| Frontend | Deployment (2) | 30080 | React app, served by Nginx. Nginx proxies `/api/*` to backend |
| Backend | Deployment (2) | 3000 (ClusterIP) | Node.js. Calls Kubernetes API, serves cluster state to frontend |
| PostgreSQL | StatefulSet (1) | 5432 | The app's request counter. StatefulSet for stable name + PVC |
| Prometheus | Deployment (1) | 9090 (ClusterIP — port-forward to access) | Scrapes metrics every 15s, 7-day retention |
| Grafana | Deployment (1) | 30300 | Dashboards. Login: `admin` / `kubelab-grafana-2026` |
| kube-state-metrics | Deployment (1) | — | Kubernetes object metrics (pod restarts, replica counts) |
| node-exporter | DaemonSet | — | Node-level metrics (CPU, memory, disk) — one pod per node |

## Authentication

The backend uses a ServiceAccount (`kubelab-backend-sa`) — no kubeconfig file. The token is automatically mounted at `/var/run/secrets/kubernetes.io/serviceaccount/token`. The `@kubernetes/client-node` library picks it up automatically when `KUBERNETES_SERVICE_HOST` is set.

## RBAC

`kubelab-backend-role` allows — namespace-scoped to `kubelab`:

| Resource | Verbs |
|----------|-------|
| pods | get, list, delete |
| pods/eviction | create |
| events | get, list |
| statefulsets | get, list, patch |

`kubelab-node-role` is a ClusterRole, because nodes don't belong to a namespace:

| Resource | Verbs | Why |
|----------|-------|-----|
| nodes | get, list, patch | Show nodes, cordon and uncordon |

It grants nothing on pods, so the backend can't touch pods outside `kubelab`.

## NetworkPolicies

- **Frontend**: egress to backend only
- **Backend**: ingress from frontend, Prometheus and other backend pods; egress to other backend pods, postgres (:5432) and the Kubernetes API (:443)
- **Postgres**: ingress from backend only, no egress
- **Prometheus**: scrapes all pods on :3000 (backend metrics) and :9100 (node-exporter)

## Storage

All PVCs use MicroK8s `hostpath` StorageClass — data is stored on the node's local disk. This works for a lab. In production, use network-attached storage (EBS, GCE PD) so PVCs can follow pods across nodes when a node fails.

## Why StatefulSet for Postgres?

StatefulSet guarantees:
1. Stable pod name: `postgres-0` (not `postgres-abc123`)
2. Stable PVC binding: `postgres-0` always mounts `postgres-data-postgres-0`
3. Ordered startup and shutdown

If `postgres-0` is deleted, Kubernetes recreates it with the same name and reattaches the same PVC. No data loss. A Deployment can't guarantee this.

## Why 3 Nodes?

Two worker nodes are required for the drain simulation. Draining a node evicts its pods — they need somewhere to go. With 1 worker, evicted pods stay Pending indefinitely. With 2+ workers, you can drain one and watch pods reschedule onto the other.
