/** How each simulation is triggered, confirmed and undone. Lesson text lives in simulations.js. */
const wait = 'Requests keep flowing to the other replica.';

export const ACTIONS = {
  // Lessons 1 and 2 run in the coffee shop (components/lesson), which has its own words.
  'kill-pod': { path: '/simulate/kill-pod' },
  'drain-node': { path: '/simulate/drain-node', timeout: 45000 }, // waits for PodDisruptionBudgets
  'cpu-stress': {
    path: '/simulate/cpu-stress',
    body: { durationSeconds: 60 },
    button: 'Start CPU Stress (60s)',
    confirm: `One backend pod will burn CPU for 60 seconds and be throttled at its 200m limit. It stays alive, just slower. ${wait}`,
    done: (d) => ['CPU stress started', `${d.podName} is being throttled for 60 seconds.`],
  },
  'memory-stress': {
    path: '/simulate/memory-stress',
    button: 'Start Memory Stress',
    targetsBackend: true,
    confirm: `One backend container will allocate memory until the kernel kills it (exit code 137). The kubelet then restarts it in the same pod. ${wait}`,
    done: (d) => ['Memory stress started', `${d.podName} will be OOMKilled in a few seconds.`],
  },
  'db-failure': {
    path: '/simulate/db-failure',
    button: 'Simulate DB Failure',
    confirm: 'Postgres will be scaled to 0, and every app request will fail until you restore it. The data stays on its volume.',
    done: () => ['Postgres scaled to 0', 'Note the counter in Live Traffic, then restore the database.'],
  },
  'kill-all-pods': {
    path: '/simulate/kill-all-pods',
    button: 'Kill All Backend Pods',
    confirm: 'Both backend replicas will be deleted at once. Requests will fail for roughly 10–20 seconds, until a replacement is Ready.',
    done: (d) => [`${d.killed.length} backend pods killed`, 'Every request fails until a replacement is Ready.'],
  },
  'fail-readiness': {
    path: '/simulate/fail-readiness',
    body: { durationSeconds: 120 },
    button: 'Fail Readiness Probe (120s)',
    confirm: `One backend pod will fail its readiness probe for 120 seconds. It keeps running, but the Service stops sending it traffic after three failed checks (about 15 seconds). ${wait}`,
    done: (d) => [`${d.podName} is failing its readiness probe`, 'It leaves the Service in about 15 seconds.'],
  },
};
