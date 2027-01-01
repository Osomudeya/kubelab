/**
 * Lesson 2, live: close a computer and the shop survives. Reopen it and no pod goes back, so closing the
 * other computer takes both pods and the only database. See LessonScreen for what it returns.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ACTIONS } from '../../data/actions';
import { countOrder, drainHeadline, drainView, dropRound, isDaemon, appOf, lastRound, newDrainRun, runningAgain, startRound, totals, trackDrain } from '../../lib/drainRun';
import { sound } from '../../lib/sound';
import api from '../../services/api';
import DrainStage from './DrainStage';
import { useRunEvents } from './EventStream';
import { Closing, Swap, TryTheRule } from './DrainPictures';
import { Guess, Strong, Text } from './parts';

const aboutDrain = (object) => !isDaemon(appOf(object));
const SENT = [0, 502, 503, 504]; // the reply got lost, often because the pod sending it was evicted too

/** Three screens of pictures, all from the learner's own run: what happened, why it hurt, how to stop it. */
function explain({ run, view, labelOf, prediction }) {
  const name = (pod) => run.names[pod] ?? 'A new pod';
  const [first, second] = run.rounds;
  const swap = first.swaps.find((s) => s.app === 'backend') ?? {};
  const shopPods = (round) => round.before.filter((p) => p.app === 'backend').map((p) => name(p.name));
  const others = (round) => round.known.map((key) => key.split('|')[0]).filter((pod) => appOf(pod) === 'backend').map(name)
    .filter((label) => !shopPods(round).includes(label));
  const hurt = second ?? null;
  const next = view.together;
  // Two computers per picture: the one that closed, and the other. Drawn in the same order as on the stage.
  const picture = (node, here, there) => {
    const other = view.machines.find((m) => m.name !== node);
    return [{ name: node, label: labelOf(node), closed: true, pods: here }, { name: other?.name, label: other?.label ?? 'The other one', closed: false, pods: there }]
      .sort((a, b) => a.label.localeCompare(b.label));
  };
  const closings = [{ title: `First, you emptied ${labelOf(first.node)}`, computers: picture(first.node, shopPods(first), others(first)), left: others(first).length > 0, lost: first.sales }];
  if (hurt) closings.push({ title: `Then you emptied ${labelOf(hurt.node)}`, computers: picture(hurt.node, shopPods(hurt), others(hurt)), left: others(hurt).length > 0, lost: hurt.sales });
  else if (next) closings.push({ title: `If you empty ${next.label} now`, computers: picture(next.name, next.pods.filter((p) => p.app === 'backend').map((p) => p.label), []), left: false, lost: null });

  return [
    {
      heading: `${name(swap.from)} didn't move`,
      body: (
        <>
          <Guess guess={prediction} right={first.sales ? 'blip' : 'nothing'} what={first.sales ? 'Your shop went down for a few seconds.' : 'Your shop stayed open.'} why={first.sales ? 'No other pod was ready.' : 'The pod on the other computer took the orders.'} />
          <Swap from={{ label: name(swap.from), on: labelOf(first.node) }} to={{ label: name(swap.to), on: swap.node ? labelOf(swap.node) : 'The other computer' }} />
          <Text>Kubernetes never moves a pod. It shuts the old pod down and starts a <Strong>new pod</Strong> on another computer.</Text>
          <p className="text-sm text-gray-600">Kubernetes calls a computer a <Strong>node</Strong>, and emptying it a <Strong>drain</Strong>.</p>
        </>
      ),
      next: hurt?.sales ? 'So why did my shop go down?' : 'So is my shop safe now?',
    },
    {
      heading: closings[1] && !closings[1].left ? (hurt ? 'No pod was left' : 'Not safe yet') : 'A pod was always left',
      body: (
        <>
          <div className="grid gap-2.5">{closings.map((c, i) => <Closing key={c.title} {...c} delay={i * 1200} />)}</div>
          <Text>{closings[1] && !closings[1].left ? <>Both pods {hurt ? 'were' : 'are'} on <Strong>one computer</Strong>.</> : 'Emptying one computer never took both pods.'}</Text>
        </>
      ),
      next: 'How do I stop that?',
    },
    {
      heading: 'Keep the pods apart',
      body: (
        <>
          <TryTheRule />
          <Text>You can give Kubernetes this rule. It&apos;s called a <Strong>spread rule</Strong>.</Text>
          <p className="text-sm text-gray-600">Your database still has only one pod. Lesson 5 is about that.</p>
        </>
      ),
    },
  ];
}

export default function useDrain({ cluster, traffic, live, now, tick, prediction }) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState(newDrainRun);
  const { samples } = traffic;
  const last = samples[samples.length - 1];

  useEffect(() => { setRun((r) => trackDrain(r, cluster, Date.now(), live)); }, [cluster, live, run.rounds.length]);
  useEffect(() => { if (live) setRun((r) => samples.reduce(countOrder, r)); }, [live, samples]);

  const action = useMutation({
    mutationFn: ({ kind, node, pod }) => {
      if (kind === 'spread') return api.post(ACTIONS['kill-pod'].path, { podName: pod });
      if (kind === 'open') return api.post('/simulate/uncordon-node', { nodeName: node });
      return api.post(ACTIONS['drain-node'].path, { nodeName: node }, { timeout: ACTIONS['drain-node'].timeout });
    },
    onMutate: ({ kind, node }) => {
      tick();
      if (kind === 'drain') setRun((r) => startRound(r, node, cluster, Date.now()));
      if (kind === 'spread') setRun((r) => ({ ...r, spreadTried: true }));
    },
    onError: (err, { kind }) => { if (kind === 'drain' && !SENT.includes(err.status)) setRun(dropRound); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['clusterStatus'] }),
  });

  const view = drainView(run, cluster, now, last);
  const says = drainHeadline(view, run, now);
  const { phase, round, target, labelOf } = view;
  const down = live && view.down;
  const sum = totals(run);
  const events = useRunEvents(run.rounds.length > 0, aboutDrain);
  const settled = run.rounds.filter((r) => r.settledAt).length;

  useEffect(() => { if (run.rounds.length) sound.drain(); }, [run.rounds.length]);
  useEffect(() => { if (settled) sound.alive(); }, [settled]);
  useEffect(() => { if (view.stopped) sound.stop(); }, [view.stopped]);

  const onAction = ({ kind, node, pod }) => {
    sound.unlock();
    if (kind === 'open') sound.tap();
    if (kind === 'spread') sound.kill();
    action.mutate({ kind, node, pod });
  };

  const noAnswer = down && last?.status === 0;
  const pages = run.rounds.length > 0 && explain({ run, view, labelOf, prediction });

  return {
    Stage: DrainStage,
    stage: { says, view, names: run.names, busy: action.isPending, onAction: live ? onAction : undefined },
    started: run.rounds.length > 0,
    waitingSince: round && !round.settledAt ? round.startedAt : null,
    hint: noAnswer ? 'No answer at all. If you use a port-forward, it stopped with its pod. Run it again.' : says.hint,
    problem: action.error && !SENT.includes(action.error.status) ? action.error.message : null,
    scores: [[sum.evicted, 'Pods shut down'], [runningAgain(run, cluster), 'Replaced'], [`$${sum.sales}`, 'Sales you lost', sum.sales > 0]],
    totals: { stopped: sum.evicted, back: runningAgain(run, cluster) },
    lost: sum.lost,
    down,
    recovered: !!lastRound(run)?.settledAt,
    done: phase === 'done',
    skip: phase === 'reopened' && 'Skip round two',
    cta: 'Show me why',
    nudge: 'Think about where the two pods were the second time.',
    events,
    node: (phase === 'together' ? view.safest : target)?.label ?? 'Computer 1',
    pages,
  };
}
