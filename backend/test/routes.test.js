const test = require('node:test');
const assert = require('node:assert/strict');
const { listen, post, fakeKubeApi, pod } = require('./helpers');

process.env.HOSTNAME = 'backend-self';
const k8sClient = require('../src/k8s-client');
const readinessState = require('../src/utils/readiness-state');

const PODS = '/api/v1/namespaces/kubelab/pods';
const STS = '/apis/apps/v1/namespaces/kubelab/statefulsets/postgres';

// Point the real routes at the fake API server. Must happen before they are loaded.
let api;
k8sClient.getK8sClient = () => ({ k8sApi: api.core, coreV1Api: api.core, appsV1Api: api.apps });
const { createApp } = require('../src/app');

async function setup(t, handlers) {
  api = await fakeKubeApi(handlers);
  const app = await listen(createApp({ mock: false }));
  t.after(() => { app.close(); api.close(); readinessState.restore(); });
  return app;
}

test('a request without the custom header cannot trigger a simulation', async (t) => {
  const app = await setup(t, {});
  const res = await post(`${app.url}/api/simulate/kill-all-pods`, {}, {});
  assert.equal(res.status, 403);
  assert.equal(api.calls.length, 0);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('kill-pod ignores a requested namespace and refuses non-backend pods', async (t) => {
  const app = await setup(t, {
    [`GET ${PODS}`]: [200, { items: [pod('backend-a')] }],
    [`DELETE ${PODS}/backend-a`]: [200, {}],
  });
  const refused = await post(`${app.url}/api/simulate/kill-pod`, { podName: 'coredns-1', namespace: 'kube-system' });
  assert.equal(refused.status, 400);
  const killed = await post(`${app.url}/api/simulate/kill-pod`, { namespace: 'kube-system' });
  assert.equal((await killed.json()).data.podName, 'backend-a');
  assert.ok(api.calls.every((c) => c.path.startsWith('/api/v1/namespaces/kubelab/')));
});

test('database failure and restore send a patch the API server accepts', async (t) => {
  const app = await setup(t, { [`PATCH ${STS}`]: [200, {}] });
  assert.equal((await post(`${app.url}/api/simulate/db-failure`)).status, 200);
  assert.equal((await post(`${app.url}/api/simulate/restore-db`)).status, 200);
  assert.deepEqual(api.calls.map((c) => c.body.spec.replicas), [0, 1]);
});

test('restore-readiness reaches the failing pod directly, not through the Service', async (t) => {
  const received = [];
  const otherPod = await listen((req, res) => {
    received.push([req.url, req.headers['x-kubelab-forwarded']]);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  t.after(otherPod.close);
  process.env.PORT = String(otherPod.port);
  t.after(() => { delete process.env.PORT; });

  const app = await setup(t, { [`GET ${PODS}`]: [200, { items: [pod('backend-self'), pod('backend-failing', { ready: false })] }] });
  const res = await post(`${app.url}/api/simulate/restore-readiness`, { podName: 'backend-failing' });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.restored, ['backend-self', 'backend-failing']);
  assert.deepEqual(received, [['/api/simulate/restore-readiness', '1']]);
});

test('fail-readiness turns /ready red while /health stays green', async (t) => {
  const app = await setup(t, {});
  await post(`${app.url}/api/simulate/fail-readiness`, { durationSeconds: 60 });
  assert.equal((await fetch(`${app.url}/ready`)).status, 503);
  assert.equal((await fetch(`${app.url}/health`)).status, 200);
});

test('a simulation aimed at a pod that is not ours is refused, and runs nowhere', async (t) => {
  const app = await setup(t, { [`GET ${PODS}`]: [200, { items: [] }] });
  for (const name of ['cpu-stress', 'memory-stress', 'fail-readiness']) {
    const reply = await post(`${app.url}/api/simulate/${name}`, { target: 'backend-nope' });
    assert.equal(reply.status, 400, name);
  }
  assert.notEqual((await fetch(`${app.url}/ready`)).status, 503);
});

test('cluster status reports an API failure instead of an empty cluster', async (t) => {
  const app = await setup(t, {
    [`GET ${PODS}`]: [403, { code: 403, message: 'forbidden' }],
    'GET /api/v1/nodes': [200, { items: [] }],
  });
  const res = await fetch(`${app.url}/api/cluster/status`);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /RBAC/);
});

test('cluster status exposes what the UI needs to recover after a reload', async (t) => {
  const app = await setup(t, {
    [`GET ${PODS}`]: [200, { metadata: { resourceVersion: '812' }, items: [pod('backend-a', { ready: false })] }],
    'GET /api/v1/nodes': [200, { items: [{ metadata: { name: 'w1', labels: {} }, spec: { unschedulable: true }, status: {} }] }],
    [`GET ${STS}`]: [200, { spec: { replicas: 0 }, status: {} }],
  });
  const { data } = await (await fetch(`${app.url}/api/cluster/status`)).json();
  assert.equal(data.mock, false);
  assert.equal(data.version, '812');
  assert.equal(data.pods[0].ready, false);
  assert.equal(data.nodes[0].unschedulable, true);
  assert.deepEqual(data.database, { desiredReplicas: 0, readyReplicas: 0 });
});

test('the event feed returns the newest events, even though Kubernetes lists them by name', async (t) => {
  const items = Array.from({ length: 60 }, (_, i) => ({ reason: `r${i}`, lastTimestamp: new Date(i * 1000).toISOString() }));
  const app = await setup(t, { 'GET /api/v1/namespaces/kubelab/events': [200, { items }] });
  const { data } = await (await fetch(`${app.url}/api/cluster/events?limit=5`)).json();
  assert.deepEqual(data.events.map((e) => e.reason), ['r59', 'r58', 'r57', 'r56', 'r55']);
  assert.ok(Number(api.calls[0].query.get('limit')) >= 1000);
});
