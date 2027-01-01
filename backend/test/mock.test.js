const test = require('node:test');
const assert = require('node:assert/strict');
const { MockCluster } = require('../src/mock/cluster');
const { createApp } = require('../src/app');
const { listen, post } = require('./helpers');

function setup() {
  let time = 1_800_000_000_000;
  const cluster = new MockCluster({ now: () => time });
  return { cluster, wait: (s) => { time += s * 1000; }, backends: () => cluster.status().pods.filter((p) => p.labels.app === 'backend') };
}

test('killing a pod creates a replacement with a new name, and traffic keeps flowing', () => {
  const { cluster, wait, backends } = setup();
  const { podName } = cluster.killPod();
  assert.equal(cluster.appRequest().status, 200);
  wait(15);
  assert.equal(backends().length, 2);
  assert.ok(!backends().some((p) => p.name === podName));
  assert.ok(backends().every((p) => p.ready && p.restartCount === 0));
});

test('kills the pod you pick, and the app is only down while no pod is Ready', () => {
  const { cluster, wait, backends } = setup();
  const [first, second] = backends().map((p) => p.name);
  assert.equal(cluster.killPod(second).podName, second);
  assert.equal(cluster.appRequest().body.data.pod, first);
  cluster.killPod(first);
  assert.equal(cluster.appRequest().status, 502);
  wait(15);
  assert.equal(cluster.appRequest().status, 200);
  assert.throws(() => cluster.killPod(first), /not a running KubeLab backend pod/);
});

test('an OOMKill restarts the container in the same pod', () => {
  const { cluster, wait, backends } = setup();
  const target = backends()[0].name;
  cluster.memoryStress(target);
  wait(5);
  assert.equal(backends().find((p) => p.name === target).ready, false);
  wait(15);
  const after = backends().find((p) => p.name === target);
  assert.deepEqual([after.ready, after.restartCount, after.lastTerminationReason], [true, 1, 'OOMKilled']);
});

test('killing both replicas causes an outage that ends by itself', () => {
  const { cluster, wait } = setup();
  cluster.killAllPods();
  wait(1);
  assert.equal(cluster.appRequest().status, 502);
  wait(15);
  assert.equal(cluster.appRequest().status, 200);
});

test('the counter continues where it stopped after the database returns', () => {
  const { cluster, wait } = setup();
  const before = cluster.appRequest().body.data.hits;
  cluster.scaleDb(0);
  wait(5);
  assert.equal(cluster.status().database.desiredReplicas, 0);
  assert.equal(cluster.appRequest().status, 503);
  cluster.scaleDb(1);
  wait(15);
  assert.equal(cluster.appRequest().body.data.hits, before + 1);
});

test('draining empties the node except for DaemonSets, and uncordon reopens it', () => {
  const { cluster, wait } = setup();
  cluster.drainNode('worker-1');
  wait(15);
  const left = cluster.status().pods.filter((p) => p.nodeName === 'worker-1');
  assert.deepEqual(left.map((p) => p.labels.app), ['node-exporter']);
  cluster.uncordonNode('worker-1');
  assert.ok(cluster.status().nodes.every((n) => !n.unschedulable));
  assert.throws(() => cluster.drainNode('control-1'), /control-plane/);
});

test('copies spread over the nodes, but nothing moves back after a drain', () => {
  const { cluster, wait, backends } = setup();
  const nodes = () => backends().map((p) => p.nodeName).sort();
  backends().forEach((p) => cluster.killPod(p.name));
  wait(15);
  assert.deepEqual(nodes(), ['worker-1', 'worker-2']);
  cluster.drainNode('worker-1');
  wait(15);
  cluster.uncordonNode('worker-1');
  wait(60);
  assert.deepEqual(nodes(), ['worker-2', 'worker-2']);
  // Both copies and the only database are on one node now, so draining it takes the app down.
  cluster.drainNode('worker-2');
  assert.equal(cluster.appRequest().status, 502);
  wait(11);
  assert.equal(cluster.appRequest().status, 503);
  wait(5);
  assert.equal(cluster.appRequest().status, 200);
});

test('failing readiness removes one pod from traffic without restarting it', () => {
  const { cluster, wait, backends } = setup();
  const { podName } = cluster.failReadiness(120);
  wait(15);
  const failing = backends().find((p) => p.name === podName);
  assert.deepEqual([failing.status, failing.ready, failing.restartCount], ['Running', false, 0]);
  for (let i = 0; i < 20; i++) assert.notEqual(cluster.appRequest().body.data.pod, podName);
  cluster.restoreReadiness();
  wait(6);
  assert.ok(backends().every((p) => p.ready));
});

test('a failure happens in the pod the learner picked', () => {
  for (const start of ['cpuStress', 'failReadiness']) {
    for (const i of [0, 1]) {
      const { cluster, backends } = setup();
      const { name } = backends()[i];
      assert.equal(cluster[start](20, name).podName, name);
    }
  }
});

test('mock mode never loads the Kubernetes client', async (t) => {
  const srv = await listen(createApp({ mock: true }));
  t.after(srv.close);
  assert.equal((await post(`${srv.url}/api/simulate/kill-pod`)).status, 200);
  const { data } = await (await fetch(`${srv.url}/api/cluster/status`)).json();
  assert.equal(data.mock, true);
  assert.ok(!Object.keys(require.cache).some((f) => f.includes('@kubernetes')));
});
