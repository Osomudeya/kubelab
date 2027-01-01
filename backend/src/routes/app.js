/**
 * The workload users of the lab "app" would hit. The UI calls it once a second
 * so learners see what each failure does to real requests.
 */
const express = require('express');
const os = require('os');
const logger = require('../middleware/logger');

module.exports = function createAppRoutes({ recordRequest }) {
  const router = express.Router();

  router.post('/request', async (req, res) => {
    const pod = process.env.HOSTNAME || os.hostname();
    try {
      const hits = await recordRequest();
      res.json({ success: true, data: { pod, database: hits === null ? 'not-configured' : 'ok', hits } });
    } catch (err) {
      logger.warn('App request failed: database unavailable', { error: err.message, code: err.code });
      res.status(503).json({ success: false, error: 'Database unavailable', data: { pod, database: 'down' } });
    }
  });

  return router;
};
