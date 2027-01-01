/**
 * Builds the Express app without starting it, so tests can run it on any port.
 */

const express = require('express');
const logger = require('./middleware/logger');
const { errorHandler, notFoundHandler } = require('./middleware/error-handler');
const simulationGuard = require('./middleware/simulation-guard');
const { register, httpRequestCounter, httpRequestDuration } = require('./utils/metrics');
const readinessState = require('./utils/readiness-state');
const createAppRoutes = require('./routes/app');

// Polled every few seconds; logging each success would bury the useful lines.
const QUIET_PATHS = ['/health', '/ready', '/metrics', '/api/app/request', '/api/cluster/status', '/api/cluster/events'];

/**
 * @param {boolean} mock   true = in-memory cluster, no Kubernetes client is ever loaded
 * @param {object} state   { shuttingDown } shared with server.js
 */
function createApp({ mock, state = {} }) {
  const app = express();
  // Middleware
  // No CORS on purpose: the UI is served from the same origin (nginx or the Vite proxy).
  // Parse JSON regardless of Content-Type (proxy often strips it, causing 415)
  app.use(express.json({ type: '*/*' }));
  app.use(express.urlencoded({ extended: true }));

  // Request logging middleware
  app.use((req, res, next) => {
    const startTime = Date.now();
  
    res.on('finish', () => {
      const duration = (Date.now() - startTime) / 1000;
      const route = req.route ? req.route.path : req.path;
    
      httpRequestCounter.inc({
        method: req.method,
        route: route,
        status_code: res.statusCode
      });
    
      httpRequestDuration.observe({
        method: req.method,
        route: route,
        status_code: res.statusCode
      }, duration);
    
      if (QUIET_PATHS.includes(req.path) && res.statusCode < 400) return;
      logger.info('HTTP Request', {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        duration: `${duration.toFixed(3)}s`
      });
    });
  
    next();
  });

  // Health check endpoint (jsonFix: true = express.json({ type: '*/*' }) applied)
  app.get('/health', (req, res) => {
    res.status(200).json({
      success: true,
      status: 'healthy',
      mockMode: mock,
      jsonFix: true,
      timestamp: new Date().toISOString()
    });
  });

  // Readiness probe endpoint
  // Returns 503 when the fail-readiness simulation is active — this causes
  // Kubernetes to remove this pod from Service endpoints (no new traffic).
  // The pod stays Running (liveness probe still passes). That's the point.
  app.get('/ready', async (req, res) => {
    if (state.shuttingDown) {
      return res.status(503).json({ success: false, status: 'shutting down' });
    }
    if (mock) return res.json({ success: true, status: 'ready' });

    if (!readinessState.isHealthy()) {
      const st = readinessState.status();
      return res.status(503).json({
        success: false,
        status: 'not ready — readiness simulation active',
        secondsRemaining: st.secondsRemaining,
        timestamp: new Date().toISOString()
      });
    }

    try {
      // Check if Kubernetes client is initialized
      const { getK8sClient } = require('./k8s-client');
      getK8sClient();
    
      res.status(200).json({
        success: true,
        status: 'ready',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.error('Readiness check failed', { error: error.message });
      res.status(503).json({
        success: false,
        status: 'not ready',
        error: 'Kubernetes client not initialized',
        timestamp: new Date().toISOString()
      });
    }
  });

  // Metrics endpoint for Prometheus
  app.get('/metrics', async (req, res) => {
    try {
      res.set('Content-Type', register.contentType);
      const metrics = await register.metrics();
      res.end(metrics);
    } catch (error) {
      logger.error('Failed to generate metrics', { error: error.message });
      res.status(500).json({
        success: false,
        error: 'Failed to generate metrics'
      });
    }
  });

  // API routes
  app.use('/api/simulate', simulationGuard);
  if (mock) {
    app.use('/api', require('./mock/routes')());
  } else {
    // Required lazily so mock mode never even loads the Kubernetes client.
    app.use('/api/cluster', require('./routes/cluster'));
    app.use('/api/simulate', require('./routes/simulation'));
    app.use('/api/app', createAppRoutes({ recordRequest: require('./db').recordRequest }));
  }

  // Root endpoint
  app.get('/', (req, res) => {
    res.json({
      success: true,
      message: 'KubeLab Backend API',
      version: '1.0.0',
      endpoints: {
        health: '/health',
        readiness: '/ready',
        metrics: '/metrics',
        clusterStatus: '/api/cluster/status',
        appRequest: 'POST /api/app/request',
        simulations: {
          killPod: 'POST /api/simulate/kill-pod',
          killAllPods: 'POST /api/simulate/kill-all-pods',
          drainNode: 'POST /api/simulate/drain-node',
          cpuStress: 'POST /api/simulate/cpu-stress',
          memoryStress: 'POST /api/simulate/memory-stress',
          dbFailure: 'POST /api/simulate/db-failure',
          failReadiness: 'POST /api/simulate/fail-readiness',
          restoreReadiness: 'POST /api/simulate/restore-readiness'
        }
      }
    });
  });

  // 404 handler
  app.use(notFoundHandler);

  // Error handler (must be last)
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
