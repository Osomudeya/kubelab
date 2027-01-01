/** Lesson 1, live: kill a pod, see it replaced, then kill both and feel the outage. See LessonScreen for what it returns. */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ACTIONS } from '../../data/actions';
import { FILES } from '../../data/lessons';
import { preflight } from '../../lib/preflight';
import { countRequest, headline, HOLD_MS, namesOf, newRun, recordKill, seatViews, trackRun } from '../../lib/lessonRun';
import { sound } from '../../lib/sound';
import api from '../../services/api';
import ReplicaStage from './ReplicaStage';
import { useRunEvents } from './EventStream';
import { FileLines, Guess, Result, Strong, Text, Timeline } from './parts';

/** The first kill, in order, with the learner's own times, then the whole run. */
const Recap = ({ run }) => {
  const first = run.kills[0];
  const names = namesOf(run);
  const back = run.kills.filter((k) => k.readyAt).length;
  const after = (at) => { const s = Math.round((at - first.startedAt) / 1000); return s < 1 ? '<1s' : `${s}s`; };
  const rows = [
    ['0s', <>You killed <Strong>{names[first.killed]}</Strong></>],
    first.createdAt && [after(first.createdAt), <>Kubernetes made <Strong>{names[first.replacement]}</Strong>, a new pod</>],
    first.readyAt && [after(first.readyAt), <><Strong>{names[first.replacement]}</Strong> was ready and took orders</>],
  ].filter(Boolean);
  return <Timeline rows={rows}><Result title={`You killed ${run.kills.length}. Kubernetes brought back ${back}.`} {...run} /></Timeline>;
};

export default function useKillPod({ cluster, traffic, live, now, tick, prediction, copy }) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(newRun);
  const [hadOutage, setHadOutage] = useState(false); // round two: both pods were down at once
  const { samples } = traffic;
  const firstKill = run.kills[0];

  useEffect(() => { setRun((r) => trackRun(r, cluster, Date.now(), live)); }, [cluster, live, run.kills.length]);
  useEffect(() => { if (live) setRun((r) => samples.reduce(countRequest, r)); }, [live, samples]);

  const kill = useMutation({
    mutationFn: async (podName) => {
      const startedAt = Date.now();
      const { data } = await api.post(ACTIONS['kill-pod'].path, { podName });
      return { name: data.data.podName, startedAt };
    },
    onSuccess: ({ name, startedAt }) => {
      tick();
      setRun((r) => recordKill(r, name, startedAt));
      queryClient.invalidateQueries({ queryKey: ['clusterStatus'] });
    },
  });

  const events = useRunEvents(kill.isPending || run.kills.length > 0);
  const check = preflight('kill-pod', cluster);
  const seats = seatViews(run, cluster, now);
  const cameBack = !!firstKill?.readyAt && now - firstKill.startedAt >= HOLD_MS;
  const back = run.kills.filter((k) => k.readyAt && now - k.startedAt >= HOLD_MS).length;
  const down = live && run.kills.length > 0 && seats.every((s) => s.state !== 'ready');

  // Sounds follow what is on screen, so a pod killed from the learner's own terminal is heard too.
  useEffect(() => { if (run.kills.length) sound.kill(); }, [run.kills.length]);
  useEffect(() => { if (back) sound.alive(); }, [back]);
  useEffect(() => { if (down) setHadOutage(true); }, [down]);

  const firstSales = run.kills[1]?.salesBefore ?? run.sales; // lost before the second kill

  const onKill = (name) => { sound.unlock(); kill.mutate(name); };
  const hint = !firstKill ? (check.ok ? 'Pick a pod and kill it.' : check.msg)
    : down ? 'Try reloading your shop. All you can do is wait.'
      : hadOutage ? ''
        : !cameBack ? 'Is your shop still open? Try to buy something.'
          : seats.every((s) => s.state === 'ready') ? 'Round two: kill both pods, one right after the other.'
            : 'Quick! Kill the other pod before the new pod is ready.';

  return {
    Stage: ReplicaStage,
    stage: {
      says: headline(seats, run, now, samples[samples.length - 1]), names: namesOf(run), seats, now, kills: run.kills.length, busy: kill.isPending,
      onKill: live && (firstKill || check.ok) ? onKill : undefined,
    },
    started: !!firstKill,
    waitingSince: firstKill?.startedAt ?? null,
    hint,
    problem: kill.error?.message,
    scores: [[run.kills.length, 'You killed'], [back, 'Brought back'], [`$${run.sales}`, 'Sales you lost', run.sales > 0]],
    totals: { stopped: run.kills.length, back },
    lost: run.lost,
    down,
    recovered: cameBack,
    done: cameBack && hadOutage && !down,
    skip: cameBack && !hadOutage && 'Skip round two',
    cta: 'Why does it come back?',
    nudge: 'Think about what happened to the pod you killed.',
    events,
    pages: firstKill && [
      {
        heading: copy.explain.replaced.heading,
        body: (
          <>
            <Guess guess={prediction} right={firstSales ? 'blip' : 'nothing'} what={firstSales ? 'Your shop went down for a few seconds.' : 'Your shop stayed open.'} why={firstSales ? 'No other pod was ready.' : 'The other pod took the orders.'} />
            <Text>{copy.explain.replaced.body}</Text>
            <Recap run={run} />
          </>
        ),
        next: 'Why did it make a new pod?',
      },
      {
        heading: 'This file asks for two pods',
        body: (
          <>
            <Text>You didn&apos;t write this file. It came with the lab, and it started your shop.</Text>
            <FileLines {...FILES.pods} />
            <Text><Strong>replicas: 2</Strong> means: always keep two pods running.</Text>
          </>
        ),
        next: 'Who keeps count?',
      },
      {
        heading: copy.explain.count.heading,
        body: (
          <>
            <div className="grid grid-cols-3 gap-3 text-center">
              {[['The file says', '2', 'text-gray-900'], ['Running', '1', 'text-red-700'], ['So it makes', '1 more', 'text-green-700']].map(([label, value, color]) => (
                <div key={label} className="rounded-xl border-2 border-gray-200 py-4">
                  <p className="text-sm text-gray-600">{label}</p>
                  <p className={`mt-1 text-2xl md:text-3xl font-bold ${color}`}>{value}</p>
                </div>
              ))}
            </div>
            <Text>{copy.explain.count.body}</Text>
            <Text>{run.lost === 0
              ? <><Strong>Why your shop stayed open:</Strong> {copy.explain.why}</>
              : <><Strong>Why you lost orders:</Strong> {copy.explain.whyFailed}</>}</Text>
          </>
        ),
      },
    ],
  };
}
