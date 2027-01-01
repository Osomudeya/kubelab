/**
 * Failure simulation endpoints
 * Every endpoint here performs a REAL Kubernetes operation via the API.
 * Nothing is mocked or faked — the cluster state actually changes.
 * (Mock mode uses src/mock/ instead and never loads a Kubernetes client.)
 */

const express = require('express');
const os = require('os');
const router = express.Router();
const { getK8sClient } = require('../k8s-client');
const logger = require('../middleware/logger');
const { NAMESPACE } = require('../config');
const { k8sOperationCounter, k8sOperationDuration, simulationEventsCounter } = require('../utils/metrics');
const readinessState = require('../utils/readiness-state');
const { drainNode, setUnschedulable, MERGE_PATCH } = require('../utils/drain');
const { listBackendPods, postToPod } = require('../utils/pods');
const { kubeStatus, kubeMessage } = require('../utils/kube-error');
const { clampSeconds } = require('../utils/duration');

const selfName = () => process.env.HOSTNAME || os.hostname();
const isForwarded = (req) => req.get('X-KubeLab-Forwarded') === '1';

// Concurrency guard: only one in-process stress sim (cpu or memory) at a time per pod.
let activeSimulation = null;

/** Runs a simulation in the pod the learner picked (`target`): that pod gets the request, unless it is this one. */
async function inTargetPod(req, res, next) {
  const target = req.query.target || req.body?.target;
  if (!target || target === selfName() || isForwarded(req)) return next();
  try {
    const pod = (await listBackendPods(getK8sClient().k8sApi)).find((p) => p.metadata.name === target);
    if (!pod?.status?.podIP) {
      return res.status(400).json({ success: false, error: `"${target}" is not a running KubeLab backend pod.` });
    }
    const reply = await postToPod(pod.status.podIP, `/api/simulate${req.path}`, req.body);
    return res.status(reply.status).json(reply.data);
  } catch (err) {
    logger.error('Could not reach target pod', { target, error: err.message });
    return res.status(502).json({
      success: false,
      error: `Could not reach pod "${target}": ${err.message}. Check the allow-backend-to-backend NetworkPolicy.`,
    });
  }
}

/** Run a Kubernetes operation with metrics, logging and readable errors. */
function kubeRoute({ operation, resource, event, notFound }, handler) {
  return async (req, res) => {
    const startTime = Date.now();
    const observe = (status) => {
      k8sOperationDuration.observe({ operation, resource }, (Date.now() - startTime) / 1000);
      k8sOperationCounter.inc({ operation, resource, status });
    };
    try {
      const data = await handler(req, getK8sClient());
      observe('success');
      if (event) simulationEventsCounter.inc({ type: event });
      res.json({ success: true, data });
    } catch (err) {
      observe('error');
      const status = kubeStatus(err) || 500;
      const message = kubeMessage(err);
      logger.error(`${operation} ${resource} failed`, { status, error: message });
      let error = message;
      if (status === 404 && notFound) error = notFound;
      if (status === 403 && !/rbac\.yaml/.test(message)) {
        error = `Permission denied by Kubernetes: ${message}. Fix: kubectl apply -f k8s/security/rbac.yaml`;
      }
      res.status(status >= 400 && status < 600 ? status : 500)
        .json({ success: false, error, ...(err.data && { data: err.data }) });
    }
  };
}

const fail = (statusCode, message, data) => Object.assign(new Error(message), { statusCode, data });

function requireNodeName(req) {
  const nodeName = req.body?.nodeName;
  if (typeof nodeName !== 'string' || !nodeName.trim()) {
    throw fail(400, 'nodeName is required. Send JSON: { "nodeName": "<name from kubectl get nodes>" }');
  }
  return nodeName.trim();
}

// ─── Kill one backend pod ─────────────────────────────────────────────────────
// Deletes a backend pod. The ReplicaSet controller notices the missing pod and
// creates a replacement: self-healing in action.
// Only backend pods in the kubelab namespace can be targeted.
router.post('/kill-pod', kubeRoute(
  { operation: 'delete', resource: 'pod', event: 'pod_kill', notFound: 'Pod not found. It may have already been deleted.' },
  async (req, { k8sApi }) => {
    const pods = await listBackendPods(k8sApi);
    if (pods.length === 0) throw fail(404, 'No backend pods found to delete');

    const requested = req.body?.podName;
    const target = requested
      ? pods.find((p) => p.metadata.name === requested)
      : pods[Math.floor(Math.random() * pods.length)];
    if (!target) throw fail(400, `"${requested}" is not a running KubeLab backend pod.`);

    const podName = target.metadata.name;
    await k8sApi.deleteNamespacedPod(podName, NAMESPACE);
    logger.info('Pod deleted', { podName });
    return {
      message: `Pod ${podName} deleted. Kubernetes will create a replacement.`,
      podName,
      namespace: NAMESPACE,
      whatToWatch: 'kubectl get pods -n kubelab -w',
    };
  }
));

// ─── Kill every backend pod ───────────────────────────────────────────────────
// With both replicas gone there is a real gap until a replacement is Ready.
router.post('/kill-all-pods', kubeRoute(
  { operation: 'delete', resource: 'pod', event: 'kill_all_pods' },
  async (req, { k8sApi }) => {
    const pods = await listBackendPods(k8sApi);
    if (pods.length === 0) throw fail(404, 'No backend pods found.');

    const killed = [];
    const failed = [];
    await Promise.all(pods.map(async ({ metadata: { name } }) => {
      try {
        await k8sApi.deleteNamespacedPod(name, NAMESPACE);
        killed.push(name);
      } catch (err) {
        failed.push({ podName: name, error: kubeMessage(err), status: kubeStatus(err) });
      }
    }));
    if (killed.length === 0) throw fail(failed[0].status || 500, failed[0].error, { failed });

    logger.info('Backend pods killed', { killed, failed });
    return {
      message: `${killed.length} backend pod(s) deleted at once. Requests fail until a replacement is Ready.`,
      killed,
      failed,
      namespace: NAMESPACE,
      whatToWatch: ['kubectl get pods -n kubelab -w', 'kubectl get endpoints -n kubelab backend -w'],
    };
  }
));

// ─── Drain / uncordon ─────────────────────────────────────────────────────────
// Uses the Eviction API, so PodDisruptionBudgets are respected. See utils/drain.js.
router.post('/drain-node', kubeRoute(
  { operation: 'drain', resource: 'node', event: 'node_drain', notFound: 'Node not found. Check the name with: kubectl get nodes' },
  async (req, { k8sApi }) => {
    const nodeName = requireNodeName(req);
    logger.info('Draining node', { nodeName });
    const result = await drainNode({ core: k8sApi, nodeName, namespace: NAMESPACE, selfPod: selfName() });
    logger.info('Drain finished', { nodeName, ...result.summary });

    const { evicted, failed, pdbBlocked } = result.summary;
    if (failed > 0 && evicted === 0) {
      const reason = pdbBlocked > 0
        ? 'a PodDisruptionBudget blocked every eviction'
        : result.evictionResults.find((r) => r.evicted === false).error;
      throw fail(409, `${nodeName} is cordoned, but no pods were evicted: ${reason}.`, result);
    }
    return {
      ...result,
      partial: failed > 0,
      message: failed > 0
        ? `${nodeName} cordoned. ${evicted} pod(s) evicted, ${failed} could not be.`
        : `${nodeName} cordoned and drained. Replacements are being scheduled on other nodes.`,
      whatToWatch: 'kubectl get pods -n kubelab -o wide',
    };
  }
));

router.post('/uncordon-node', kubeRoute(
  { operation: 'uncordon', resource: 'node', event: 'node_uncordon', notFound: 'Node not found.' },
  async (req, { k8sApi }) => {
    const nodeName = requireNodeName(req);
    await setUnschedulable(k8sApi, nodeName, false);
    logger.info('Node uncordoned', { nodeName });
    return { message: `Node ${nodeName} is now schedulable again.`, nodeName, whatToWatch: 'kubectl get nodes' };
  }
));

// ─── CPU stress ───────────────────────────────────────────────────────────────
// Burns CPU inside THIS pod with a single-threaded loop. It wants one full core
// (1000m) and the limit is 200m, so the kernel pauses it roughly 80% of the time.
// The pod stays alive: throttling slows things down, it doesn't kill.
router.post('/cpu-stress', inTargetPod, (req, res) => {
  if (activeSimulation) {
    return res.status(409).json({
      success: false,
      error: `Simulation already running: ${activeSimulation}. Wait for it to complete.`,
    });
  }
  activeSimulation = 'cpu-stress';

  const durationSeconds = clampSeconds(req.body?.durationSeconds, 60);
  const podName = selfName();
  logger.info('CPU stress starting inside this pod', { podName, durationSeconds });
  simulationEventsCounter.inc({ type: 'cpu_stress' });

  // Respond first: the loop below would otherwise hold the response back.
  res.json({
    success: true,
    data: {
      message: `CPU stress started in pod "${podName}". Running for ${durationSeconds}s.`,
      podName,
      durationSeconds,
      whatToWatch: ['kubectl top pods -n kubelab', 'kubectl logs -n kubelab -l app=backend -f'],
    },
  });

  // Short chunks with a yield between them, so health probes and requests are
  // answered slowly rather than not at all.
  const endTime = Date.now() + durationSeconds * 1000;
  let nextLog = Date.now() + 10000;
  const burnChunk = () => {
    const now = Date.now();
    if (now >= endTime) {
      activeSimulation = null;
      logger.info('CPU stress complete', { podName });
      return;
    }
    if (now >= nextLog) {
      logger.info('CPU stress running…', { podName, secondsLeft: Math.round((endTime - now) / 1000) });
      nextLog = now + 10000;
    }
    while (Date.now() < now + 200) Math.sqrt(Math.random());
    setImmediate(burnChunk);
  };
  setImmediate(burnChunk);
});

// ─── Memory stress ────────────────────────────────────────────────────────────
// Allocates 50 MB at a time until the kernel kills the container for exceeding
// its 256Mi limit. Buffers live outside the V8 heap, so the cgroup limit applies.
// The container restarts in the SAME pod: same name, RESTARTS + 1.
router.post('/memory-stress', inTargetPod, (req, res) => {
  const thisPod = selfName();

  if (activeSimulation) {
    return res.status(409).json({
      success: false,
      error: `Simulation already running: ${activeSimulation}. Wait for it to complete.`,
    });
  }
  activeSimulation = 'memory-stress';

  const chunkMB = 50;
  const maxChunks = 8; // 400 MB, comfortably past the 256Mi limit
  logger.info('Memory stress starting inside this pod', { podName: thisPod, targetMB: chunkMB * maxChunks });
  simulationEventsCounter.inc({ type: 'memory_stress' });

  res.json({
    success: true,
    data: {
      message: `Memory stress started in pod "${thisPod}". The limit is 256Mi, so this container will be OOMKilled.`,
      podName: thisPod,
      whatToWatch: ['kubectl get pods -n kubelab -w', `kubectl describe pod -n kubelab ${thisPod}`],
    },
  });

  const held = []; // keep references so nothing is garbage-collected
  const allocateNext = () => {
    if (held.length >= maxChunks) {
      // Only reachable when no memory limit is enforced (e.g. running locally).
      logger.warn('Memory stress finished without an OOMKill: is a memory limit set?', { podName: thisPod });
      held.length = 0;
      activeSimulation = null;
      return;
    }
    // Non-zero fill forces the kernel to back the pages with real memory.
    held.push(Buffer.alloc(chunkMB * 1024 * 1024, 1));
    logger.info('Memory chunk allocated', { totalMB: held.length * chunkMB, podName: thisPod });
    setTimeout(allocateNext, 800);
  };
  setTimeout(allocateNext, 300); // let the HTTP response flush first
});

// ─── Database failure / restore ───────────────────────────────────────────────
// Scales the Postgres StatefulSet to 0 or 1. The PVC is untouched either way.
// While it is down, POST /api/app/request returns 503.
const scalePostgres = (appsV1Api, replicas) => appsV1Api.patchNamespacedStatefulSet(
  'postgres', NAMESPACE, { spec: { replicas } },
  undefined, undefined, undefined, undefined, undefined, MERGE_PATCH
);

router.post('/db-failure', kubeRoute(
  { operation: 'patch', resource: 'statefulset', event: 'db_failure', notFound: 'Postgres StatefulSet not found. Is the app deployed?' },
  async (req, { appsV1Api }) => {
    await scalePostgres(appsV1Api, 0);
    logger.info('Postgres scaled to 0');
    return {
      message: 'Postgres scaled to 0 replicas. Database is down.',
      whatToWatch: ['kubectl get pods,pvc -n kubelab', 'kubectl get statefulset -n kubelab'],
    };
  }
));

router.post('/restore-db', kubeRoute(
  { operation: 'patch', resource: 'statefulset', event: 'db_restore', notFound: 'Postgres StatefulSet not found. Is the app deployed?' },
  async (req, { appsV1Api }) => {
    await scalePostgres(appsV1Api, 1);
    logger.info('Postgres scaled back to 1');
    return { message: 'Postgres is coming back online (replicas: 1).', whatToWatch: 'kubectl get pods -n kubelab -w' };
  }
));

// ─── Readiness failure / restore ──────────────────────────────────────────────
// Makes THIS pod return 503 from /ready. Kubernetes takes it out of the Service
// but doesn't restart it, because /health (liveness) still passes.
router.post('/fail-readiness', inTargetPod, (req, res) => {
  const durationSeconds = clampSeconds(req.body?.durationSeconds, 120);
  const podName = selfName();
  readinessState.failFor(durationSeconds * 1000);
  simulationEventsCounter.inc({ type: 'readiness_fail' });
  logger.info('Readiness probe failure started', { podName, durationSeconds });
  res.json({
    success: true,
    data: {
      message: `Readiness probe on "${podName}" will fail for ${durationSeconds}s. The pod keeps running but leaves the Service.`,
      podName,
      durationSeconds,
      whatToWatch: [
        'kubectl get pods -n kubelab -l app=backend   # READY 0/1, STATUS Running',
        'kubectl get endpoints -n kubelab backend     # one IP fewer',
      ],
    },
  });
});

// A failing pod is out of the Service, so a restore request can never reach it
// that way. Whichever pod receives the request tells every backend pod directly.
router.post('/restore-readiness', async (req, res) => {
  const thisPod = selfName();
  readinessState.restore();
  if (isForwarded(req)) return res.json({ success: true, data: { podName: thisPod } });

  simulationEventsCounter.inc({ type: 'readiness_restore' });
  const restored = [thisPod];
  const unreachable = [];
  try {
    const others = (await listBackendPods(getK8sClient().k8sApi))
      .filter((p) => p.metadata.name !== thisPod && p.status?.podIP);
    await Promise.all(others.map(async (pod) => {
      try {
        const reply = await postToPod(pod.status.podIP, '/api/simulate/restore-readiness');
        if (reply.status !== 200) throw new Error(`HTTP ${reply.status}`);
        restored.push(pod.metadata.name);
      } catch (err) {
        unreachable.push({ podName: pod.metadata.name, error: err.message });
      }
    }));
  } catch (err) {
    logger.error('Could not list backend pods', { error: kubeMessage(err) });
    return res.status(502).json({ success: false, error: `Could not list backend pods: ${kubeMessage(err)}` });
  }

  if (unreachable.length > 0) {
    logger.error('Readiness restore incomplete', { unreachable });
    return res.status(502).json({
      success: false,
      error: `Could not reach ${unreachable.map((u) => u.podName).join(', ')}. It will recover on its own within 2 minutes.`,
      data: { restored, unreachable },
    });
  }
  res.json({
    success: true,
    data: {
      message: 'Readiness restored. The pod rejoins the Service after its next successful probe (about 5 seconds).',
      podName: req.body?.podName || thisPod,
      restored,
      whatToWatch: 'kubectl get endpoints -n kubelab backend',
    },
  });
});

module.exports = router;
