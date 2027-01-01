# Kill Pod

Deletes a running backend pod via the Kubernetes API. Kubernetes creates a replacement at once. It is Ready after 10–20 seconds.

**Before clicking**: open a terminal and run:
```bash
kubectl get pods -n kubelab -l app=backend -w
```

## What You'll See

![Pod kill — watch transition](../images/pod-kill-output.png)

```
NAME                       READY   STATUS        RESTARTS
backend-6d4f8b9c7-xk2qp   1/1     Running       0
backend-6d4f8b9c7-xk2qp   1/1     Terminating   0       ← deleted
backend-6d4f8b9c7-n7mw3   0/1     Pending       0       ← new pod
backend-6d4f8b9c7-n7mw3   0/1     ContainerCreating
backend-6d4f8b9c7-n7mw3   1/1     Running       0       ← healthy
```

The name changed, so that's a different pod. A ReplicaSet can only create new pods; it never brings a deleted one back.

A **crashed container** is different: the kubelet restarts it inside the same pod, so the name stays and RESTARTS goes up. You'll see that in [OOMKill](oomkill.md).

## What Happened

1. You called DELETE on the pod via the Kubernetes API
2. API server set `deletionTimestamp` on the pod object in etcd
3. Endpoints controller removed the pod from the Service load balancer **immediately** (before SIGTERM)
4. ReplicaSet controller noticed actual=1, desired=2 → created a replacement in parallel
5. Scheduler placed the new pod on an available node
6. Kubelet pulled the image, started the container, ran the readiness probe
7. Once readiness passed, Endpoints controller added the new pod back

## Verify

```bash
# See the full control-plane event sequence
kubectl get events -n kubelab --sort-by=.lastTimestamp | tail -10
# Killing → SuccessfulCreate → Scheduled → Pulled → Started

# Confirm new pod is serving traffic
kubectl get endpoints -n kubelab backend

# Application logs (optional — follow the new pod's stdout)
kubectl logs -n kubelab <pod-name> -f
# After a restart, use --previous to see the crashed container's last output
```

## Production Insight

High RESTARTS = investigate why pods are dying, not the replacement itself.

```bash
kubectl describe pod -n kubelab <pod-name> | grep -A 5 "Last State:"
# OOMKilled (exit 137) → memory limit too low or memory leak
# Exit 1 → application crash, check logs
```

Alert on: `rate(kube_pod_container_status_restarts_total[15m]) > 0.1`

**Back**: [All Scenarios ←](../failure-scenarios.md) · **Next**: [Drain Node →](node-drain.md)

