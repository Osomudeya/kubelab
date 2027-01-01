import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../src/App';
import api from '../src/services/api';
import { LESSONS, PATH } from '../src/data/lessons';
import { SIM_ORDER } from '../src/data/simulations';
import { saveCompleted, saveTotals } from '../src/lib/progress';

const open = async (hash = '') => {
  window.location.hash = hash;
  await act(async () => { render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>); });
};
const click = async (name) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); await new Promise((r) => { setTimeout(r, 20); }); }); };

beforeEach(() => {
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { mock: true, nodes: [], pods: [], events: [] } } });
  vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { pod: 'p', hits: 1 } } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); window.location.hash = ''; });

it('lists every lesson in the order it is taught', () => {
  expect(PATH.map((l) => l.id)).toEqual(SIM_ORDER);
  PATH.slice(0, -1).forEach((l) => expect([l.line, l.learned, l.then].every(Boolean), l.id).toBe(true)); // no gap in the story
});

it('opens on the shop, not the dashboard, and starts lesson 1 in one click', async () => {
  await open();
  expect(screen.getByRole('heading', { name: 'This is your shop.' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBe(null);
  expect(screen.queryByText('Cluster Map')).toBe(null);
  await click('Start lesson 1: Kill a pod');
  expect(window.location.hash).toBe('#lesson/kill-pod');
  expect(screen.getByText(LESSONS['kill-pod'].title)).toBeTruthy();
  await click('All lessons');
  expect(screen.getByRole('heading', { name: 'This is your shop.' })).toBeTruthy();
});

it('sells a real coffee', async () => {
  await open();
  const before = api.post.mock.calls.length;
  await click('Buy Latte');
  expect(api.post.mock.calls.length).toBeGreaterThan(before);
  expect(api.post.mock.calls.at(-1)[0]).toBe('/app/request');
});

it('remembers where you were', async () => {
  saveCompleted(new Set(['kill-pod']));
  await open();
  expect(screen.getByRole('button', { name: 'Lesson 1: Kill a pod, done' })).toBeTruthy();
  await click('Start lesson 2: Empty a computer');
  expect(window.location.hash).toBe('#lesson/drain-node');
});

it('shows one lesson at a time, and opens every one of them in the coffee shop', async () => {
  for (const [i, { id, title }] of PATH.entries()) {
    await open();
    await click(`Lesson ${i + 1}: ${title}`);
    await click(`Start lesson ${i + 1}: ${title}`);
    expect(window.location.hash).toBe(`#lesson/${id}`);
    expect(screen.getByRole('heading', { name: LESSONS[id].title })).toBeTruthy();
    cleanup();
  }
  await open();
  await click('Open the full lab');
  expect(window.location.hash).toBe('#lab');
});

it('leads back to lesson 5 when the database was left off', async () => {
  api.get.mockResolvedValue({ data: { data: { mock: true, nodes: [{ name: 'w1' }], pods: [], events: [], database: { desiredReplicas: 0 } } } });
  api.post.mockRejectedValue(Object.assign(new Error('down'), { status: 503 }));
  await open();
  await click('Start lesson 5: Turn off the database');
  expect(window.location.hash).toBe('#lesson/db-failure');
});

it('says so when the shop is still down', async () => {
  api.post.mockRejectedValue(Object.assign(new Error('down'), { status: 503 }));
  await open();
  expect(screen.getByRole('heading', { name: 'Your shop is down.' })).toBeTruthy();
});

it('shows what each overview number counts, in a terminal', async () => {
  const pod = (name, ready) => ({ name, status: 'Running', actualStatus: 'running', ready, nodeName: 'worker-1', containers: [{ ready }] });
  const cluster = { mock: true, events: [], nodes: [{ name: 'worker-1', role: 'worker', status: 'True' }], pods: [pod('backend-6d4f8b9c7-aaaaa', true), pod('backend-6d4f8b9c7-bbbbb', false)] };
  api.get.mockResolvedValue({ data: { data: cluster } });
  localStorage.setItem('kubelab_onboarding_seen', '1');
  await open('#lab');
  await click('Total Pods: 2. Show them');
  const dialog = screen.getByRole('dialog', { name: 'Total Pods: 2' });
  expect(within(dialog).getByText('kubectl get pods -n kubelab -o wide')).toBeTruthy();
  expect(within(dialog).getByText('backend-6d4f8b9c7-aaaaa')).toBeTruthy();
  await click('Issues');
  const issues = screen.getByRole('dialog', { name: 'Issues: 1' });
  expect(within(issues).getByText('0/1')).toBeTruthy();
  expect(within(issues).queryByText('backend-6d4f8b9c7-aaaaa')).toBe(null);
  await click('Close');
  expect(screen.queryByRole('dialog')).toBe(null);
});

it('has one set of lessons: the lab opens lesson 1 in the coffee shop', async () => {
  localStorage.setItem('kubelab_onboarding_seen', '1');
  await open('#lab');
  expect(screen.queryByText(/Failure Simulations/)).toBe(null);
  expect(screen.getAllByText('Start here')).toHaveLength(1);
  await click('Lesson 1: Kill a pod');
  expect(window.location.hash).toBe('#lesson/kill-pod');
});

it('says whether the pods are real', async () => {
  await open();
  expect(screen.getByText(/These pods are not real/)).toBeTruthy();
  cleanup();
  api.get.mockResolvedValue({ data: { data: { mock: false, events: [], nodes: [{ name: 'a' }, { name: 'b' }, { name: 'c' }], pods: [{ name: 'postgres-0', ready: true }] } } });
  await open();
  expect(screen.getByText(/Connected to a real cluster: 3 computers, 1 pods?/)).toBeTruthy();
  expect(screen.queryByText(/not real/)).toBe(null);
});

it('celebrates a finished course with what the learner really did, and can be opened again', async () => {
  await open('#finished');
  expect(screen.queryByText('You did it.')).toBe(null); // nothing is finished yet
  cleanup();
  saveCompleted(new Set(SIM_ORDER));
  saveTotals('kill-pod', { stopped: 9, back: 9 });
  saveTotals('kill-pod', { stopped: 3, back: 3 }); // played again
  saveTotals('kill-all-pods', { stopped: 2, back: 2 });
  await open();
  await click('See what you did');
  expect(window.location.hash).toBe('#finished');
  expect(screen.getByText('You did it.')).toBeTruthy();
  expect(screen.getByText('Pods you stopped').parentElement.textContent).toBe('Pods you stopped5');
  expect(within(screen.getByRole('list', { name: 'Lessons you finished' })).getAllByRole('listitem')).toHaveLength(7);
  const paper = screen.getByTestId('confetti');
  await click('Celebrate again');
  expect(screen.getByTestId('confetti')).not.toBe(paper);
  await click('Back to your shop');
  expect(screen.getByText('This is your shop.')).toBeTruthy();
});
