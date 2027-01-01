/** Lessons 3 to 7, played from start to finish against the same simulated cluster the preview uses. */
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LessonScreen from '../src/components/lesson/LessonScreen';
import { SIMULATIONS } from '../src/data/simulations';
import { PATH, storyOf } from '../src/data/lessons';
import { addSample } from '../src/lib/traffic';
import { loadCompleted, loadTotals, saveCompleted } from '../src/lib/progress';
import api from '../src/services/api';

const { MockCluster } = createRequire(import.meta.url)('../../backend/src/mock/cluster.js');

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-01T10:00:00Z') }); window.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); });

function play(simId) {
  const cluster = new MockCluster();
  const calls = {
    'cpu-stress': (b) => cluster.cpuStress(b.durationSeconds, b.target), 'memory-stress': (b) => cluster.memoryStress(b.target),
    'db-failure': () => cluster.scaleDb(0), 'restore-db': () => cluster.scaleDb(1), 'kill-all-pods': () => cluster.killAllPods(),
    'fail-readiness': (b) => cluster.failReadiness(b.durationSeconds, b.target), 'restore-readiness': () => cluster.restoreReadiness(),
  };
  vi.spyOn(api, 'get').mockImplementation(async () => { cluster.advance(); return { data: { data: { events: [...cluster.events] } } }; });
  vi.spyOn(api, 'post').mockImplementation(async (path, body) => ({ data: { data: calls[path.split('/').pop()](body) } }));
  const client = new QueryClient();
  const onExit = vi.fn();
  const onFinish = vi.fn();
  let samples = [];
  const ui = () => <QueryClientProvider client={client}><LessonScreen simId={simId} cluster={cluster.status()} traffic={{ samples, send: async () => null }} onExit={onExit} onFinish={onFinish} /></QueryClientProvider>;
  const { rerender } = render(ui());
  const second = async (n = 1) => {
    for (let i = 0; i < n; i += 1) {
      const { status, latencyMs, body } = cluster.appRequest();
      samples = addSample(samples, { ok: status === 200, status, pod: body.data?.pod, hits: body.data?.hits, at: Date.now(), ms: latencyMs });
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); rerender(ui()); });
    }
  };
  const click = async (name) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); await vi.advanceTimersByTimeAsync(50); }); };
  /** Two pages of explanation, the quiz, and what comes after. */
  const finish = async (next) => {
    await click(next);
    const { quiz } = SIMULATIONS[simId];
    await click('Check I\'ve got it');
    await click(quiz.options[quiz.correct]);
    expect(loadCompleted([simId]).has(simId)).toBe(true);
    if (storyOf(simId).then && !screen.queryByText('Finish the course')) expect(screen.getByText(storyOf(simId).then)).toBeTruthy();
  };
  return { cluster, second, click, finish, onExit, onFinish };
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const says = (text) => expect(document.body.textContent).toContain(text);

it('lesson 3: the pod you pick gets slow, and never stops', async () => {
  const { second, click, finish, onExit } = play('cpu-stress');
  await second(2);
  await click('It gets slow, but it keeps running');
  await click('Overload it: Pod B');
  await second(4);
  expect(title()).toBe('Pod B has too much work.');
  expect(screen.getByRole('button', { name: 'Why did it get slow?' }).disabled).toBe(true);
  await second(18);
  expect(title()).toBe('Pod B is fast again.');
  await click('Why did it get slow?');
  says('Your guess was right.');
  says('No order failed.');
  await finish('Who decides the limit?');
  await click('Lesson 4: Run out of memory');
  expect(onExit).toHaveBeenCalledWith('memory-stress');
});

it('lesson 4: the pod is stopped and started again, with the same name', async () => {
  const { cluster, second, click, finish } = play('memory-stress');
  const before = cluster.live('backend').map((p) => p.name).sort();
  await second();
  await click('It stops, and Kubernetes makes a new pod');
  await click('Fill its memory: Pod A');
  await second(2);
  expect(title()).toBe('Pod A is filling up.');
  await second(3);
  expect(title()).toBe('Pod A was stopped.');
  await second(4);
  expect(title()).toBe('Kubernetes starts Pod A again.');
  await second(9);
  expect(title()).toBe('Pod A is back.');
  says('Restarts: 1');
  expect(cluster.live('backend').map((p) => p.name).sort()).toEqual(before);
  await click('Why the same name?');
  says('Your guess was wrong');
  await finish('Why not just slow, like before?');
});

it('lesson 5: the shop goes down, and the order numbers continue where they stopped', async () => {
  const { second, click, finish } = play('db-failure');
  await second(3);
  await click('They are all gone');
  await second();
  await click('Turn it off: Database');
  await second(5);
  expect(title()).toBe('Your shop is down.');
  says('503 Service Unavailable');
  await click('Turn it back on: Database');
  await second(4);
  expect(title()).toBe('A new database pod is starting.');
  await second(10);
  expect(title()).toBe('Your orders are still there.');
  const [, last, first] = document.body.textContent.match(/before was #(\d+)\. The next one was #(\d+)/);
  expect(Number(first)).toBe(Number(last) + 1);
  await click('Why are they still there?');
  says('Your guess was wrong');
  await second(2); // the shop keeps selling while they read, and the disk keeps up with it
  const sold = document.body.textContent.match(/Order #(\d+):/)[1];
  expect(screen.getByRole('group', { name: 'Disk' }).textContent).toContain(`#${sold}`);
  await finish('Where does the disk come from?');
});

it('lesson 5 can turn on a database that was left off', async () => {
  const { cluster, second, click } = play('db-failure');
  cluster.scaleDb(0);
  await second(5);
  await click('They are all still there');
  expect(title()).toBe('Your database is off.');
  await click('Turn it back on: Database');
  await second(13);
  expect(title()).toBe('Your orders are saved here.');
  expect(screen.getByRole('button', { name: 'Turn it off: Database' })).toBeTruthy();
});

it('lesson 6: one command takes the shop down until a new pod is ready', async () => {
  const { second, click, finish } = play('kill-all-pods');
  await second();
  await click('It goes down for a few seconds');
  says('kubectl delete pods -n kubelab -l app=backend');
  await click('Run it');
  await second(4);
  expect(title()).toBe('Your shop is down.');
  says('Running, not ready yet');
  await second(9);
  expect(title()).toBe('Back again.');
  await click('Why did two pods not help?');
  says('Your guess was right.');
  expect(document.body.textContent).toMatch(/Your shop went down for 1\d seconds/);
  await finish('Could Kubernetes have stopped me?');
});

it('ends the course on whichever lesson is finished last, and adds up what was stopped', async () => {
  saveCompleted(new Set(PATH.map((l) => l.id).filter((id) => id !== 'kill-all-pods')));
  const { second, click, finish, onFinish, onExit } = play('kill-all-pods');
  await second();
  await click('It goes down for a few seconds');
  await click('Run it');
  await second(20);
  await click('Why did two pods not help?');
  await finish('Could Kubernetes have stopped me?');
  says('That was the last lesson.');
  expect(loadTotals()).toEqual({ stopped: 2, back: 2 });
  await click('Finish the course');
  expect(onFinish).toHaveBeenCalled();
  expect(onExit).not.toHaveBeenCalled();
});

it('lesson 7: a pod that is not ready keeps running without customers, and the story ends', async () => {
  const { cluster, second, click, finish, onExit } = play('fail-readiness');
  await second();
  await click('It keeps running, but it gets no customers');
  await click('Make it say no: Pod A');
  await second(3);
  expect(title()).toBe('Pod A says no.');
  await second(12);
  expect(title()).toBe('Pod A gets no more customers.');
  await second(5);
  await click('Let it say yes: Pod A');
  await second(2);
  expect(title()).toBe('Pod A says yes again.');
  await second(6);
  expect(title()).toBe('Pod A has customers again.');
  expect(cluster.live('backend').every((p) => p.restartCount === 0)).toBe(true);
  await click('Why was it left alone?');
  says('Your guess was right.');
  says('Orders to Pod A0');
  await finish('Where is the question written?');
  says('You skipped a lesson.');
  await click('Back to your shop');
  expect(onExit).toHaveBeenCalledWith(PATH[7]?.id ?? null);
});
