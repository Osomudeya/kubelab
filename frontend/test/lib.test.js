import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cordonedWorker, isDatabaseDown, newerStatus, problemPods, splitPodName } from '../src/lib/cluster';
import { preflight } from '../src/lib/preflight';
import { shuffle } from '../src/lib/shuffle';
import { addSample, summarise, WINDOW } from '../src/lib/traffic';
import { toApiError } from '../src/services/api';
import { SIMULATIONS, SIM_ORDER } from '../src/data/simulations';
import { ACTIONS } from '../src/data/actions';
import { FILES } from '../src/data/lessons';
import { SYMPTOMS } from '../src/data/symptoms';

const pod = (name, extra) => ({ name, status: 'Running', actualStatus: 'running', ready: true, ...extra });
const node = (name, extra) => ({ name, role: 'worker', status: 'True', unschedulable: false, ...extra });
const healthy = {
  nodes: [node('w1'), node('w2')],
  pods: [pod('backend-6d4f8b9c7-aaaaa'), pod('backend-6d4f8b9c7-bbbbb'), pod('postgres-0')],
  database: { desiredReplicas: 1, readyReplicas: 1 },
};

describe('two backend pods, each with its own short memory of the cluster', () => {
  const at = (version) => ({ data: { version } });
  it('skips an answer that is older than the last one', () => {
    expect(newerStatus(at('905'), at('899'), 1000)).toEqual(at('905'));
    expect(newerStatus(at('905'), at('911'), 1000)).toEqual(at('911'));
    expect(newerStatus(null, at('899'), 1000)).toEqual(at('899'));
  });
  it('accepts a lower number later, because the cluster may have been rebuilt', () => {
    expect(newerStatus(at('905'), at('12'), 11000)).toEqual(at('12'));
  });
  it('still works with a backend that sends no version', () => {
    expect(newerStatus(at('905'), { data: {} }, 1000)).toEqual({ data: {} });
  });
});

describe('cluster state survives a page reload, because it is read from the cluster', () => {
  it('finds the cordoned worker', () => {
    expect(cordonedWorker(healthy)).toBe(null);
    expect(cordonedWorker({ ...healthy, nodes: [node('w1'), node('w2', { unschedulable: true })] })).toBe('w2');
  });
  it('knows when the database is scaled to 0', () => {
    expect(isDatabaseDown(undefined)).toBe(null);
    expect(isDatabaseDown(healthy)).toBe(false);
    expect(isDatabaseDown({ ...healthy, database: { desiredReplicas: 0 } })).toBe(true);
  });
});

describe('pods', () => {
  it('shows the part of the name that changes on replacement', () => {
    expect(splitPodName('backend-6d4f8b9c7-xk2qp')).toEqual({ app: 'backend', id: 'xk2qp' });
    expect(splitPodName('kube-state-metrics-5b8f7c6d4-abcde')).toEqual({ app: 'kube-state-metrics', id: 'abcde' });
    expect(splitPodName('backend-f645b75-5zx97')).toEqual({ app: 'backend', id: '5zx97' }); // Kubernetes really made this one
    expect(splitPodName('node-exporter-abc12')).toEqual({ app: 'node-exporter', id: 'abc12' });
    expect(splitPodName('postgres-0')).toEqual({ app: 'postgres-0', id: null });
  });
  it('counts crash loops and running-but-not-ready pods as problems', () => {
    const pods = [pod('a'), pod('b', { ready: false }), pod('c', { actualStatus: 'crashloopbackoff', ready: false }), pod('d', { actualStatus: 'terminating', ready: false })];
    expect(problemPods({ pods }).map((p) => p.name)).toEqual(['b', 'c']);
  });
});

describe('preflight', () => {
  it('allows every simulation on a healthy cluster', () => {
    SIM_ORDER.forEach((id) => expect(preflight(id, healthy), id).toMatchObject({ ok: true }));
  });
  it('blocks a kill while one replica is not Ready', () => {
    const data = { ...healthy, pods: [healthy.pods[0], pod('backend-6d4f8b9c7-bbbbb', { ready: false })] };
    expect(preflight('kill-pod', data).ok).toBe(false);
  });
});

describe('traffic summary', () => {
  it('reports failures, serving pods and the counter', () => {
    const s = summarise([
      { at: 1, ok: true, ms: 10, pod: 'a', hits: 5 },
      { at: 2, ok: true, ms: 400, pod: 'b', hits: 6 },
      { at: 3, ok: false, ms: 3, reason: 'Database unavailable' },
    ]);
    expect(s).toMatchObject({ successRate: 67, slowest: 400, pods: ['a', 'b'], hits: 6, failing: 'Database unavailable', failed: 1 });
  });
  it('keeps one window of samples', () => {
    let samples = [];
    for (let i = 0; i < WINDOW + 5; i++) samples = addSample(samples, { at: i });
    expect(samples).toHaveLength(WINDOW);
    expect(samples[0].at).toBe(5);
  });
});

describe('API errors', () => {
  it('keeps the specific message the server sent', () => {
    const err = toApiError({ response: { status: 409, data: { error: 'Simulation already running: cpu-stress.' } } });
    expect(err.message).toBe('Simulation already running: cpu-stress.');
    expect(err.status).toBe(409);
  });
  it('explains timeouts, lost connections and an nginx error page', () => {
    expect(toApiError({ code: 'ECONNABORTED' }).message).toMatch(/too long/);
    expect(toApiError({}).message).toMatch(/port-forward/);
    expect(toApiError({ response: { status: 502, data: '<html>' } }).message).toMatch(/No backend pod/);
  });
});

describe('lesson data', () => {
  it('has an action, a valid quiz and a deep dive for every simulation', () => {
    SIM_ORDER.forEach((id) => {
      const sim = SIMULATIONS[id];
      expect(ACTIONS[id]?.path, id).toMatch(/^\/simulate\//);
      expect(sim.quiz.options[sim.quiz.correct], id).toBeTruthy();
      expect(new Set(sim.quiz.options).size, id).toBe(sim.quiz.options.length);
      expect(sim.deepDive.anatomy.length, id).toBeGreaterThan(0);
    });
    SYMPTOMS.forEach((s) => expect(SIMULATIONS[s.simId], s.id).toBeTruthy());
  });
  it('shuffle keeps every option and does not change the original', () => {
    const original = [0, 1, 2, 3];
    expect([...shuffle(original, () => 0)].sort()).toEqual(original);
    expect(shuffle(original, () => 0)).not.toEqual(original);
    expect(original).toEqual([0, 1, 2, 3]);
  });
});

it('shows the learner the same lines as the real YAML files', () => {
  for (const { file, lines } of Object.values(FILES)) {
    const real = readFileSync(`../${file}`, 'utf8').split('\n');
    for (const [number, text] of lines) expect(real[number - 1].replace(/\s+#.*$/, ''), `${file}:${number}`).toBe(text);
  }
});
