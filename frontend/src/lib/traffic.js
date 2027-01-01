/** Summarise probe samples: { at, ok, ms, pod, hits, reason } */
export const WINDOW = 60;

export function addSample(samples, sample) {
  return [...samples, sample].slice(-WINDOW);
}

export function summarise(samples) {
  const ok = samples.filter((s) => s.ok);
  const recent = samples.slice(-15);
  const sorted = ok.slice(-15).map((s) => s.ms).sort((a, b) => a - b);
  return {
    successRate: recent.length ? Math.round((recent.filter((s) => s.ok).length / recent.length) * 100) : null,
    slowest: sorted.length ? sorted[sorted.length - 1] : null,
    median: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null,
    pods: [...new Set(recent.filter((s) => s.pod).map((s) => s.pod))],
    hits: ok.length ? ok[ok.length - 1].hits : null,
    failing: samples.length > 0 && !samples[samples.length - 1].ok ? samples[samples.length - 1].reason : null,
    failed: samples.filter((s) => !s.ok).length,
  };
}
