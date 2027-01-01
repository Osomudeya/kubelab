/**
 * Follows a machine being emptied, using only what the cluster reports.
 * A round is one drain: it starts when the machine closes and settles when the shop has all its pods again.
 */
import { isReady, splitPodName } from './cluster';
import { itemFor, podLabel } from './lessonRun';

export const SHOP_APPS = ['backend', 'postgres']; // what the shop needs to stay open
const RANK = ['backend', 'postgres', 'frontend'];
const STUCK_MS = 8000;
// Kubernetes stops the old pod and starts the new one almost together. Shown like that, it looks as if the
// pod moved. So show one moment at a time. Recorded times are not affected.
// The computer empties in front of the learner: its pods stop one after another, then it stands empty for a moment.
export const STOP_MS = 2000;
export const EMPTY_MS = 2500;
export const REOPEN_MS = 2500;

export const appOf = (name = '') => (name.startsWith('postgres') ? 'postgres' : splitPodName(name).app);
export const isDaemon = (app) => app === 'node-exporter';
const keyOf = (pod) => `${pod.name}|${pod.createdAt}`; // postgres-0 keeps its name when it is replaced
const leaving = (pod) => pod.actualStatus === 'terminating';
const readyCount = (data, app) => data.pods.filter((p) => appOf(p.name) === app && !leaving(p) && isReady(p)).length;
const secs = (ms) => Math.max(0, Math.round(ms / 1000));

/** The machines to draw: every worker, and the control plane only if it runs some of our pods. */
export function machinesOf(data) {
  const rank = (app) => { const i = RANK.indexOf(app); return isDaemon(app) ? 9 : i < 0 ? 8 : i; };
  return (data?.nodes || []).map((node) => {
    const pods = (data.pods || [])
      .filter((p) => p.nodeName === node.name && p.status !== 'Succeeded')
      .map((p) => {
        const app = appOf(p.name);
        return { key: keyOf(p), name: p.name, app, createdAt: p.createdAt, daemon: isDaemon(app), state: leaving(p) ? 'leaving' : isReady(p) ? 'ready' : 'starting' };
      })
      .sort((a, b) => rank(a.app) - rank(b.app) || a.app.localeCompare(b.app) || String(a.createdAt).localeCompare(String(b.createdAt)));
    return { name: node.name, worker: node.role === 'worker', closed: !!node.unschedulable, pods };
  }).filter((m) => m.worker || m.pods.some((p) => !p.daemon));
}

const has = (machine, app) => machine.pods.filter((p) => p.app === app && p.state !== 'leaving').length;

export const newDrainRun = () => ({ want: {}, names: {}, open: [], rounds: [], lastAt: 0, spreadTried: false });
export const lastRound = (run) => run.rounds[run.rounds.length - 1];
const withLast = (run, round) => ({ ...run, rounds: [...run.rounds.slice(0, -1), round] });

export function startRound(run, node, data, now) {
  const current = lastRound(run);
  if (current && !current.settledAt) return run;
  const machine = machinesOf(data).find((m) => m.name === node);
  if (!machine) return run;
  const round = {
    node, startedAt: now, settledAt: null, reopenedAt: null, served: 0, lost: 0, sales: 0,
    before: machine.pods.filter((p) => !p.daemon).map(({ key, name, app }) => ({ key, name, app })),
    known: data.pods.map(keyOf),
    shared: has(machine, 'backend') > 1,
    database: has(machine, 'postgres') > 0,
    swaps: [],
  };
  return { ...run, rounds: [...run.rounds, round] };
}

export const dropRound = (run) => ({ ...run, rounds: run.rounds.slice(0, -1) });

/** Which new pod took over from which old one. */
function swapsOf(round, data) {
  const fresh = data.pods.filter((p) => !leaving(p) && p.nodeName && !round.known.includes(keyOf(p)));
  return round.before.map((old) => {
    const i = fresh.findIndex((p) => appOf(p.name) === old.app);
    const pod = i < 0 ? null : fresh.splice(i, 1)[0];
    return { app: old.app, from: old.name, to: pod?.name ?? null, node: pod?.nodeName ?? null };
  });
}

/** Simple names for the shop's pods: Pod A, Pod B. A new pod gets a new letter, so nobody thinks it is the old one. */
function withNames(run, machines) {
  const names = run.rounds.length ? { ...run.names } : {};
  machines.flatMap((m) => m.pods).filter((p) => p.app === 'backend' && p.state !== 'leaving' && !names[p.name])
    .forEach((p) => { const n = Object.keys(names).length; names[p.name] = podLabel(n); });
  return JSON.stringify(names) === JSON.stringify(run.names) ? run : { ...run, names };
}

/** Returns the same object when nothing changed, so React doesn't re-render for nothing. */
export function trackDrain(run, data, now, live) {
  if (!data?.pods) return run;
  const machines = machinesOf(data);
  let next = run;

  // A machine that closed without a click was drained from the learner's own terminal. That counts too.
  const current = lastRound(run);
  if (live && (!current || current.settledAt)) {
    const surprise = machines.find((m) => m.closed && run.open.includes(m.name));
    if (surprise) next = startRound(next, surprise.name, data, now);
  }

  const open = machines.filter((m) => !m.closed).map((m) => m.name);
  if (open.join() !== run.open.join()) next = { ...next, open };
  if (!next.rounds.length) {
    const want = {};
    data.pods.filter((p) => !leaving(p) && p.status !== 'Succeeded').forEach((p) => { want[appOf(p.name)] = (want[appOf(p.name)] || 0) + 1; });
    if (JSON.stringify(want) !== JSON.stringify(run.want)) next = { ...next, want };
  }

  const round = lastRound(next);
  if (round && !round.settledAt) {
    const left = data.pods.some((p) => round.before.some((b) => b.key === keyOf(p)));
    const whole = ['backend', 'postgres'].every((app) => readyCount(data, app) >= (next.want[app] || 0));
    if (!left && whole) next = withLast(next, { ...round, settledAt: now, swaps: swapsOf(round, data) });
  } else if (round && !round.reopenedAt && open.includes(round.node)) {
    next = withLast(next, { ...round, reopenedAt: now });
  }
  return withNames(next, machines);
}

/** Counts every order since the first drain, for the round it belongs to. */
export function countOrder(run, sample) {
  const round = lastRound(run);
  if (!round || sample.at <= run.lastAt || sample.at < round.startedAt) return run;
  const counted = sample.ok ? { ...round, served: round.served + 1 }
    : { ...round, lost: round.lost + 1, sales: round.sales + (sample.item ?? itemFor(sample.at)).price };
  return { ...withLast(run, counted), lastAt: sample.at };
}

export const totals = (run) => run.rounds.reduce(
  (t, r) => ({ evicted: t.evicted + r.before.filter((p) => p.app === 'backend').length, served: t.served + r.served, lost: t.lost + r.lost, sales: t.sales + r.sales }),
  { evicted: 0, served: 0, lost: 0, sales: 0 },
);

/** How many of the shop's lost pods have a replacement that is Ready. */
export function runningAgain(run, data) {
  if (!run.rounds.length || !data?.pods) return 0;
  return Math.max(0, totals(run).evicted - Math.max(0, (run.want.backend || 0) - readyCount(data, 'backend')));
}

const shopPodsBefore = (round) => round.before.filter((p) => SHOP_APPS.includes(p.app));
/** Where the emptying is: how many pods have stopped, and whether the learner is still watching it. */
function emptyingOf(round, now) {
  const pods = shopPodsBefore(round).length;
  const since = now - round.startedAt;
  return { stopped: Math.min(pods, Math.floor(since / STOP_MS)), watching: since < pods * STOP_MS + EMPTY_MS };
}

/** The computers as the learner sees them: only the pods that keep the shop open, one moment at a time. */
function sceneOf(run, machines, now) {
  const round = lastRound(run);
  const { stopped, watching } = round ? emptyingOf(round, now) : {};
  return machines.map((m, i) => {
    let pods = m.pods.filter((p) => SHOP_APPS.includes(p.app));
    if (!watching) pods = pods.filter((p) => p.state !== 'leaving');
    else if (m.name === round.node) pods = stopped === shopPodsBefore(round).length ? [] : shopPodsBefore(round).map((p, n) => ({ ...p, state: n < stopped ? 'stopped' : 'leaving', draining: n === stopped }));
    else pods = pods.filter((p) => round.known.includes(p.key));
    return { ...m, label: `Computer ${i + 1}`, emptying: !!watching && m.name === round.node && pods.length > 0, pods: pods.map((p) => ({ ...p, label: p.app === 'postgres' ? 'Database' : run.names[p.name] ?? 'New pod' })) };
  });
}

/** First a machine with one backend pod and no database, so the shop survives. Then the one that holds the most. */
function nextTarget(run, machines) {
  const open = machines.filter((m) => m.worker && !m.closed);
  if (!run.rounds.length) return open.find((m) => has(m, 'backend') === 1 && !has(m, 'postgres')) ?? open.find((m) => has(m, 'backend')) ?? null;
  const weight = (m) => has(m, 'backend') * 2 + has(m, 'postgres');
  return [...open].sort((a, b) => weight(b) - weight(a)).find(weight) ?? null;
}

/** Everything the screen needs to know about this moment. `action` is the one button the learner can press. */
export function drainView(run, data, now, lastSample) {
  const machines = sceneOf(run, machinesOf(data), now);
  const labelOf = (name) => machines.find((m) => m.name === name)?.label ?? name;
  const round = lastRound(run);
  const backends = data?.pods ? readyCount(data, 'backend') : 0;
  const database = data?.pods ? readyCount(data, 'postgres') > 0 : false;
  const together = machines.find((m) => has(m, 'backend') > 1) ?? null;
  const target = nextTarget(run, machines);
  const safest = machines.find((m) => m.worker && !m.closed && !has(m, 'postgres')); // the first target, once the pods are apart
  const failing = lastSample && !lastSample.ok && (!round || lastSample.at >= round.startedAt);
  const act = (kind, node, label, pod) => ({ kind, node, label, pod });
  const base = { machines, round, labelOf, backends, database, together, target, safest, action: null, down: !!round && !round.settledAt && (backends === 0 || !!failing) };

  if (!round) {
    const shut = machines.find((m) => m.worker && m.closed);
    if (shut) return { ...base, phase: 'closed', action: act('open', shut.name, 'Reopen') };
    if (machines.filter((m) => m.worker).length < 2) return { ...base, phase: 'alone' };
    if (backends < 2 || !database || !target) return { ...base, phase: 'wait' };
    if (together && !run.spreadTried) {
      const pod = together.pods.find((p) => p.app === 'backend');
      return { ...base, phase: 'together', action: act('spread', together.name, `Kill ${pod.label}`, pod.name) };
    }
    return { ...base, phase: 'ready', action: act('drain', target.name, 'Empty it') };
  }
  const closed = machines.find((m) => m.name === round.node)?.closed;
  const { stopped, watching } = emptyingOf(round, now);
  if (watching) return { ...base, stopped, phase: stopped < shopPodsBefore(round).length ? 'leaving' : 'emptied' };
  if (!round.settledAt) {
    // A database whose disk belongs to the closed computer can't start anywhere else.
    const stuck = closed && now - round.startedAt > STUCK_MS
      && data.pods.some((p) => appOf(p.name) === 'postgres' && !p.nodeName && !leaving(p));
    return { ...base, phase: 'starting', stuck, action: stuck ? act('open', round.node, 'Reopen') : null };
  }
  if (closed) return { ...base, phase: 'empty', action: act('open', round.node, 'Reopen') };
  if (run.rounds.length > 1 || !target) return { ...base, phase: 'done' };
  if (now - (round.reopenedAt ?? now) < REOPEN_MS) return { ...base, phase: 'waiting' };
  return { ...base, phase: 'reopened', action: act('drain', target.name, 'Empty it') };
}

const list = (pods) => pods.map((p) => p.label).join(' and ');

/** What is happening at this moment, in words a beginner knows, and what to do next. */
export function drainHeadline(view, run, now) {
  const { phase, round, database, together, target, machines, labelOf, stuck } = view;
  const say = (tone, title, sub, hint = '') => ({ tone, title, sub, hint });
  const shop = (m, state) => (m?.pods ?? []).filter((p) => p.app === 'backend' && (!state || p.state === state));
  const here = round && labelOf(round.node);
  const lost = `You lost $${round?.sales ?? 0}.`;
  const since = round && `${secs(now - round.startedAt)}s`;
  const gone = round && shop({ pods: round.before.map((p) => ({ ...p, label: run.names[p.name] ?? 'Your pod' })) });
  const other = round && machines.find((m) => m.worker && m.name !== round.node)?.label;
  const shared = (m) => `${list(shop(m))} are both on ${m.label}.`;

  switch (phase) {
    case 'closed': return say('calm', `${labelOf(view.action.node)} is closed.`, 'No pod can start there.', 'Reopen the computer to begin.');
    case 'alone': return say('calm', 'You need two computers.', 'With only one computer, the pods have nowhere to go.', 'The setup guide shows how to add one.');
    case 'wait': return say('calm', 'Your shop is getting ready.', 'It needs two pods and a database.', 'This takes a few seconds.');
    case 'together': {
      const free = machines.find((m) => m.worker && m !== together)?.label;
      return say('calm', 'Both pods are on one computer.', 'A running pod can\'t be moved, only replaced.', `${view.action.label}. Kubernetes usually starts the new pod on ${free}.`);
    }
    case 'ready': {
      const other = machines.find((m) => m !== target && shop(m).length);
      return say('calm', `${target.label} needs repairs.`, `${list(shop(target))} runs on it.${other ? ` ${list(shop(other))} runs on ${other.label}.` : ''}`, `Empty ${target.label} before it's switched off for repairs.`);
    }
    case 'leaving': {
      const left = machines.filter((m) => m.name !== round.node).flatMap((m) => shop(m, 'ready').map((p) => ({ ...p, on: m.label })));
      if (!left.length) return say('bad', 'Your shop is down.', `${list(gone)} ${gone.length > 1 ? 'were both' : 'was'} on ${here}.`, 'Try reloading your shop.');
      if (view.down) return say('bad', 'Your shop is down.', `${here} had your database on it.`, 'Try reloading your shop.');
      return say('busy', `${list(gone)} is shutting down.`, `${list(left)} on ${left[0].on} keeps your shop open.`, 'Is it really open? Try to buy something.');
    }
    case 'emptied': return view.down
      ? say('bad', `${here} is empty.`, 'Your shop is down until new pods start.', 'Try reloading your shop.')
      : say('busy', `${here} is empty.`, `Kubernetes now starts a new pod${other ? ` on ${other}` : ''}.`, 'Is your shop still open? Try to buy something.');
    case 'starting': {
      const spot = machines.find((m) => shop(m, 'starting').length);
      const fresh = spot && `${list(shop(spot, 'starting'))} ${shop(spot, 'starting').length > 1 ? 'are' : 'is'} starting`;
      if (stuck) return say('bad', 'Your shop is down.', `The database can't start. Its disk is on ${here}.`, `Reopen ${here}.`);
      if (view.down) return say('bad', 'Your shop is down.', fresh ? `${fresh}. ${since}` : database ? `Your pods are starting. ${since}` : `The database is still starting. ${since}`, 'Try reloading your shop. All you can do is wait.');
      return say('busy', fresh ? `${fresh}.` : 'Almost there.', `${spot ? `On ${spot.label}. ` : ''}It replaces ${list(gone)}. ${since}`, 'Is your shop still open? Try to buy something.');
    }
    case 'empty': return round.sales
      ? say('good', 'Your shop is open again.', `It was down for ${secs(round.settledAt - round.startedAt)} seconds. ${lost}`, `${here} is fixed. Reopen it.`)
      : say('good', 'Your shop stayed open.', `${here} is empty, and no customer noticed. ${lost}`, `${here} is fixed. Reopen it.`);
    case 'waiting': return say('calm', `${here} is open again.`, 'Will a pod go back to it?');
    case 'reopened': return say('calm', `${here} is still empty.`, together ? shared(together) : 'No pod went back to it.', `Now ${target.label} needs repairs. Empty it.`);
    default: return together
      ? say('good', 'Your shop is open again.', `But it would go down again if you empty ${together.label}.`, `${shared(together)} ${here} is empty.`)
      : say('good', 'Your shop is open.', lost, 'So what went wrong?');
  }
}
