/**
 * KubeLab Backend Server
 * Starts the app, and shuts it down the way the lessons recommend.
 */

require('dotenv').config();
const logger = require('./middleware/logger');
const { isMockMode } = require('./config');
const { createApp } = require('./app');

const PORT = process.env.PORT || 3000;
const ENDPOINT_REMOVAL_MS = 3000; // time for the Service to stop sending us traffic
const FORCE_EXIT_MS = 15000;

const mock = isMockMode();
const state = { shuttingDown: false };

function startServer() {
  try {
    if (mock) {
      logger.info('Mock mode: using an in-memory cluster. No Kubernetes API will be contacted.');
    } else {
      require('./k8s-client').initializeK8sClient();
    }
    return createApp({ mock, state }).listen(PORT, '0.0.0.0', () => {
      logger.info('KubeLab Backend Server started', {
        port: PORT,
        mode: mock ? 'mock' : 'cluster',
        environment: process.env.NODE_ENV || 'development'
      });
    });
  } catch (error) {
    logger.error('Failed to start server', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

const server = startServer();

// Graceful shutdown: keep serving briefly while endpoints update, then let
// in-flight requests finish. Exiting at once would drop them, which is the
// exact mistake the Kill Pod lesson warns about.
function shutdown(signal) {
  if (state.shuttingDown) return;
  state.shuttingDown = true;
  logger.info(`${signal} received, shutting down gracefully`);
  setTimeout(() => process.exit(0), FORCE_EXIT_MS).unref();
  setTimeout(() => {
    server.close(async () => {
      if (!mock) await require('./db').close();
      process.exit(0);
    });
    server.closeIdleConnections();
  }, process.env.NODE_ENV === 'production' ? ENDPOINT_REMOVAL_MS : 0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { error: reason?.message || String(reason) });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
  process.exit(1);
});
