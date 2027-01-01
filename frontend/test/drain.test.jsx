import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { countOrder, drainHeadline, drainView, EMPTY_MS, machinesOf, newDrainRun, REOPEN_MS, runningAgain, startRound, STOP_MS, totals, trackDrain } from '../src/lib/drainRun';
import LessonScreen from '../src/components/lesson/LessonScreen';
import api from '../src/services/api';

const HASH = { backend: '6d4f8b9c7', frontend: '7c9d5f6b8', grafana: '66c4d5b7f' };
const pod = (app, id, nodeName, state = 'ready', createdAt = '1') => ({
  name: HASH[app] ? `${app}-${HASH[app]}-${id}` : `${app}-${id}`, nodeName, createdAt,
  status: 'Running', actualStatus: state === 'leaving' ? 'terminating' : 'running', ready: state === 'ready',
});
const monitors = [pod('node-exporter', 'mmmm1', 'w1'), pod('node-exporter', 'mmmm2', 'w2')];
const cluster = (closed, ...pods) => ({
  mock: true,
  nodes: [{ name: 'cp', role: 'control-plane' }, ...['w1', 'w2'].map((name) => ({ name, role: 'worker', unschedulable: closed === name }))],
  pods: [...pods, ...monitors],
});
const db = (node = 'w2', state, at) => pod('postgres', '0', node, state, at);
const A = pod('backend', 'aaaaa', 'w1');
const B = pod('backend', 'bbbbb', 'w2');
const C = (state) => pod('backend', 'ccccc', 'w2', state, '2');
const order = (at, ok = true) => ({ at, ok, ms: 9, pod: B.name, status: ok ? undefined : 502, item: { name: 'Latte', price: 5 } });

const steady = cluster(null, A, B, db());
const emptying = cluster('w1', pod('backend', 'aaaaa', 'w1', 'leaving'), B, C('starting'), db());
const emptied = cluster('w1', B, C(), db());
const reopened = cluster(null, B, C(), db());
const outage = cluster('w2', pod('backend', 'ddddd', 'w1', 'starting', '3'), pod('backend', 'eeeee', 'w1', 'starting', '3'), db(undefined, 'starting', '3'));
const recovered = cluster('w2', pod('backend', 'ddddd', 'w1', 'ready', '3'), pod('backend', 'eeeee', 'w1', 'ready', '3'), db('w1', 'ready', '3'));
const finished = { ...recovered, nodes: steady.nodes };

describe('following a drain', () => {
  const start = trackDrain(newDrainRun(), steady, 0, true);
  const at = (run, data, now, last) => { const view = drainView(run, data, now, last); return { ...view, ...drainHeadline(view, run, now) }; };
  const roundOne = trackDrain(startRound(start, 'w1', steady, 1000), emptied, 11000, true);

  it('draws the workers, and the control plane only when it runs our pods', () => {
    expect(machinesOf(steady).map((m) => m.name)).toEqual(['w1', 'w2']);
    expect(machinesOf(steady)[1].pods.map((p) => p.app)).toEqual(['backend', 'postgres', 'node-exporter']);
    expect(machinesOf(cluster(null, A, pod('frontend', 'fffff', 'cp'))).map((m) => m.name)).toEqual(['cp', 'w1', 'w2']);
  });

  it('starts with the machine whose loss the shop survives', () => {
    expect(at(start, steady, 0)).toMatchObject({ phase: 'ready', title: 'Computer 1 needs repairs.', sub: 'Pod A runs on it. Pod B runs on Computer 2.', action: { kind: 'drain', node: 'w1' } });
    const other = cluster(null, pod('backend', 'aaaaa', 'w1'), B, db('w1'));
    expect(at(start, other, 0).action.node).toBe('w2');
  });

  const tiles = (view) => view.machines.map((m) => m.pods.map((p) => `${p.label} ${p.state}`));

  it('shows the old pod shut down first, and only then the new one under a new name', () => {
    const run = trackDrain(startRound(start, 'w1', steady, 1000), emptying, 1500, true);
    const first = at(run, emptying, 1500);
    expect(first).toMatchObject({ phase: 'leaving', down: false, title: 'Pod A is shutting down.', sub: 'Pod B on Computer 2 keeps your shop open.' });
    expect(tiles(first)).toEqual([['Pod A leaving'], ['Pod B ready', 'Database ready']]); // the new pod exists, but it waits its turn
    const empty = at(run, emptying, 1000 + STOP_MS);
    expect(empty).toMatchObject({ phase: 'emptied', title: 'Computer 1 is empty.', sub: 'Kubernetes now starts a new pod on Computer 2.' });
    expect(tiles(empty)).toEqual([[], ['Pod B ready', 'Database ready']]);
    const fresh = at(run, emptying, 1000 + STOP_MS + EMPTY_MS);
    expect(fresh).toMatchObject({ phase: 'starting', title: 'Pod C is starting.', sub: 'On Computer 2. It replaces Pod A. 5s' });
    expect(tiles(fresh)).toEqual([[], ['Pod B ready', 'Pod C starting', 'Database ready']]);
  });

  it('settles round one only when the shop is whole again', () => {
    const run = startRound(start, 'w1', steady, 1000);
    expect(trackDrain(run, steady, 1100, true)).toBe(run); // a status from before the drain settles nothing
    expect(at(roundOne, emptied, 11000)).toMatchObject({ phase: 'empty', title: 'Your shop stayed open.', action: { kind: 'open', node: 'w1' } });
    expect(roundOne.rounds[0].swaps).toEqual([{ app: 'backend', from: A.name, to: C().name, node: 'w2' }]);
    expect(runningAgain(roundOne, emptied)).toBe(1);
    expect(trackDrain(roundOne, emptied, 12000, true)).toBe(roundOne);
  });

  it('shows that no pod goes back, then why round two is an outage', () => {
    const open = trackDrain(roundOne, reopened, 12000, true);
    expect(at(open, reopened, 12000)).toMatchObject({ phase: 'waiting', action: null, sub: 'Will a pod go back to it?' });
    expect(at(open, reopened, 12000 + REOPEN_MS)).toMatchObject({ phase: 'reopened', title: 'Computer 1 is still empty.', sub: 'Pod B and Pod C are both on Computer 2.', action: { kind: 'drain', node: 'w2' } });
    let run = startRound(open, 'w2', reopened, 20000);
    run = trackDrain(run, outage, 20500, true);
    expect(at(run, outage, 21000)).toMatchObject({ down: true, sub: 'Pod B and Pod C were both on Computer 2.' });
    // All three drain in turn, and a stopped one stays visible until the computer is empty.
    expect(tiles(at(run, outage, 20000 + STOP_MS))[1]).toEqual(['Pod B stopped', 'Pod C leaving', 'Database leaving']);
    expect(at(run, outage, 20000 + 3 * STOP_MS)).toMatchObject({ phase: 'emptied', down: true, title: 'Computer 2 is empty.' });
    expect(at(run, outage, 29000)).toMatchObject({ down: true, sub: 'Pod D and Pod E are starting. 9s' });
    run = countOrder(countOrder(run, order(21000, false)), order(21000, false));
    expect(totals(run)).toMatchObject({ evicted: 3, lost: 1, sales: 5 });
    const noDatabase = cluster('w2', ...recovered.pods.slice(0, 2), db('w1', 'starting', '3'));
    expect(at(run, noDatabase, 31000, order(30500, false)).sub).toBe('The database is still starting. 11s');
    run = trackDrain(run, recovered, 33000, true);
    expect(at(run, recovered, 33000)).toMatchObject({ title: 'Your shop is open again.', sub: 'It was down for 13 seconds. You lost $5.' });
    expect(at(run, finished, 34000)).toMatchObject({ phase: 'done', sub: 'But it would go down again if you empty Computer 1.', hint: 'Pod D and Pod E are both on Computer 1. Computer 2 is empty.' });
  });

  it('offers a way out when the database disk is stuck on the closed machine', () => {
    const run = startRound(trackDrain(roundOne, reopened, 12000, true), 'w2', reopened, 20000);
    const stuck = cluster('w2', ...recovered.pods.slice(0, 2), { ...db(undefined, 'starting', '3'), nodeName: undefined });
    expect(at(run, stuck, 25000).action).toBe(null);
    expect(at(run, stuck, 30000)).toMatchObject({ stuck: true, action: { kind: 'open', node: 'w2' } });
  });

  it('handles a cluster that isn\'t ready to start, and a drain from the learner\'s own terminal', () => {
    expect(at(newDrainRun(), emptied, 0)).toMatchObject({ phase: 'closed', action: { kind: 'open', node: 'w1' } });
    expect(trackDrain(newDrainRun(), emptied, 0, true).rounds).toHaveLength(0); // it was closed before we looked
    expect(at(trackDrain(newDrainRun(), reopened, 0, true), reopened, 0)).toMatchObject({ phase: 'together', sub: 'A running pod can\'t be moved, only replaced.', hint: 'Kill Pod A. Kubernetes usually starts the new pod on Computer 1.', action: { kind: 'spread', node: 'w2', label: 'Kill Pod A', pod: B.name } });
    expect(at({ ...start, spreadTried: true }, reopened, 0).phase).toBe('ready');
    expect(trackDrain(start, emptying, 500, true).rounds[0].before.map((b) => b.name)).toEqual([A.name]);
  });
});

describe('the drain lesson', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
  const setup = (onExit = () => {}) => {
    window.scrollTo = () => {};
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { events: [] } } });
    const client = new QueryClient();
    return (data, samples = []) => (
      <QueryClientProvider client={client}>
        <LessonScreen simId="drain-node" cluster={data} traffic={{ samples, send: async () => null }} onExit={onExit} />
      </QueryClientProvider>
    );
  };

  it('goes through both rounds to a completed lesson', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: {} } });
    const ui = setup();
    const { rerender } = render(ui(steady));
    expect(screen.getByText(/A pod still on Computer \d could be cut off/)).toBeTruthy(); // why it has to be emptied
    expect(screen.getByText(/You're about to empty Computer 1/)).toBeTruthy();
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Empty it: Computer 1' }));
    await waitFor(() => expect(post.mock.calls[0].slice(0, 2)).toEqual(['/simulate/drain-node', { nodeName: 'w1' }]));
    rerender(ui(emptying));
    expect(screen.getByText('Pod A is shutting down.')).toBeTruthy();
    expect(screen.queryByText('Pod C')).toBe(null);
    expect(screen.getByText('Show me why').disabled).toBe(true);
    expect(await screen.findByText('Pod C is starting.', {}, { timeout: STOP_MS + EMPTY_MS + 1500 })).toBeTruthy();
    rerender(ui(emptied));
    expect(screen.getByText('Being repaired')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen: Computer 1' }));
    await waitFor(() => expect(post).toHaveBeenLastCalledWith('/simulate/uncordon-node', { nodeName: 'w1' }));
    rerender(ui(reopened));
    expect(screen.getByText('Will a pod go back to it?')).toBeTruthy();
    expect(await screen.findByText('Computer 1 is still empty.', {}, { timeout: REOPEN_MS + 1500 })).toBeTruthy();
    expect(screen.getByText('Skip round two')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Empty it: Computer 2' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3));
    const failed = order(Date.now() + 5, false);
    rerender(ui(outage, [failed]));
    expect(await screen.findByText('Your shop is down.')).toBeTruthy();
    expect(screen.getByText('502 Bad Gateway')).toBeTruthy();
    const ok = order(failed.at + 9000);
    rerender(ui(recovered, [failed, ok]));
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen: Computer 2' }, { timeout: 3 * STOP_MS + EMPTY_MS + 1500 }));
    rerender(ui(finished, [failed, ok]));
    fireEvent.click(await screen.findByText('Show me why'));

    expect(screen.getByText('Pod A didn\'t move')).toBeTruthy();
    expect(screen.getByText('Your guess was right.')).toBeTruthy(); // about round one, even though round two was an outage
    expect(screen.getByText('Brand new')).toBeTruthy();
    fireEvent.click(screen.getByText('So why did my shop go down?'));
    expect(screen.getByText('One pod was left')).toBeTruthy();
    expect(screen.getAllByText('No pod was left')).toHaveLength(2); // the heading, and the second picture
    expect(screen.getByText('You lost $5')).toBeTruthy();
    fireEvent.click(screen.getByText('How do I stop that?'));
    fireEvent.click(screen.getByRole('button', { name: 'Empty Computer 2' }));
    expect(screen.getByText('Pod A keeps your shop open.')).toBeTruthy();
    fireEvent.click(screen.getByText('Check I\'ve got it'));
    fireEvent.click(screen.getByText('When both pods are on that computer'));
    expect(screen.getByText(/Lesson 3: Overload a pod/)).toBeTruthy();
  }, 25000);

  it('shows why a drain was refused, and lets you try again', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(Object.assign(new Error('Permission denied'), { status: 403 }));
    render(setup()(steady));
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Empty it: Computer 1' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Permission denied');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Empty it: Computer 1' }).disabled).toBe(false));
  });
});
