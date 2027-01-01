/**
 * Sends one real request a second through the same path a user would take
 * (nginx → Service → a backend pod → Postgres) and keeps the last minute.
 * `send` makes one more right now, for a click in the lesson's shop.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { addSample } from '../lib/traffic';

const INTERVAL_MS = 1000;

function failureReason(err) {
  if (err.data?.data?.database === 'down') return 'Database unavailable';
  if (err.status === 0) return 'No response';
  if ([502, 503, 504].includes(err.status)) return 'No backend pod available';
  return `HTTP ${err.status}`;
}

export function useTraffic() {
  const [samples, setSamples] = useState([]);
  const [unsupported, setUnsupported] = useState(false);
  const mounted = useRef(false);

  const send = useCallback(async (item) => {
    const started = performance.now();
    const at = Date.now();
    let sample;
    try {
      const { data } = await api.post('/app/request', {}, { timeout: 4000 });
      sample = { ok: true, pod: data.data.pod, hits: data.data.hits };
    } catch (err) {
      if (err.status === 404) { setUnsupported(true); return null; } // backend image predates this feature
      sample = { ok: false, pod: err.data?.data?.pod, status: err.status, reason: failureReason(err) };
    }
    sample = { ...sample, item, at, ms: Math.round(performance.now() - started) };
    if (mounted.current) setSamples((prev) => addSample(prev, sample));
    return sample;
  }, []);

  useEffect(() => {
    if (unsupported) return undefined;
    mounted.current = true;
    const probe = () => { if (!document.hidden) send(); };
    probe();
    const timer = setInterval(probe, INTERVAL_MS);
    return () => { mounted.current = false; clearInterval(timer); };
  }, [unsupported, send]);

  return { samples, unsupported, send };
}
