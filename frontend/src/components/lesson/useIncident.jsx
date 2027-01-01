/** Lessons 3, 4, 5 and 7, live. Each one sets off one failure and then explains the learner's own run. See LessonScreen for what they return. */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FILES } from '../../data/lessons';
import { begin, countOrders, incidentNames, newIncident, orders, orderTime, otherPod, phaseOf, postgres, secs, trackIncident } from '../../lib/incidentRun';
import { sound } from '../../lib/sound';
import api from '../../services/api';
import { useRunEvents } from './EventStream';
import { DatabaseStage, PodsStage } from './IncidentStage';
import { Bars, FileLines, Guess, Strong, Text, Tiles } from './parts';

const CPU_SECONDS = 20;
const READY_SECONDS = 120; // it also recovers by itself after this
const say = (tone, title, sub = '') => ({ tone, title, sub });
const WAITING = say('calm', 'Waiting for two pods.', 'This lesson needs both pods to be ready. It can take a minute.');

/** What all four share: press the button, follow the cluster, count the orders. */
function useIncident(kind, { cluster, traffic, live, now, tick }) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(newIncident);
  const { samples } = traffic;

  useEffect(() => { setRun((r) => trackIncident(r, cluster, Date.now())); }, [cluster, run.startedAt, run.undoneAt]);
  useEffect(() => { if (live) setRun((r) => countOrders(r, samples)); }, [live, samples]);

  const action = useMutation({
    mutationFn: async ({ path, body }) => {
      const at = Date.now();
      const { data } = await api.post(path, body ?? {}, { timeout: 10000 });
      return { at, ...data.data };
    },
    onSuccess: ({ at, podName }, { undo, pod, seconds }) => {
      tick();
      setRun((r) => {
        if (undo) return { ...r, undoneAt: at };
        const name = podName ?? pod; // an older backend may have picked the pod itself
        const restartsBefore = cluster.pods.find((p) => p.name === name)?.restartCount ?? 0;
        return { ...begin(r, name, at, seconds), restartsBefore };
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['clusterStatus'] }),
  });

  const phase = phaseOf(kind, run, cluster, now);
  const names = incidentNames(run);
  const events = useRunEvents(!!run.startedAt, kind === 'db-failure' ? (object) => object.startsWith('postgres') : undefined);
  const press = (what) => () => { sound.unlock(); action.mutate(what); };
  const back = phase === 'back';
  useEffect(() => { if (back) sound.alive(); }, [back]);

  return {
    run, phase, names, press, back,
    name: names[run.pod] ?? 'The pod',
    other: names[otherPod(run)] ?? 'The other pod',
    started: !!run.startedAt,
    common: {
      started: !!run.startedAt, events, lost: run.lost, recovered: back, done: back, waitingSince: null,
      down: live && !!run.startedAt && !!cluster && phase !== 'busy' && samples.length > 0 && !samples[samples.length - 1].ok,
      problem: action.error?.message,
    },
    stage: { names, busy: action.isPending },
  };
}

/** The two pods: `mine` is drawn for the pod it happens to, `rest` for the other one. */
const podTiles = ({ run, names }, mine, rest) => run.seats.map((name) => ({
  name, label: names[name], state: 'ready', serving: true, words: 'Ready', ...(name === run.pod ? mine : rest(name)),
}));
const failed = (run) => (run.lost ? `${orders(run.lost)} failed.` : 'No order failed.');

/** Lesson 3: a pod at its CPU limit gets slow, and nothing else happens to it. */
export function useOverload(props) {
  const { samples } = props.traffic;
  const at = useIncident('cpu-stress', props);
  const { run, phase, name, other, press } = at;
  const busy = phase === 'busy';
  useEffect(() => { if (busy) sound.drain(); }, [busy]);
  const took = (pod) => samples.filter((s) => s.ok && s.pod === pod).pop()?.ms;
  const note = (pod) => (at.started && took(pod) !== undefined ? `Last order took ${orderTime(took(pod))}` : null);
  const calm = { name: 'CPU', words: 'Low' };
  const slowest = (pod) => run.slowest[pod] ?? 0;

  return {
    ...at.common,
    Stage: PodsStage,
    stage: {
      ...at.stage,
      says: {
        waiting: WAITING,
        idle: say('calm', 'Your shop is getting busy.', 'A pod can only do so much work at once.'),
        busy: say('bad', `${name} has too much work.`, `It reached its CPU limit. It is slow, but still running. ${secs(run.endsAt - props.now)}s left`),
        back: say('good', `${name} is fast again.`, `It was slow for ${CPU_SECONDS} seconds, but it never stopped. ${failed(run)}`),
      }[phase],
      pods: podTiles(at,
        { state: busy ? 'busy' : 'ready', words: busy ? 'Slow, but running' : 'Ready', meter: busy ? { name: 'CPU', words: 'At its limit', full: true } : calm, note: note(run.pod) },
        (pod) => ({ meter: calm, note: note(pod), action: phase === 'idle' && props.live && { label: 'Overload it', run: press({ path: '/simulate/cpu-stress', body: { durationSeconds: CPU_SECONDS, target: pod }, pod, seconds: CPU_SECONDS }) } })),
    },
    hint: { idle: 'Pick a pod and give it too much work.', busy: `Buy something. If ${name} gets your order, you wait longer.` }[phase],
    scores: [[run.served, 'Orders served'], [orderTime(slowest(run.pod)), 'Slowest order', slowest(run.pod) > 500], [run.lost, 'Orders failed', run.lost > 0]],
    cta: 'Why did it get slow?',
    nudge: 'Think about the pod that was slow. Did it ever stop?',
    pages: at.started && [
      {
        heading: 'It got slow, but it kept running',
        body: (
          <>
            <Guess guess={props.prediction} right="slow" what={`${name} got slow, but it kept running.`} why={failed(run)} />
            <Bars title="Slowest order" rows={[[name, slowest(run.pod), true], [other, slowest(run.seats.find((s) => s !== run.pod)), false]].map(([label, ms, bad]) => [label, ms, ms ? orderTime(ms) : 'No orders', bad])} />
            <Text>{name} had more work than it could do, so its customers waited. {other} was as fast as always.</Text>
          </>
        ),
        next: 'Who decides the limit?',
      },
      {
        heading: 'This file sets the limit',
        body: (
          <>
            <FileLines {...FILES.cpu} />
            <Text><Strong>200m</Strong> is one fifth of a CPU core. A pod that wants more has to wait for its turn. That makes it slow, but Kubernetes doesn&apos;t stop it.</Text>
          </>
        ),
      },
    ],
  };
}

/** Lesson 4: a pod over its memory limit is stopped, and started again in place. */
export function useMemory(props) {
  const at = useIncident('memory-stress', props);
  const { run, phase, name, press } = at;
  useEffect(() => { if (phase === 'filling') sound.fill(); if (phase === 'stopped') sound.kill(); }, [phase]);
  const calm = { name: 'Memory', words: 'Low' };
  const mine = {
    filling: { state: 'busy', words: 'Running', meter: { name: 'Memory', words: 'Filling up', filling: true } },
    stopped: { state: 'stopped', serving: false, words: 'Stopped', meter: { name: 'Memory', words: 'Over the limit', full: true } },
    starting: { state: 'starting', serving: false, words: `Starting again ${secs(props.now - run.outAt)}s`, meter: calm },
    back: { words: 'Ready', meter: calm },
  }[phase];

  return {
    ...at.common,
    totals: { stopped: 1, back: at.back ? 1 : 0 },
    Stage: PodsStage,
    stage: {
      ...at.stage,
      says: {
        waiting: WAITING,
        idle: say('calm', 'Each pod has a memory limit.', 'Fill one pod\'s memory and see what happens at the limit.'),
        filling: say('busy', `${name} is filling up.`, 'It uses more and more memory.'),
        stopped: say('bad', `${name} was stopped.`, 'It went over its memory limit, and got no warning.'),
        starting: say('busy', `Kubernetes starts ${name} again.`, 'It is the same pod, with the same name.'),
        back: say('good', `${name} is back.`, `Same pod, same name, ${run.restarts || 1} restart. ${failed(run)}`),
      }[phase],
      pods: podTiles(at, { ...mine, restarts: phase === 'stopped' ? 0 : run.restarts },
        (pod) => ({ meter: calm, action: phase === 'idle' && props.live && { label: 'Fill its memory', run: press({ path: '/simulate/memory-stress', body: { target: pod }, pod }) } })),
    },
    waitingSince: run.startedAt && !run.backAt ? run.startedAt : null,
    hint: { idle: 'Pick a pod.', filling: 'Watch the bar. The white line is the limit.', starting: 'Is your shop still open? Try to buy something.' }[phase],
    scores: [[run.restarts, 'Restarts'], [0, 'New pods'], [run.lost, 'Orders failed', run.lost > 0]],
    cta: 'Why the same name?',
    nudge: 'Think about the name of the pod, before and after.',
    pages: at.started && [
      {
        heading: 'The same pod started again',
        body: (
          <>
            <Guess guess={props.prediction} right="restart" what={`${name} was stopped, and Kubernetes started it again.`} why={run.lost ? failed(run) : 'The other pod took the orders.'} />
            <Tiles items={[['Lesson 1: you killed a pod', 'Pod A → Pod C', 'A new pod, a new name'], ['Now: it ran out of memory', `${name} → ${name}`, `The same pod, restarted ${run.restarts || 1} time`]]} />
            <Text>The app runs in a <Strong>container</Strong> inside the pod. Only the container stopped. The pod stayed, so it kept its name.</Text>
          </>
        ),
        next: 'Why not just slow, like before?',
      },
      {
        heading: 'Two limits, two results',
        body: (
          <>
            <FileLines {...FILES.memory} />
            <Tiles items={[['Over the CPU limit', 'Slow', 'It waits for its turn'], ['Over the memory limit', 'Stopped', 'There is nothing to wait for']]} />
            <p className="text-sm text-gray-600">Kubernetes calls this <Strong>OOMKilled</Strong>. OOM means out of memory.</p>
          </>
        ),
      },
    ],
  };
}

/** Lesson 5: the database pod goes, the shop goes down, and the orders are still on the disk. */
export function useDatabase(props) {
  const at = useIncident('db-failure', props);
  const { run, phase, names, press } = at;
  useEffect(() => { if (phase === 'stopping') sound.drain(); if (phase === 'off') sound.stop(); }, [phase]);
  const off = { label: 'Turn it off', run: press({ path: '/simulate/db-failure', pod: postgres(props.cluster)?.name }) };
  const on = { label: 'Turn it back on', good: true, run: press({ path: '/simulate/restore-db', undo: true }) };
  const wokenUp = phase === 'wasOff' && run.undoneAt;
  const before = run.hitsBefore && `#${run.hitsBefore}`;
  const after = run.hitsAfter && `#${run.hitsAfter}`;
  const open = phase === 'back' && !at.common.down;
  const newest = props.traffic.samples.filter((s) => s.ok && s.hits).pop()?.hits; // the shop keeps selling while they read

  return {
    ...at.common,
    totals: { stopped: 1, back: at.back ? 1 : 0 },
    Stage: DatabaseStage,
    stage: {
      ...at.stage,
      podNames: Object.values(names),
      db: { idle: 'ready', back: 'ready', stopping: 'stopping', off: 'off', wasOff: wokenUp ? 'starting' : 'off', waking: 'starting', starting: 'starting' }[phase],
      disk: newest ?? run.lastHits,
      action: props.live && { idle: off, off: on, wasOff: wokenUp ? null : on }[phase],
      says: {
        idle: say('calm', 'Your orders are saved here.', 'Every order goes to a pod, then to the database, then onto a disk.'),
        wasOff: say('bad', 'Your database is off.', 'It was turned off earlier. Turn it on to begin.'),
        waking: say('busy', 'Your database is starting.', 'This lesson begins when it is ready.'),
        stopping: say('busy', 'The database is shutting down.', 'Watch the disk under it.'),
        off: say('bad', 'Your shop is down.', 'Both shop pods are running, but they can\'t save an order.'),
        starting: say('busy', 'A new database pod is starting.', `Kubernetes gives it the same disk. ${secs(props.now - run.undoneAt)}s`),
        back: say('good', 'Your orders are still there.', before && after ? `The last order before was ${before}. The next one was ${after}.` : 'The new database pod found them on the disk.'),
      }[phase],
    },
    done: open,
    waitingSince: run.undoneAt && !run.backAt ? run.undoneAt : null,
    hint: { idle: 'Buy something. Then turn the database off.', off: 'The disk is still there. Turn the database back on.', starting: 'Will your old orders still be there?' }[phase],
    scores: [[run.lastHits ? `#${run.lastHits}` : '-', 'Last order'], [run.lost, 'Orders failed', run.lost > 0], [`$${run.sales}`, 'Sales you lost', run.sales > 0]],
    cta: 'Why are they still there?',
    nudge: 'Think about what was under the database the whole time.',
    pages: at.started && [
      {
        heading: 'The orders were on a disk',
        body: (
          <>
            <Guess guess={props.prediction} right="kept" what="Your saved orders were still there." why="No saved order was lost." />
            {before && after && <Tiles items={[['Last order before', before], ['First order after', after]]} />}
            <Text>The orders were never inside the database pod. They were on a <Strong>disk</Strong>, and the disk stayed when the pod was gone.</Text>
          </>
        ),
        next: 'Where does the disk come from?',
      },
      {
        heading: 'This file asks for the disk',
        body: (
          <>
            <FileLines {...FILES.disk} />
            <Text>Each new database pod gets the <Strong>same disk</Strong> as the one before it.</Text>
            <Text>Your shop still went down, because the database has only one pod.</Text>
          </>
        ),
      },
    ],
  };
}

const ASK_EVERY = 5000; // periodSeconds in backend.yaml

/** Lesson 7: a pod that says it isn't ready keeps running, but gets no customers. */
export function useReadiness(props) {
  const at = useIncident('fail-readiness', props);
  const { run, phase, name, other, press } = at;
  useEffect(() => { if (phase === 'asking' || phase === 'cut') sound.stop(); }, [phase]);
  // The cluster only tells us about the third "no". Until then, show the checks as they are due.
  const strikes = run.outAt ? 3 : Math.min(2, 1 + Math.floor((props.now - run.startedAt) / ASK_EVERY));
  const yes = { answer: 'Yes', strikes: 1 };
  const mine = {
    asking: { state: 'busy', words: 'Running', ask: { answer: 'No', strikes } },
    cut: { state: 'cut', serving: false, words: 'Running, but not ready', ask: { answer: 'No', strikes: 3 }, action: props.live && { label: 'Let it say yes', good: true, run: press({ path: '/simulate/restore-readiness', body: { podName: run.pod }, undo: true }) } },
    again: { state: 'cut', serving: false, words: 'Running, not ready yet', ask: yes },
    back: { words: 'Running and ready', ask: yes },
  }[phase];
  const took = (pod) => run.taken[pod] ?? 0;
  const otherName = run.seats.find((s) => s !== run.pod);

  return {
    ...at.common,
    Stage: PodsStage,
    stage: {
      ...at.stage,
      says: {
        waiting: WAITING,
        idle: say('calm', 'Kubernetes asks every pod a question.', '"Are you ready for customers?" It asks again every 5 seconds.'),
        asking: say('busy', `${name} says no.`, 'Kubernetes asks again, to be sure.'),
        cut: say('bad', `${name} gets no more customers.`, `It said no 3 times. It is still running, but every order goes to ${other}.`),
        again: say('busy', `${name} says yes again.`, 'Customers come back after the next question.'),
        back: say('good', `${name} has customers again.`, `It was running the whole time. ${failed(run)}`),
      }[phase],
      pods: podTiles(at, mine,
        (pod) => ({ words: 'Running and ready', ask: yes, action: phase === 'idle' && props.live && { label: 'Make it say no', run: press({ path: '/simulate/fail-readiness', body: { durationSeconds: READY_SECONDS, target: pod }, pod }) } })),
    },
    waitingSince: run.undoneAt && !run.backAt ? run.undoneAt : run.startedAt && !run.outAt ? run.startedAt : null,
    hint: { idle: 'Pick a pod.', asking: `Watch the line from your shop to ${name}.`, cut: 'Buy something. Which pod serves you?' }[phase],
    scores: [[took(run.pod), `Orders to ${name}`, !!run.outAt], [took(otherName), `Orders to ${other}`], [run.lost, 'Orders failed', run.lost > 0]],
    cta: 'Why was it left alone?',
    nudge: 'Think about the pod that said no. Was it still running?',
    pages: at.started && [
      {
        heading: 'Running, but not ready',
        body: (
          <>
            <Guess guess={props.prediction} right="cut" what={`${name} kept running, but got no customers.`} why={`${other} took the orders.`} />
            <Tiles items={[[`Orders to ${name}`, took(run.pod), 'While it said no'], [`Orders to ${other}`, took(otherName), 'In the same time']]} />
            <Text><Strong>Running</Strong> means the program is on. <Strong>Ready</Strong> means it can take customers. Kubernetes only sends customers to ready pods.</Text>
          </>
        ),
        next: 'Where is the question written?',
      },
      {
        heading: 'This file asks the question',
        body: (
          <>
            <FileLines {...FILES.ready} />
            <Text>Kubernetes asks every <Strong>5 seconds</Strong>. After <Strong>3</Strong> wrong answers in a row, the pod gets no customers. One good answer brings them back.</Text>
          </>
        ),
      },
    ],
  };
}
