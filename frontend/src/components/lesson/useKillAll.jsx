/** Lesson 6, live: one command deletes both pods, and the shop is down until a new pod is ready. See LessonScreen for what it returns. */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { countRequest, headline, HOLD_MS, namesOf, newRun, recordKill, seatViews, trackRun } from '../../lib/lessonRun';
import { secs } from '../../lib/incidentRun';
import { sound } from '../../lib/sound';
import api from '../../services/api';
import ReplicaStage from './ReplicaStage';
import { useRunEvents } from './EventStream';
import { Guess, Result, Strong, Text, Tiles, Timeline } from './parts';

const CMD = 'kubectl delete pods -n kubelab -l app=backend';
const firstAt = (kills, key) => kills.map((k) => k[key]).filter(Boolean).sort((a, b) => a - b)[0];

export default function useKillAll({ cluster, traffic, live, now, tick, prediction }) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(newRun);
  const { samples } = traffic;
  const startedAt = run.kills[0]?.startedAt ?? null;

  useEffect(() => { setRun((r) => trackRun(r, cluster, Date.now(), live)); }, [cluster, live, run.kills.length]);
  useEffect(() => { if (live) setRun((r) => samples.reduce(countRequest, r)); }, [live, samples]);

  const kill = useMutation({
    mutationFn: async () => {
      const at = Date.now();
      const { data } = await api.post('/simulate/kill-all-pods', {});
      return { at, killed: data.data.killed };
    },
    onSuccess: ({ at, killed }) => { tick(); setRun((r) => killed.reduce((next, name) => recordKill(next, name, at), r)); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['clusterStatus'] }),
  });

  const events = useRunEvents(!!startedAt);
  const seats = seatViews(run, cluster, now);
  const ready = seats.filter((s) => s.state === 'ready').length;
  const down = live && !!startedAt && ready === 0;
  const openAt = firstAt(run.kills, 'readyAt');
  const back = run.kills.length > 0 && run.kills.every((k) => k.readyAt) && now - startedAt >= HOLD_MS;
  const canStart = !startedAt && seats.length === 2 && ready === 2;

  useEffect(() => { if (startedAt) sound.kill(); }, [startedAt]);
  useEffect(() => { if (openAt) sound.alive(); }, [openAt]);

  const says = startedAt ? headline(seats, run, now, samples[samples.length - 1])
    : canStart ? { tone: 'calm', title: 'One wrong command.', sub: 'It deletes both of your shop\'s pods at the same moment.' }
      : { tone: 'calm', title: 'Waiting for two pods.', sub: `${ready} of 2 are ready.` };
  const since = (at) => { const s = secs(at - startedAt); return s < 1 ? '<1s' : `${s}s`; };
  const [made, running] = [firstAt(run.kills, 'createdAt'), firstAt(run.kills, 'runningAt')];

  return {
    Stage: ReplicaStage,
    stage: { says, names: namesOf(run), seats, now, kills: run.kills.length, showRunning: true },
    started: !!startedAt,
    waitingSince: back ? null : startedAt,
    control: canStart && (
      <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-xl border border-gray-700 bg-black px-3 sm:px-4 py-2 text-left font-mono text-xs sm:text-base text-green-300">
        <span className="text-green-500" aria-hidden="true">$</span>
        <code className="flex-1 min-w-0">{CMD}</code>
        <button type="button" disabled={kill.isPending} onClick={() => { sound.unlock(); kill.mutate(); }} className="machine-call shrink-0 rounded-full bg-white px-5 py-1.5 font-sans text-sm font-semibold text-gray-900 hover:bg-red-600 hover:text-white disabled:opacity-60">Run it</button>
      </div>
    ),
    hint: down ? (seats.some((s) => s.running) ? 'A new pod is running, but it isn\'t ready for customers yet.' : 'Try to buy something. All you can do is wait.') : '',
    problem: kill.error?.message,
    scores: [[run.kills.length, 'Pods deleted'], [startedAt ? `${secs((openAt ?? now) - startedAt)}s` : '0s', 'Shop was down', !!startedAt], [`$${run.sales}`, 'Sales you lost', run.sales > 0]],
    totals: { stopped: run.kills.length, back: run.kills.filter((k) => k.readyAt).length },
    lost: run.lost,
    down,
    recovered: back,
    done: back,
    cta: 'Why did two pods not help?',
    nudge: 'Think about how many pods were left after the command.',
    events,
    pages: startedAt && [
      {
        heading: 'No pod was left',
        body: (
          <>
            <Guess guess={prediction} right="blip" what={openAt ? `Your shop went down for ${secs(openAt - startedAt)} seconds.` : 'Your shop went down.'} />
            <Timeline rows={[
              ['0s', <>Both pods were deleted</>],
              made && [since(made), <>Kubernetes made two new pods</>],
              running && [since(running), <>A new pod was <Strong>running</Strong></>],
              openAt && [since(openAt), <>It was <Strong>ready</Strong>, and your shop opened</>],
            ].filter(Boolean)}><Result {...run} /></Timeline>
            <Text>Two pods can&apos;t help when both stop together.</Text>
          </>
        ),
        next: 'Could Kubernetes have stopped me?',
      },
      {
        heading: 'Kubernetes did what you asked',
        body: (
          <>
            <Tiles items={[['You empty a computer', 'It can wait', 'Until another pod is ready'], ['You delete the pods', 'It doesn\'t wait', 'They go at once']]} />
            <Text>You can give Kubernetes a rule: always keep one pod running. It&apos;s called a <Strong>PodDisruptionBudget</Strong>.</Text>
            <Text>The rule works when you empty a computer. It doesn&apos;t stop anyone from deleting pods.</Text>
          </>
        ),
      },
    ],
  };
}
