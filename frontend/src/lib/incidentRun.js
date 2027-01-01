/**
 * Lessons 3, 4, 5 and 7: one thing goes wrong, and it comes back. Follows it from what the cluster and the
 * orders report. (Lesson 1 and 6 replace pods, see lessonRun.js. Lesson 2 empties computers, see drainRun.js.)
 *
 * startedAt  the learner pressed the button        outAt   the cluster says the pod is out
 * undoneAt   they pressed the button to undo it    backAt  the cluster says it is ready again
 * endsAt     for a failure that ends by itself       taken   who served the orders while the pod was out
 */
import { backendPods, isReady } from './cluster';
import { itemFor, podLabel } from './lessonRun';

export const HOLD_MS = 2000; // keep "stopped" on screen long enough to see it
const NOW = { startedAt: null, endsAt: null, outAt: null, undoneAt: null, backAt: null };
export const newIncident = () => ({
  ...NOW, seats: [], pod: null, restartsBefore: 0, restarts: 0,
  served: 0, lost: 0, sales: 0, taken: {}, slowest: {}, countedTo: 0, lastHits: null, hitsBefore: null, hitsAfter: null,
});

const alive = (p) => p.actualStatus !== 'terminating';
export const postgres = (data) => (data?.pods || []).find((p) => p.name?.startsWith('postgres'));
const find = (data, name) => (data?.pods || []).find((p) => p.name === name);
export const canServe = (pod) => !!pod && alive(pod) && isReady(pod);

/** Pod A and Pod B, in the same order in every lesson. */
export const incidentNames = (run) => Object.fromEntries(run.seats.map((name, i) => [name, podLabel(i)]));
export const otherPod = (run) => run.seats.find((name) => name !== run.pod);

export const begin = (run, pod, startedAt, seconds) => ({ ...run, ...NOW, pod, startedAt, endsAt: seconds ? startedAt + seconds * 1000 : null });

/** Returns the same object when nothing changed, so React doesn't re-render for nothing. */
export function trackIncident(run, data, now) {
  if (!data?.pods) return run;
  if (!run.startedAt) {
    const up = backendPods(data).filter(alive).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 2);
    const seats = up.map((p) => p.name);
    return seats.join() === run.seats.join() ? run : { ...run, seats };
  }
  if (run.endsAt || run.backAt) return run;
  const pod = find(data, run.pod);
  const restarts = Math.max(run.restarts, pod ? (pod.restartCount ?? 0) - run.restartsBefore : 0);
  let next = restarts === run.restarts ? run : { ...run, restarts };
  if (!next.outAt) {
    return !canServe(pod) || restarts > 0 ? { ...next, outAt: now } : next;
  }
  if (canServe(pod)) next = { ...next, backAt: now };
  return next;
}

/** Counts each order once. A slow order can finish after a later one, so go by when it finished. */
export function countOrders(run, samples) {
  return samples.reduce((r, s) => {
    const finished = s.at + s.ms;
    if (finished <= r.countedTo) return r;
    const next = { ...r, countedTo: finished };
    if (s.ok && s.hits) {
      next.lastHits = s.hits;
      if (!r.startedAt || !r.lost) next.hitsBefore = s.hits;
      else if (r.undoneAt && !r.hitsAfter) next.hitsAfter = s.hits;
    }
    const over = r.endsAt ?? r.backAt;
    if (!r.startedAt || s.at < r.startedAt || (over && s.at > over)) return next;
    if (!s.ok) return { ...next, lost: r.lost + 1, sales: r.sales + (s.item ?? itemFor(s.at)).price };
    // Sent after the pod went out, and before it could be back.
    const whileOut = r.outAt && s.at >= r.outAt && !(r.undoneAt && s.at > r.undoneAt);
    return {
      ...next, served: r.served + 1,
      taken: whileOut ? { ...r.taken, [s.pod]: (r.taken[s.pod] ?? 0) + 1 } : r.taken,
      slowest: { ...r.slowest, [s.pod]: Math.max(r.slowest[s.pod] ?? 0, s.ms) },
    };
  }, run);
}

export const secs = (ms) => Math.max(0, Math.round(ms / 1000));
/** 12 ms is "0.01 s" and 1340 ms is "1.3 s". */
export const orderTime = (ms) => `${(ms / 1000).toFixed(ms < 95 ? 2 : 1)} s`;
export const orders = (n) => `${n} order${n === 1 ? '' : 's'}`;

export function phaseOf(kind, run, data, now) {
  if (kind === 'db-failure') {
    const db = postgres(data);
    const state = canServe(db) ? 'ready' : !db ? 'off' : alive(db) ? 'starting' : 'stopping';
    if (!run.startedAt) return { ready: 'idle', off: 'wasOff', stopping: 'wasOff', starting: 'waking' }[state];
    if (run.backAt) return 'back';
    if (run.undoneAt) return 'starting';
    return state === 'off' ? 'off' : 'stopping';
  }
  if (!run.startedAt) return run.seats.length === 2 && run.seats.every((name) => canServe(find(data, name))) ? 'idle' : 'waiting';
  if (kind === 'cpu-stress') return now < run.endsAt ? 'busy' : 'back';
  if (run.backAt && now - run.outAt >= HOLD_MS) return 'back';
  if (kind === 'memory-stress') return !run.outAt ? 'filling' : now - run.outAt < HOLD_MS ? 'stopped' : 'starting';
  if (run.undoneAt) return 'again';
  return run.outAt ? 'cut' : 'asking';
}
