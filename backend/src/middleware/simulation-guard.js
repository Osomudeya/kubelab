/**
 * Simulations delete pods, so another website open in the same browser must not
 * be able to trigger them through a port-forward on localhost. Browsers won't
 * send a custom header cross-origin without a CORS preflight, and we never
 * answer one, so requiring the header blocks those requests.
 */
module.exports = function simulationGuard(req, res, next) {
  if (req.method === 'POST' && !req.get('X-KubeLab-Request')) {
    return res.status(403).json({
      success: false,
      error: 'Missing header X-KubeLab-Request: 1 (required for simulation endpoints).',
    });
  }
  next();
};
