const test = require('node:test');
const assert = require('node:assert/strict');
const { isMockMode } = require('../src/config');
const { clampSeconds } = require('../src/utils/duration');
const { formatPod } = require('../src/utils/format-pod');
const createAppRoutes = require('../src/routes/app');
const express = require('express');
const { listen, post, pod } = require('./helpers');

test('outside a cluster, mock mode is the default even with a kubeconfig', () => {
  const outside = () => false;
  assert.equal(isMockMode({}, outside), true);
  assert.equal(isMockMode({ KUBECONFIG: '/home/me/.kube/config' }, outside), true);
  assert.equal(isMockMode({ KUBELAB_ALLOW_KUBECONFIG: 'true' }, outside), false);
  assert.equal(isMockMode({}, () => true), false);
  assert.equal(isMockMode({ KUBELAB_MODE: 'mock', KUBELAB_ALLOW_KUBECONFIG: 'true' }, () => true), true);
});

test('durations are clamped', () => {
  assert.equal(clampSeconds(undefined, 60), 60);
  assert.equal(clampSeconds('abc', 60), 60);
  assert.equal(clampSeconds(-5, 60), 60);
  assert.equal(clampSeconds(999999, 60), 300);
  assert.equal(clampSeconds(30, 60), 30);
});

test('a pod that recovered from an OOMKill is shown as running, with its history', () => {
  const p = formatPod(pod('backend-a', {
    status: { containerStatuses: [{ name: 'c', ready: true, restartCount: 1, state: { running: {} }, lastState: { terminated: { reason: 'OOMKilled' } } }] },
  }));
  assert.equal(p.actualStatus, 'running');
  assert.equal(p.lastTerminationReason, 'OOMKilled');
  assert.equal(p.restartCount, 1);
});

test('a deleted pod is shown as terminating', () => {
  assert.equal(formatPod(pod('a', { metadata: { deletionTimestamp: 'now' } })).actualStatus, 'terminating');
});

test('app requests fail with 503 while the database is down', async (t) => {
  let down = true;
  const app = express().use(createAppRoutes({ recordRequest: async () => { if (down) throw new Error('ECONNREFUSED'); return 42; } }));
  const srv = await listen(app);
  t.after(srv.close);
  const bad = await post(`${srv.url}/request`);
  assert.equal(bad.status, 503);
  assert.equal((await bad.json()).data.database, 'down');
  down = false;
  assert.equal((await (await post(`${srv.url}/request`)).json()).data.hits, 42);
});
