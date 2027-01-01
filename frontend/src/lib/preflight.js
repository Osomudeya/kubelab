/** Is the cluster healthy enough for this simulation to teach what it should? */
import { readyBackends, isDatabaseDown } from './cluster';

const needTwoBackends = (why) => (data) => {
  const ready = readyBackends(data).length;
  return ready < 2
    ? { ok: false, msg: `Only ${ready} of 2 backend pods Ready. Wait for both, ${why}.` }
    : { ok: true, msg: `${ready} backend pods Ready` };
};

const CHECKS = {
  'kill-pod': needTwoBackends('so one can keep serving while the other is replaced'),
  'cpu-stress': (data) => {
    const ready = readyBackends(data).length;
    return ready > 0
      ? { ok: true, msg: `${ready} backend pod${ready > 1 ? 's' : ''} Ready. The stress will run in one of them` }
      : { ok: false, msg: 'No backend pods Ready. Check cluster health first.' };
  },
  'memory-stress': needTwoBackends('so the other replica can carry the traffic'),
  'kill-all-pods': needTwoBackends('so you can see both go down together'),
  'fail-readiness': needTwoBackends('so the other replica can carry the traffic'),
  'db-failure': (data) => {
    if (isDatabaseDown(data)) return { ok: false, msg: 'Postgres is scaled to 0. Use Restore Database below.' };
    return data.pods.some((p) => p.name?.startsWith('postgres') && p.status === 'Running')
      ? { ok: true, msg: 'postgres-0 is Running' }
      : { ok: false, msg: 'postgres-0 isn\'t Running yet. Wait for it to start.' };
  },
};

export function preflight(simId, data) {
  if (!data?.pods) return { ok: false, msg: 'Waiting for cluster status…' };
  return CHECKS[simId]?.(data) ?? { ok: true, msg: 'Ready' };
}
