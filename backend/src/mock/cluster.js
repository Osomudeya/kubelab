/**
 * An in-memory cluster for the Docker preview. It behaves like the real lab
 * (pods get replaced, nodes drain, Postgres keeps its data) on realistic
 * timings, without contacting any Kubernetes API.
 *
 * Time only moves when someone calls a method, so tests can pass their own clock.
 */
const SUFFIX = 'bcdfghjklmnpqrstvwxz2456789';
const RS_HASH = { backend: '6d4f8b9c7', frontend: '7c9d5f6b8', prometheus: '55f7c8d9b', grafana: '66c4d5b7f', 'kube-state-metrics': '5b8f7c6d4' };

const MS = { schedule: 300, pull: 900, start: 1500, ready: 10000, terminate: 3000, probeFail: 12000, oom: 4500 };

class MockCluster {
  constructor({ now = Date.now, random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.queue = [];
    this.events = [];
    this.pods = [];
    this.hits = 1000;
    this.dbReplicas = 1;
    this.busy = null; // name of the running stress simulation
    this.nodes = [
      { name: 'control-1', role: 'control-plane', unschedulable: false },
      { name: 'worker-1', role: 'worker', unschedulable: false },
      { name: 'worker-2', role: 'worker', unschedulable: false },
    ];
    const [cp, w1, w2] = this.nodes.map((n) => n.name);
    const t = now() - 3600e3;
    const seed = (app, node, name) => this.pods.push(this.newPod(app, node, t, { phase: 'Running', ready: true, name }));
    seed('backend', w1); seed('backend', w2);
    seed('frontend', w1); seed('frontend', w2);
    seed('postgres', w2, 'postgres-0');
    seed('prometheus', w2); seed('grafana', w1); seed('kube-state-metrics', w2);
    [cp, w1, w2].forEach((n) => seed('node-exporter', n, `node-exporter-${this.suffix()}`));
  }

  suffix() {
    return Array.from({ length: 5 }, () => SUFFIX[Math.floor(this.random() * SUFFIX.length)]).join('');
  }

  newPod(app, nodeName, createdAt, extra = {}) {
    const { name, ...rest } = extra;
    return {
      name: name || `${app}-${RS_HASH[app]}-${this.suffix()}`,
      app, nodeName, createdAt,
      phase: 'Pending', ready: false, terminating: false, waiting: null,
      restartCount: 0, lastTerminationReason: null, cpuUntil: 0, probeFailUntil: 0,
      ...rest,
    };
  }

  // ── time ──────────────────────────────────────────────────────────────────
  at(time, fn) {
    this.queue.push({ time, fn });
    this.queue.sort((a, b) => a.time - b.time);
  }

  advance() {
    while (this.queue.length && this.queue[0].time <= this.now()) {
      const { time, fn } = this.queue.shift();
      fn(time);
    }
  }

  event(time, reason, object, message, { type = 'Normal', kind = 'Pod' } = {}) {
    this.events.unshift({ type, reason, message, object, kind, timestamp: new Date(time).toISOString(), count: 1 });
    this.events.length = Math.min(this.events.length, 60);
  }

  // ── controllers ───────────────────────────────────────────────────────────
  live(app) { return this.pods.filter((p) => p.app === app && !p.terminating); }

  /** Like the real scheduler by default: prefer a node without a copy of this app, then the emptiest one. */
  pickNode(app) {
    const open = this.nodes.filter((n) => !n.unschedulable);
    const on = (list, n) => list.filter((p) => p.nodeName === n.name).length;
    const score = (n) => (n.role === 'control-plane' ? 1e6 : 0) + on(this.live(app), n) * 1000 + on(this.pods, n);
    return [...open].sort((a, b) => score(a) - score(b))[0]?.name;
  }

  startPod(app, time, name) {
    const pod = this.newPod(app, undefined, time, { name });
    this.pods.push(pod);
    const owner = app === 'postgres' ? 'postgres' : `${app}-${RS_HASH[app]}`;
    this.event(time, 'SuccessfulCreate', owner, `Created pod: ${pod.name}`, { kind: app === 'postgres' ? 'StatefulSet' : 'ReplicaSet' });
    this.at(time + MS.schedule, (t) => {
      pod.nodeName = this.pickNode(app);
      pod.waiting = 'ContainerCreating';
      this.event(t, 'Scheduled', pod.name, `Successfully assigned kubelab/${pod.name} to ${pod.nodeName}`);
    });
    this.containerStart(pod, time);
  }

  containerStart(pod, time) {
    this.at(time + MS.pull, (t) => this.event(t, 'Pulled', pod.name, 'Container image already present on machine'));
    this.at(time + MS.start, (t) => {
      if (pod.terminating) return;
      pod.phase = 'Running';
      pod.waiting = null;
      this.event(t, 'Started', pod.name, `Started container ${pod.app}`);
    });
    this.at(time + MS.ready, () => { if (!pod.terminating) pod.ready = true; });
  }

  removePod(pod) {
    const t = this.now();
    pod.terminating = true;
    pod.ready = false;
    this.event(t, 'Killing', pod.name, `Stopping container ${pod.app}`);
    this.at(t + MS.terminate, (gone) => {
      this.pods = this.pods.filter((p) => p !== pod);
      // A StatefulSet waits for the old pod to go, then reuses the same name.
      if (pod.app === 'postgres' && this.dbReplicas === 1 && this.live('postgres').length === 0) {
        this.startPod('postgres', gone, 'postgres-0');
      }
    });
    // A ReplicaSet replaces it straight away, under a new name.
    if (pod.app !== 'postgres') this.startPod(pod.app, t);
  }

  // ── simulations ───────────────────────────────────────────────────────────
  fail(statusCode, message) { return Object.assign(new Error(message), { statusCode }); }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }

  readyBackends() { return this.live('backend').filter((p) => p.ready); }

  /** The Service can only hand a request to a Ready pod. */
  backendForRequest() {
    const pod = this.pick(this.readyBackends());
    if (!pod) throw this.fail(503, 'No backend pod is Ready to take the request. Wait for a replacement.');
    return pod;
  }

  /** The pod the learner picked, or else whichever one the Service picks. */
  backend(target) {
    return this.live('backend').find((p) => p.name === target) || this.backendForRequest();
  }

  killPod(name) {
    this.advance();
    const any = this.backendForRequest();
    const pod = name ? this.live('backend').find((p) => p.name === name) : any;
    if (!pod) throw this.fail(400, `"${name}" is not a running KubeLab backend pod.`);
    this.removePod(pod);
    return { podName: pod.name };
  }

  killAllPods() {
    this.advance();
    this.backendForRequest();
    const pods = this.live('backend');
    pods.forEach((p) => this.removePod(p));
    return { killed: pods.map((p) => p.name), failed: [] };
  }

  drainNode(nodeName) {
    this.advance();
    const node = this.nodes.find((n) => n.name === nodeName);
    if (!nodeName) throw this.fail(400, 'nodeName is required.');
    if (!node) throw this.fail(404, 'Node not found. Check the name with: kubectl get nodes');
    if (node.role === 'control-plane') throw this.fail(400, 'Cannot drain the control-plane node.');
    node.unschedulable = true;
    const onNode = this.pods.filter((p) => p.nodeName === nodeName && !p.terminating);
    const evictable = onNode.filter((p) => p.app !== 'node-exporter');
    evictable.forEach((p) => this.removePod(p));
    return {
      nodeName, cordoned: true, partial: false,
      summary: { total: onNode.length, evicted: evictable.length, skipped: onNode.length - evictable.length, failed: 0, pdbBlocked: 0 },
    };
  }

  uncordonNode(nodeName) {
    this.advance();
    const node = this.nodes.find((n) => n.name === nodeName);
    if (!node) throw this.fail(404, 'Node not found.');
    node.unschedulable = false;
    return { nodeName };
  }

  startStress(name, durationMs) {
    if (this.busy) throw this.fail(409, `Simulation already running: ${this.busy}. Wait for it to complete.`);
    this.busy = name;
    this.at(this.now() + durationMs, () => { this.busy = null; });
  }

  cpuStress(seconds, target) {
    this.advance();
    const pod = this.backend(target);
    this.startStress('cpu-stress', seconds * 1000);
    pod.cpuUntil = this.now() + seconds * 1000;
    return { podName: pod.name, durationSeconds: seconds };
  }

  memoryStress(target) {
    this.advance();
    const pod = this.backend(target);
    this.startStress('memory-stress', MS.oom);
    this.at(this.now() + MS.oom, (t) => {
      if (pod.terminating) return;
      // Same pod, same name: the kubelet restarts the container in place.
      pod.ready = false;
      pod.restartCount += 1;
      pod.lastTerminationReason = 'OOMKilled';
      this.containerStart(pod, t);
    });
    return { podName: pod.name };
  }

  failReadiness(seconds, target) {
    this.advance();
    const pod = this.backend(target);
    const until = this.now() + seconds * 1000;
    pod.probeFailUntil = until;
    this.at(this.now() + MS.probeFail, (t) => { // three failed probes in a row
      if (pod.probeFailUntil <= t || pod.terminating) return;
      pod.ready = false;
      this.event(t, 'Unhealthy', pod.name, 'Readiness probe failed: HTTP probe failed with statuscode: 503', { type: 'Warning' });
    });
    this.at(until, (t) => { if (pod.probeFailUntil === until) this.endProbeFailure(pod, t); });
    return { podName: pod.name, durationSeconds: seconds };
  }

  endProbeFailure(pod, time) {
    pod.probeFailUntil = 0;
    this.at(time + 5000, () => { if (!pod.terminating && !pod.probeFailUntil) pod.ready = true; });
  }

  restoreReadiness() {
    this.advance();
    const failing = this.live('backend').filter((p) => p.probeFailUntil);
    failing.forEach((p) => this.endProbeFailure(p, this.now()));
    return { podName: failing[0]?.name || this.live('backend')[0]?.name, restored: failing.map((p) => p.name) };
  }

  scaleDb(replicas) {
    this.advance();
    const was = this.dbReplicas;
    this.dbReplicas = replicas;
    if (replicas === 0) this.live('postgres').forEach((p) => this.removePod(p));
    else if (was === 0 && !this.pods.some((p) => p.app === 'postgres')) this.startPod('postgres', this.now(), 'postgres-0');
    return {};
  }

  // ── what the UI reads ─────────────────────────────────────────────────────
  appRequest() {
    this.advance();
    const pod = this.pick(this.readyBackends());
    if (!pod) return { status: 502, latencyMs: 5, body: { success: false, error: 'No ready backend pods' } };
    const throttled = pod.cpuUntil > this.now();
    const latencyMs = Math.round(throttled ? 700 + this.random() * 900 : 8 + this.random() * 14);
    if (!this.live('postgres').some((p) => p.ready)) {
      return { status: 503, latencyMs, body: { success: false, error: 'Database unavailable', data: { pod: pod.name, database: 'down' } } };
    }
    this.hits += 1; // kept outside the postgres pod, as the PVC would
    return { status: 200, latencyMs, body: { success: true, data: { pod: pod.name, database: 'ok', hits: this.hits } } };
  }

  status() {
    this.advance();
    const pods = this.pods.map((p) => ({
      name: p.name,
      namespace: 'kubelab',
      status: p.phase,
      actualStatus: (p.terminating ? 'Terminating' : p.waiting || p.phase).toLowerCase(),
      ready: p.ready,
      lastTerminationReason: p.lastTerminationReason,
      restartCount: p.restartCount,
      nodeName: p.nodeName,
      createdAt: new Date(p.createdAt).toISOString(),
      labels: { app: p.app },
      containers: [{ name: p.app, image: `preview/${p.app}`, ready: p.ready }],
    }));
    const tally = (list, key) => list.reduce((acc, x) => ({ ...acc, [x[key]]: (acc[x[key]] || 0) + 1 }), {});
    return {
      namespace: 'kubelab',
      mock: true,
      pods,
      nodes: this.nodes.map((n) => ({
        ...n, status: 'True', createdAt: null, addresses: [],
        capacity: { cpu: '2', memory: '4Gi' }, allocatable: { cpu: '2', memory: '4Gi' },
      })),
      database: {
        desiredReplicas: this.dbReplicas,
        readyReplicas: this.live('postgres').filter((p) => p.ready).length,
      },
      summary: {
        totalPods: pods.length, totalNodes: this.nodes.length,
        podsByStatus: tally(pods, 'status'), nodesByRole: tally(this.nodes, 'role'),
      },
      timestamp: new Date(this.now()).toISOString(),
    };
  }
}

module.exports = { MockCluster, MS };
