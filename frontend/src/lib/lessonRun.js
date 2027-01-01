/**
 * Follows the pods a learner kills, using only what the cluster reports, so the
 * lesson shows their own result instead of a canned story.
 *
 * Two fixed seats, and a list of kills. A replacement takes the seat of the pod it replaces.
 */
import { backendPods, isReady, splitPodName } from './cluster';

export const shortId = (name) => splitPodName(name).id || name;
/** Pod A, Pod B... Every lesson names the shop's pods like this, and a new pod always gets a new letter. */
export const podLabel = (n) => `Pod ${n < 26 ? String.fromCharCode(65 + n) : n + 1}`;

const alive = (p) => p.actualStatus !== 'terminating';
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export const newRun = () => ({ seats: [], kills: [], served: 0, lost: 0, lastAt: 0, sales: 0 });

export function recordKill(run, name, now) {
  const seat = run.seats.indexOf(name);
  if (seat < 0 || run.kills.some((k) => k.killed === name)) return run;
  const kill = { killed: name, seat, startedAt: now, replacement: null, createdAt: null, runningAt: null, readyAt: null, salesBefore: run.sales };
  return { ...run, kills: [...run.kills, kill] };
}

/** Names for lesson 1: first the two pods it started with, then each replacement in the order of the kills. */
export function namesOf(run) {
  const first = run.seats.map((name, seat) => run.kills.find((k) => k.seat === seat)?.killed ?? name);
  const all = [...first, ...run.kills.map((k) => k.replacement).filter(Boolean)];
  return Object.fromEntries(all.map((name, i) => [name, podLabel(i)]));
}

/**
 * When something really happened, by Kubernetes' own clock. With no backend pod ready, the page can't see the cluster,
 * so by the time it looks again this may be seconds ago. A time that can't be right (two clocks that differ) is not used.
 */
const happened = (stamp, kill, now) => {
  const at = Date.parse(stamp);
  return at >= kill.startedAt - 1000 && at <= now ? Math.max(at, kill.startedAt) : now;
};

/** Returns the same object when nothing changed, so React doesn't re-render for nothing. */
export function trackRun(run, data, now, live) {
  if (!data?.pods) return run;
  const up = backendPods(data).filter(alive);
  const names = up.map((p) => p.name).sort();
  if (!live && !run.kills.length) {
    const seats = names.slice(0, 2);
    return sameList(seats, run.seats) ? run : { ...run, seats };
  }

  // A pod that vanished without a click was deleted from the learner's own terminal. That counts too.
  const next = run.seats.reduce((r, name) => (names.includes(name) ? r : recordKill(r, name, now)), run);

  const seats = [...next.seats];
  const known = new Set([...seats, ...next.kills.flatMap((k) => [k.killed, k.replacement])]);
  const fresh = up.filter((p) => !known.has(p.name));
  const kills = next.kills.map((kill) => {
    let k = kill;
    if (!k.replacement && fresh.length) {
      const pod = fresh.shift();
      k = { ...k, replacement: pod.name, createdAt: happened(pod.createdAt, k, now) };
      seats[k.seat] = k.replacement;
    }
    const mine = k.replacement && up.find((p) => p.name === k.replacement);
    if (mine && !k.runningAt && mine.status === 'Running') k = { ...k, runningAt: happened(mine.startedAt, k, now) };
    if (mine && !k.readyAt && isReady(mine)) k = { ...k, readyAt: now };
    return k;
  });
  while (seats.length < 2 && fresh.length) seats.push(fresh.shift().name);
  return sameList(seats, run.seats) && sameList(kills, run.kills) ? run : { ...next, seats, kills };
}

/** What the shop sells. Every request is one order; without a click, the item just follows the clock. */
export const ITEMS = [{ name: 'Latte', price: 5 }, { name: 'Croissant', price: 4 }, { name: 'Iced tea', price: 3 }];
export const itemFor = (at) => ITEMS[Math.floor(at / 1000) % ITEMS.length];

/** Counts every order since the first kill. `sales` is the money lost on orders that failed. */
export function countRequest(run, sample) {
  if (!run.kills.length || sample.at <= run.lastAt || sample.at < run.kills[0].startedAt) return run;
  if (sample.ok) return { ...run, lastAt: sample.at, served: run.served + 1 };
  return { ...run, lastAt: sample.at, lost: run.lost + 1, sales: run.sales + (sample.item ?? itemFor(sample.at)).price };
}

/**
 * Kubernetes creates the replacement so quickly that nobody would see the gap.
 * Hold the death on screen briefly. Recorded times are not affected.
 */
export const HOLD_MS = 2000;

/** What to draw in each seat: a pod that is ready, starting or dead. */
export function seatViews(run, data, now) {
  const byName = Object.fromEntries(backendPods(data).map((p) => [p.name, p]));
  return run.seats.map((name, seat) => {
    const kill = run.kills.filter((k) => k.seat === seat).pop();
    if (kill && (!kill.replacement || now - kill.startedAt < HOLD_MS)) return { name: kill.killed, state: 'dead', kill };
    const pod = byName[name];
    const state = !pod || !alive(pod) ? 'dead' : isReady(pod) ? 'ready' : 'starting';
    return { name, state, kill, running: state === 'starting' && pod.status === 'Running' };
  });
}

const secs = (ms) => Math.max(0, Math.round(ms / 1000));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The headline: what is happening at this moment, in words. */
export function headline(seats, run, now, lastSample) {
  const ready = seats.filter((s) => s.state === 'ready').length;
  const last = run.kills[run.kills.length - 1];
  if (lastSample?.reason === 'Database unavailable') return { tone: 'bad', title: 'Requests are failing.', sub: 'The pods are fine, but the database is unavailable.' };
  if (!last) {
    return ready === 2
      ? { tone: 'calm', title: 'This is your shop.', sub: 'Two pods keep it open. Buy something, then kill a pod.' }
      : { tone: 'calm', title: 'Waiting for two pods.', sub: `${ready} of 2 are Ready.` };
  }
  if (ready === 0) return { tone: 'bad', title: 'Your shop is down.', sub: `Nobody can buy anything. ${secs(now - last.startedAt)}s and counting.` };
  if (seats.some((s) => s.state === 'dead')) return { tone: 'bad', title: `You killed ${namesOf(run)[last.killed]}.`, sub: 'Nobody is going to fix it. Keep watching.' };
  if (seats.some((s) => s.state === 'starting')) {
    return run.kills.some((k) => k !== last && k.readyAt > last.startedAt) || last.readyAt
      ? { tone: 'good', title: 'Your shop is open again.', sub: 'One new pod is ready. The second pod is still starting.' }
      : { tone: 'busy', title: 'Kubernetes noticed.', sub: `It's bringing a new pod to life. ${secs(now - last.startedAt)}s` };
  }
  const sales = run.sales - last.salesBefore;
  const cost = sales ? `It cost you $${sales} in sales.` : 'Your shop stayed open.';
  const took = last.readyAt ? `${plural(secs(last.readyAt - last.startedAt), 'second')}, and you didn't touch a thing.` : 'You didn\'t touch a thing.';
  return {
    tone: 'good',
    title: run.kills.length === 1 ? 'It\'s back.' : run.kills.length === 2 ? 'Back again.' : 'It won\'t stay dead.',
    sub: `${took} ${cost}`,
  };
}

export const eventKey = (e) => `${e.reason}|${e.object}|${e.timestamp}|${e.count}`;

// Kubernetes timestamps have whole seconds, so events in the same second need a natural order.
const ORDER = ['Killing', 'SuccessfulCreate', 'Scheduled', 'Pulled', 'Created', 'Started', 'Unhealthy'];

const aboutBackend = (object) => object.startsWith('backend');

/** Events that appeared after the learner started, oldest first. `about` picks whose events belong to the lesson. */
export const runEvents = (events, before, about = aboutBackend) => events
  .filter((e) => e.object && about(e.object) && !before.has(eventKey(e)))
  .sort((a, b) => new Date(a.timestamp).setMilliseconds(0) - new Date(b.timestamp).setMilliseconds(0)
    || ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason));
