/** Pure helpers that read facts out of a /cluster/status payload (`status.data`). */

export const backendPods = (data) => (data?.pods || []).filter((p) => p.name?.startsWith('backend'));

/** Ready = gets traffic. Older backends don't send `ready`, so fall back to the pod phase. */
export const isReady = (pod) =>
  pod.ready ?? (pod.status === 'Running' && (pod.containers || []).every((c) => c.ready));

export const readyBackends = (data) =>
  backendPods(data).filter((p) => isReady(p) && p.actualStatus !== 'terminating');


/** Read from the cluster, not from memory, so Uncordon survives a page reload. */
export const cordonedWorker = (data) =>
  (data?.nodes || []).find((n) => n.role === 'worker' && n.unschedulable)?.name ?? null;

/** Same idea for the database: null = unknown. */
export function isDatabaseDown(data) {
  if (!data?.nodes?.length) return null;
  if (data.database) return data.database.desiredReplicas === 0;
  return !data.pods.some((p) => p.name?.startsWith('postgres'));
}

const PROBLEM_STATES = ['failed', 'error', 'crashloopbackoff', 'errimagepull', 'imagepullbackoff', 'createcontainerconfigerror', 'oomkilled'];

/** Pods that need attention: broken, pending, or running but not ready. */
export const problemPods = (data) => (data?.pods || []).filter((p) => {
  const state = (p.actualStatus || p.status || '').toLowerCase();
  if (state === 'terminating' || p.status === 'Succeeded') return false;
  return PROBLEM_STATES.includes(state) || p.status === 'Pending' || p.status === 'Failed' || !isReady(p);
});

/** "backend-6d4f8b9c7-xk2qp" → { app: "backend", id: "xk2qp" }. The id is what changes on replacement. */
export function splitPodName(name = '') {
  // The hash is a number in disguise: usually 9 or 10 characters, but it can be shorter.
  // A DaemonSet pod has no ReplicaSet hash, and "exporter" would pass for one. So look for it first.
  const match = name.match(/^(node-exporter)-([a-z0-9]{5})$/) || name.match(/^(.+?)-[a-z0-9]{1,10}-([a-z0-9]{5})$/);
  return match ? { app: match[1], id: match[2] } : { app: name, id: null };
}

const TRUST_MS = 10000;

/**
 * Every backend pod caches the cluster for a moment, so an answer can be older than the one before it, and a pod
 * that just appeared would seem to vanish. Keep the newer one. `age` is how long ago we got `last`: after a while
 * take whatever comes, or a rebuilt cluster (which counts from zero) would never show.
 */
export const newerStatus = (last, next, age) => {
  const [a, b] = [Number(last?.data?.version), Number(next?.data?.version)];
  return a && b && b < a && age < TRUST_MS ? last : next;
};
