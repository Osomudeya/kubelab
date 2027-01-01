/** Clamp a user-supplied duration so a request can't pin a pod for hours. */
function clampSeconds(value, fallback, max = 300) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n) || 1, max);
}

module.exports = { clampSeconds };
