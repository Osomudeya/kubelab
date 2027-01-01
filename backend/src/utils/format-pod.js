/**
 * Shape a Kubernetes Pod for the UI.
 *
 * `actualStatus` is what is true NOW, like the STATUS column in kubectl.
 * A past OOMKill is reported separately, so a recovered pod isn't shown as dead.
 */
function formatPod(pod) {
  const cs = pod.status.containerStatuses?.[0];
  const ready = pod.status.conditions?.find((c) => c.type === 'Ready')?.status === 'True';
  const current = pod.metadata.deletionTimestamp
    ? 'Terminating'
    : cs?.state?.waiting?.reason || cs?.state?.terminated?.reason || pod.status.phase || '';
  return {
    name: pod.metadata.name,
    namespace: pod.metadata.namespace,
    status: pod.status.phase,
    actualStatus: current.toLowerCase(),
    ready,
    lastTerminationReason: cs?.lastState?.terminated?.reason || null,
    restartCount: cs?.restartCount ?? 0,
    nodeName: pod.spec.nodeName,
    createdAt: pod.metadata.creationTimestamp,
    startedAt: cs?.state?.running?.startedAt ?? null,
    labels: pod.metadata.labels,
    containers: pod.spec.containers.map((c) => ({
      name: c.name,
      image: c.image,
      ready: pod.status.containerStatuses?.find((s) => s.name === c.name)?.ready || false,
    })),
  };
}

module.exports = { formatPod };
