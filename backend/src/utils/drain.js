/**
 * Cordon a node and evict KubeLab's pods from it.
 *
 * Differs from `kubectl drain` in one deliberate way: only pods in the kubelab
 * namespace are evicted, so the lab never disturbs other workloads.
 */
const { kubeStatus, kubeMessage } = require('./kube-error');

const MERGE_PATCH = { headers: { 'Content-Type': 'application/merge-patch+json' } };

const setUnschedulable = (core, nodeName, unschedulable) =>
  core.patchNode(nodeName, { spec: { unschedulable } },
    undefined, undefined, undefined, undefined, undefined, MERGE_PATCH);

const isControlPlane = (node) => {
  const labels = node.metadata?.labels || {};
  // kubeadm sets this label with an EMPTY value, so test for presence, not truthiness.
  return 'node-role.kubernetes.io/control-plane' in labels ||
    'node.kubernetes.io/microk8s-controlplane' in labels;
};

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

async function drainNode({
  core, nodeName, namespace, selfPod,
  retryBudgetMs = 25000, retryDelayMs = 2000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now,
}) {
  const { body: node } = await core.readNode(nodeName);
  if (isControlPlane(node)) throw httpError(400, 'Cannot drain the control-plane node.');

  await setUnschedulable(core, nodeName, true);

  const { body: list } = await core.listNamespacedPod(
    namespace, undefined, undefined, undefined, `spec.nodeName=${nodeName}`
  );

  // Evict the pod running this code last, so it can finish the others first.
  const pods = [...list.items].sort((a, b) =>
    Number(a.metadata.name === selfPod) - Number(b.metadata.name === selfPod));

  const deadline = now() + retryBudgetMs;
  const results = [];

  for (const pod of pods) {
    const podName = pod.metadata.name;
    if (pod.metadata.ownerReferences?.some((ref) => ref.kind === 'DaemonSet')) {
      results.push({ podName, skipped: true, reason: 'DaemonSet pod' });
      continue;
    }

    for (;;) {
      try {
        await core.createNamespacedPodEviction(podName, namespace, {
          apiVersion: 'policy/v1', kind: 'Eviction', metadata: { name: podName, namespace },
        });
        results.push({ podName, evicted: true });
        break;
      } catch (err) {
        const status = kubeStatus(err);
        if (status === 404) { results.push({ podName, evicted: true }); break; } // already gone
        if (status === 403 && !results.some((r) => r.evicted)) {
          // Nothing was evicted and nothing will be: don't leave the node cordoned.
          await setUnschedulable(core, nodeName, false);
          throw httpError(403, 'Permission denied: the backend needs "create" on pods/eviction. Node was uncordoned again. Fix: kubectl apply -f k8s/security/rbac.yaml');
        }
        // 429 = a PodDisruptionBudget is protecting this pod. Wait for a replacement, like kubectl does.
        if (status === 429 && now() + retryDelayMs < deadline) { await sleep(retryDelayMs); continue; }
        results.push({ podName, evicted: false, pdbBlocked: status === 429, error: kubeMessage(err) });
        break;
      }
    }
  }

  const count = (fn) => results.filter(fn).length;
  return {
    nodeName,
    cordoned: true,
    evictionResults: results,
    summary: {
      total: results.length,
      evicted: count((r) => r.evicted),
      skipped: count((r) => r.skipped),
      failed: count((r) => r.evicted === false),
      pdbBlocked: count((r) => r.pdbBlocked),
    },
  };
}

module.exports = { drainNode, setUnschedulable, isControlPlane, MERGE_PATCH };
