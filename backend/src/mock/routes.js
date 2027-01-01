/** Same paths and response shapes as the real routes, backed by MockCluster. */
const express = require('express');
const { MockCluster } = require('./cluster');
const { clampSeconds } = require('../utils/duration');

module.exports = function createMockRoutes(cluster = new MockCluster()) {
  const router = express.Router();
  const ok = (fn) => (req, res) => {
    try {
      res.json({ success: true, data: fn(req.body || {}, req) });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  };

  router.get('/cluster/status', ok(() => cluster.status()));
  router.get('/cluster/events', ok(() => { cluster.advance(); return { events: cluster.events, namespace: 'kubelab' }; }));

  router.post('/simulate/kill-pod', ok((b) => cluster.killPod(b.podName)));
  router.post('/simulate/kill-all-pods', ok(() => cluster.killAllPods()));
  router.post('/simulate/drain-node', ok((b) => cluster.drainNode(b.nodeName)));
  router.post('/simulate/uncordon-node', ok((b) => cluster.uncordonNode(b.nodeName)));
  router.post('/simulate/cpu-stress', ok((b) => cluster.cpuStress(clampSeconds(b.durationSeconds, 60), b.target)));
  router.post('/simulate/memory-stress', ok((b, req) => cluster.memoryStress(req.query.target || b.target)));
  router.post('/simulate/db-failure', ok(() => cluster.scaleDb(0)));
  router.post('/simulate/restore-db', ok(() => cluster.scaleDb(1)));
  router.post('/simulate/fail-readiness', ok((b) => cluster.failReadiness(clampSeconds(b.durationSeconds, 120), b.target)));
  router.post('/simulate/restore-readiness', ok(() => cluster.restoreReadiness()));

  router.post('/app/request', (req, res) => {
    const { status, latencyMs, body } = cluster.appRequest();
    setTimeout(() => res.status(status).json(body), latencyMs);
  });

  return router;
};
