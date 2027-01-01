import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { countRequest, eventKey, headline, HOLD_MS, newRun, recordKill, runEvents, seatViews, trackRun } from '../src/lib/lessonRun';
import { loadCompleted } from '../src/lib/progress';
import { SIMULATIONS } from '../src/data/simulations';
import LessonScreen from '../src/components/lesson/LessonScreen';
import api from '../src/services/api';
import { sound } from '../src/lib/sound';

const [A, B, C, D] = ['aaaaa', 'bbbbb', 'ccccc', 'ddddd'].map((id) => `backend-6d4f8b9c7-${id}`);
const pod = (name, ready = true, actualStatus = 'running') => ({ name, status: 'Running', actualStatus, ready });
const cluster = (...pods) => ({ mock: true, nodes: [{ name: 'w1' }], pods });
const sample = (at, ok = true) => ({ at, ok, ms: 10, pod: B, reason: ok ? undefined : 'No backend pod available' });
const start = trackRun(newRun(), cluster(pod(B), pod(A)), 0, false);

describe('following the kills', () => {
  const states = (run, data, now) => seatViews(run, data, now).map((s) => [s.name, s.state]);
  const say = (run, data, now) => headline(seatViews(run, data, now), run, now);

  it('puts the replacement in the seat of the pod it replaces, and says so', () => {
    let run = recordKill(start, A, 1000);
    const gone = cluster(pod(A, false, 'terminating'), pod(B));
    expect(trackRun(run, gone, 1500, true)).toBe(run);
    expect(states(run, gone, 1500)).toEqual([[A, 'dead'], [B, 'ready']]);

    const starting = cluster(pod(B), pod(C, false));
    run = trackRun(run, starting, 1600, true);
    expect(states(run, starting, 1700)[0]).toEqual([A, 'dead']); // held on screen for a moment
    expect(say(run, starting, 1700).title).toBe('You killed Pod A.');
    expect(states(run, starting, 1000 + HOLD_MS)[0]).toEqual([C, 'starting']);
    expect(say(run, starting, 5000).title).toBe('Kubernetes noticed.');

    const back = cluster(pod(B), pod(C));
    run = trackRun(run, back, 11000, true);
    expect(run.kills[0]).toMatchObject({ replacement: C, createdAt: 1600, readyAt: 11000 });
    expect(say(run, back, 11000)).toMatchObject({ title: 'It\'s back.', sub: '10 seconds, and you didn\'t touch a thing. Your shop stayed open.' });
    expect(trackRun(run, back, 12000, true)).toBe(run);
  });

  it('shows an outage when both are killed, and the recovery', () => {
    let run = recordKill(recordKill(start, A, 1000), B, 2000);
    const down = cluster(pod(C, false), pod(D, false));
    run = trackRun(run, down, 2100, true);
    expect(say(run, down, 7000)).toMatchObject({ title: 'Your shop is down.', tone: 'bad' });
    run = countRequest(run, sample(6000, false));
    const half = cluster(pod(C), pod(D, false));
    run = trackRun(run, half, 11000, true);
    expect(say(run, half, 11000).title).toBe('Your shop is open again.');
    const back = cluster(pod(C), pod(D));
    run = trackRun(run, back, 12000, true);
    expect(say(run, back, 12000)).toMatchObject({ title: 'Back again.', sub: '10 seconds, and you didn\'t touch a thing. It cost you $5 in sales.' });
  });

  it('uses the times Kubernetes recorded, when the page could not see the cluster for a while', () => {
    const at = (ms) => new Date(ms).toISOString();
    const seen = { ...pod(C), createdAt: at(1000), startedAt: at(3000) };
    const run = trackRun(recordKill(start, A, 1200), cluster(pod(B), seen), 14000, true);
    expect(run.kills[0]).toMatchObject({ createdAt: 1200, runningAt: 3000, readyAt: 14000 });
    // A clock that runs far ahead or behind is not believed.
    const odd = { ...seen, createdAt: at(-90000), startedAt: at(99000) };
    expect(trackRun(recordKill(start, A, 1200), cluster(pod(B), odd), 14000, true).kills[0]).toMatchObject({ createdAt: 14000, runningAt: 14000 });
  });

  it('notices a pod deleted from the learner\'s own terminal, and never counts a kill twice', () => {
    const run = trackRun(start, cluster(pod(B), pod(C, false)), 1000, true);
    expect(run.kills).toHaveLength(1);
    expect(run.seats).toEqual([C, B]);
    expect(recordKill(run, A, 1200)).toBe(run);
  });

  it('counts each request since the first kill once', () => {
    expect(countRequest(start, sample(500))).toBe(start);
    let run = recordKill(start, A, 1000);
    [sample(900), sample(1500), sample(1500), sample(2500, false)].forEach((s) => { run = countRequest(run, s); });
    expect(run).toMatchObject({ served: 1, lost: 1, sales: 3 });
  });

  it('logs only the events this run caused, in the order they happened', () => {
    const ev = (reason, object, second) => ({ reason, object, timestamp: `2027-01-01T00:00:0${second}Z`, count: 1 });
    const old = ev('Started', A, 0);
    const list = [ev('Started', C, 2), ev('Scheduled', C, 1), ev('SuccessfulCreate', 'backend-6d4f8b9c7', 1), ev('Killing', A, 1), ev('Killing', 'grafana-1', 1), old];
    expect(runEvents(list, new Set([eventKey(old)])).map((e) => e.reason)).toEqual(['Killing', 'SuccessfulCreate', 'Scheduled', 'Started']);
  });
});

describe('the lesson', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
  const setup = () => {
    window.scrollTo = () => {};
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { events: [] } } });
    const client = new QueryClient();
    return (data, samples = [], send = async () => null) => (
      <QueryClientProvider client={client}>
        <LessonScreen simId="kill-pod" cluster={data} traffic={{ samples, send }} onExit={() => {}} />
      </QueryClientProvider>
    );
  };

  it('goes from prediction, through a kill, to a completed lesson', async () => {
    const ui = setup();
    const [smash, chime] = [vi.spyOn(sound, 'kill'), vi.spyOn(sound, 'alive')];
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { podName: A } } });
    const { rerender } = render(ui(cluster(pod(A), pod(B))));
    fireEvent.click(screen.getByText('It goes down for a few seconds'));
    fireEvent.click(screen.getByRole('button', { name: 'Kill this pod: Pod A' }));
    await screen.findByText('You killed Pod A.');
    expect([smash.mock.calls.length, chime.mock.calls.length]).toEqual([1, 0]);
    expect(post).toHaveBeenCalledWith('/simulate/kill-pod', { podName: A });
    expect(screen.getByText('Why does it come back?').disabled).toBe(true);

    rerender(ui(cluster(pod(B), pod(C)), [sample(Date.now() + 5)]));
    await screen.findByText('It\'s back.', {}, { timeout: HOLD_MS + 1500 });
    expect(screen.getByText('Round two: kill both pods, one right after the other.')).toBeTruthy();
    expect([smash.mock.calls.length, chime.mock.calls.length]).toEqual([1, 1]);
    expect(screen.getByRole('button', { name: 'Kill it: Pod C' })).toBeTruthy();
    fireEvent.click(screen.getByText('Skip round two'));
    expect(screen.getByText(/Your guess was wrong/)).toBeTruthy();
    expect(screen.getByText(/You said "It goes down for a few seconds"\. Your shop stayed open/)).toBeTruthy();
    expect(screen.getByText(/You killed 1. Kubernetes brought back 1/)).toBeTruthy();
    expect(screen.getByText(/0 of 1 orders failed/)).toBeTruthy();

    fireEvent.click(screen.getByText('Why did it make a new pod?'));
    expect(screen.getByText('k8s/base/backend.yaml')).toBeTruthy();
    expect(screen.getAllByText('replicas: 2')).toHaveLength(2); // in the file, and in the sentence about it
    fireEvent.click(screen.getByText('Who keeps count?'));

    // The control plane is one button away, one card at a time, and closes back to the lesson.
    fireEvent.click(screen.getByText('Look inside the control plane'));
    expect(screen.getByRole('dialog').textContent).toMatch(/Your kill is only a request/);
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Traffic stops first')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBe(null);

    fireEvent.click(screen.getByText(/Check I've got it/));
    const { quiz } = SIMULATIONS['kill-pod'];
    fireEvent.click(screen.getByText(quiz.options.find((_, i) => i !== quiz.correct)));
    expect(loadCompleted(['kill-pod']).size).toBe(0);
    fireEvent.click(screen.getByText(quiz.options[quiz.correct]));
    expect(loadCompleted(['kill-pod']).has('kill-pod')).toBe(true);
    expect(screen.getByText(/What if one of the computers needs repairs/)).toBeTruthy(); // the ending opens the next incident
    expect(screen.getByRole('button', { name: 'Lesson 2: Empty a computer' })).toBeTruthy();
  });

  it('makes round two an outage: both pods down, sales lost, then the way forward', async () => {
    const ui = setup();
    vi.spyOn(api, 'post').mockImplementation((_path, { podName }) => Promise.resolve({ data: { data: { podName } } }));
    const { rerender } = render(ui(cluster(pod(A), pod(B))));
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Kill this pod: Pod A' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kill this one too: Pod B' }));
    await screen.findByText('Your shop is down.');
    const at = Date.now();
    const failed = [1, 2, 3].map((i) => ({ ...sample(at + i, false), status: 502, item: { name: 'Latte', price: 5 } }));
    const send = vi.fn(async () => failed[2]);
    rerender(ui(cluster(pod(C, false), pod(D, false)), failed, send));
    expect(screen.getByText('502 Bad Gateway')).toBeTruthy();
    expect(screen.getByText('Why is the shop down?!')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Buy/ })).toBe(null);
    fireEvent.click(screen.getByRole('button', { name: 'Reload the shop' }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Why does it come back?').disabled).toBe(true);
    rerender(ui(cluster(pod(C), pod(D)), [...failed, sample(at + 5000)]));
    await waitFor(() => expect(screen.getByText('Why does it come back?').disabled).toBe(false), { timeout: HOLD_MS + 1500 });
    fireEvent.click(screen.getByText('Why does it come back?'));
    expect(screen.getByText('3 of 4 orders failed. That cost you $15 in sales.')).toBeTruthy();
  });

  it('lets the learner buy, with a real request', async () => {
    const send = vi.fn(async () => ({ ...sample(1), hits: 42 }));
    render(setup()(cluster(pod(A), pod(B)), [sample(1)], send));
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Buy Latte' }));
    expect(screen.getByText('Paying…')).toBeTruthy();
    expect(await screen.findByText('Order #42', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getAllByText('$5.00')).toHaveLength(2); // the item, and what was paid
    expect(screen.getByText('Served by').textContent).toMatch(/Pod B/);
    expect(send).toHaveBeenCalledWith({ name: 'Latte', price: 5 });
  });

  it('fails the payment when the request fails', async () => {
    const send = vi.fn(async () => ({ ...sample(1, false), status: 502 }));
    render(setup()(cluster(pod(A), pod(B)), [sample(1)], send));
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Buy Croissant' }));
    expect(await screen.findByText(/Payment failed/, {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.queryByText('Enjoy!')).toBe(null);
  });

  it('can be muted, and remembers it', () => {
    render(setup()(cluster(pod(A), pod(B))));
    fireEvent.click(screen.getByText('It stays open'));
    const button = screen.getByRole('button', { name: 'Mute sounds' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('kubelab_muted')).toBe('1');
    fireEvent.click(button);
    expect(sound.isMuted()).toBe(false);
  });

  it('shows the reason when a kill fails, and lets you try again', async () => {
    const ui = setup();
    vi.spyOn(api, 'post').mockRejectedValue(new Error('Permission denied by Kubernetes'));
    render(ui(cluster(pod(A), pod(B))));
    fireEvent.click(screen.getByText('It stays open'));
    fireEvent.click(screen.getByRole('button', { name: 'Kill this pod: Pod B' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Permission denied/);
    expect(screen.getByRole('button', { name: 'Kill this pod: Pod B' }).disabled).toBe(false);
  });
});
