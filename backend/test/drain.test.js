const test = require('node:test');
const assert = require('node:assert/strict');
const { drainNode } = require('../src/utils/drain');
const { fakeKubeApi, pod } = require('./helpers');

const NODE = '/api/v1/nodes/worker-1';
const PODS = '/api/v1/namespaces/kubelab/pods';
const evict = (name) => `POST ${PODS}/${name}/eviction`;
const worker = { metadata: { name: 'worker-1', labels: {} }, spec: {}, status: {} };
const options = (api, extra) => ({ core: api.core, nodeName: 'worker-1', namespace: 'kubelab', selfPod: 'backend-self', sleep: async () => {}, ...extra });

test('cordons with a valid patch, only lists kubelab pods on that node, skips DaemonSets, evicts itself last', async (t) => {
  const api = await fakeKubeApi({
    [`GET ${NODE}`]: [200, worker],
    [`PATCH ${NODE}`]: [200, worker],
    [`GET ${PODS}`]: [200, { items: [pod('backend-self'), pod('frontend-a'), pod('node-exporter-x', { owner: 'DaemonSet' })] }],
    [evict('backend-self')]: [201, {}],
    [evict('frontend-a')]: [201, {}],
  });
  t.after(api.close);

  const result = await drainNode(options(api));

  assert.deepEqual(result.summary, { total: 3, evicted: 2, skipped: 1, failed: 0, pdbBlocked: 0 });
  const patch = api.calls.find((c) => c.method === 'PATCH');
  assert.equal(patch.type, 'application/merge-patch+json');
  assert.deepEqual(patch.body, { spec: { unschedulable: true } });
  assert.equal(api.calls.find((c) => c.path === PODS).query.get('fieldSelector'), 'spec.nodeName=worker-1');
  const evictions = api.calls.filter((c) => c.path.endsWith('/eviction')).map((c) => c.path.split('/').at(-2));
  assert.deepEqual(evictions, ['frontend-a', 'backend-self']);
});

test('the argument order the old code used is refused with 415', async (t) => {
  const api = await fakeKubeApi({ [`PATCH ${NODE}`]: [200, worker] });
  t.after(api.close);
  const headers = { headers: { 'Content-Type': 'application/merge-patch+json' } };
  await assert.rejects(
    api.core.patchNode('worker-1', { spec: {} }, undefined, undefined, undefined, undefined, headers),
    (err) => err.statusCode === 415
  );
});

test('missing eviction permission: uncordons again and says how to fix it', async (t) => {
  const api = await fakeKubeApi({
    [`GET ${NODE}`]: [200, worker],
    [`PATCH ${NODE}`]: [200, worker],
    [`GET ${PODS}`]: [200, { items: [pod('backend-a')] }],
    [evict('backend-a')]: [403, { kind: 'Status', code: 403, message: 'forbidden' }],
  });
  t.after(api.close);
  await assert.rejects(drainNode(options(api)), (err) => err.statusCode === 403 && /rbac\.yaml/.test(err.message));
  assert.deepEqual(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body.spec.unschedulable), [true, false]);
});

test('waits for a PodDisruptionBudget, then succeeds', async (t) => {
  let tries = 0;
  const api = await fakeKubeApi({
    [`GET ${NODE}`]: [200, worker],
    [`PATCH ${NODE}`]: [200, worker],
    [`GET ${PODS}`]: [200, { items: [pod('backend-a')] }],
    [evict('backend-a')]: () => (++tries < 3 ? [429, { code: 429, message: 'disruption budget' }] : [201, {}]),
  });
  t.after(api.close);
  const { summary } = await drainNode(options(api));
  assert.equal(tries, 3);
  assert.equal(summary.evicted, 1);
});

test('gives up on a budget that never allows it, and reports that as a failure', async (t) => {
  let clock = 0;
  const api = await fakeKubeApi({
    [`GET ${NODE}`]: [200, worker],
    [`PATCH ${NODE}`]: [200, worker],
    [`GET ${PODS}`]: [200, { items: [pod('backend-a')] }],
    [evict('backend-a')]: [429, { code: 429, message: 'disruption budget' }],
  });
  t.after(api.close);
  const { summary } = await drainNode(options(api, { now: () => clock, sleep: async (ms) => { clock += ms; } }));
  assert.deepEqual([summary.evicted, summary.failed, summary.pdbBlocked], [0, 1, 1]);
});

test('refuses the control plane even when kubeadm sets the label to an empty string', async (t) => {
  const api = await fakeKubeApi({
    [`GET ${NODE}`]: [200, { ...worker, metadata: { name: 'worker-1', labels: { 'node-role.kubernetes.io/control-plane': '' } } }],
  });
  t.after(api.close);
  await assert.rejects(drainNode(options(api)), (err) => err.statusCode === 400);
  assert.equal(api.calls.filter((c) => c.method === 'PATCH').length, 0);
});
