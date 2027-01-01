/** Copy for the focused lesson screen. `predict` texts get the lesson's live state. Quiz, control plane and interview text come from simulations.js. */
// Lessons about the whole shop ask the same question with the same answers. Only the last answer differs.
const answers = (down) => [
  { id: 'nothing', label: 'It stays open' },
  { id: 'blip', label: 'It goes down for a few seconds' },
  { id: 'down', label: down },
];

/** Lines of the real files: [line number, text, lit]. lib.test.js fails if a file changes. */
const BACKEND = 'k8s/base/backend.yaml';
const limits = (...lit) => [[41, '        - name: backend'], [56, '          resources:'], [57, '            limits:'], [58, '              cpu: 200m', lit.includes(58)], [59, '              memory: 256Mi', lit.includes(59)]];
export const FILES = {
  pods: { file: BACKEND, lines: [[17, 'kind: Deployment'], [18, 'metadata:'], [19, '  name: backend'], [23, 'spec:'], [24, '  replicas: 2', true]] },
  cpu: { file: BACKEND, lines: limits(58).slice(0, 4) },
  memory: { file: BACKEND, lines: limits(59) },
  disk: { file: 'k8s/base/postgres.yaml', lines: [[86, '  volumeClaimTemplates:'], [87, '    - metadata:'], [88, '        name: postgres-data'], [91, '        resources:'], [92, '          requests:'], [93, '            storage: 10Gi', true]] },
  ready: { file: BACKEND, lines: [[72, '          readinessProbe:'], [73, '            httpGet:'], [74, '              path: /ready'], [77, '            periodSeconds: 5', true], [80, '            failureThreshold: 3', true]] },
};

export const LESSONS = {
  'kill-pod': {
    title: 'A pod stops working',
    act: 'Shut down',
    predict: {
      intro: () => 'You own a small coffee shop online. It runs as two copies, so it can serve more people. Kubernetes calls each copy a pod. Customers are ordering right now.',
      question: () => 'You\'re about to kill one pod. What happens to your shop?',
      options: answers('It stays down until someone fixes it'),
    },
    explain: {
      replaced: {
        heading: 'A new pod took its place',
        body: 'Kubernetes didn\'t repair the old pod. It made a new pod.',
      },
      count: {
        heading: 'Kubernetes never stops counting',
        body: 'A part of Kubernetes called a ReplicaSet reads that 2 and keeps counting. When a pod is missing, the ReplicaSet makes a new pod.',
      },
      why: 'The other pod took every order while the new pod started.',
      whyFailed: 'With no pod left, every order fails until a new pod is ready. That is why you run more than one pod.',
    },
  },
  // `node` is the computer the learner will empty first. Explain is in useDrain.jsx, because it follows their own run.
  'drain-node': {
    title: 'A computer needs repairs',
    act: 'Empty',
    predict: {
      intro: ({ node }) => `In lesson 1, your second pod kept the shop open. Now ${node} must be switched off for repairs. A pod still on ${node} could be cut off in the middle of an order, so you empty the computer first.`,
      question: ({ node }) => `You're about to empty ${node}. What happens to your shop?`,
      options: answers('It stays down until the computer is back'),
    },
  },
  // Lessons 3, 4, 5 and 7 explain themselves in useIncident.jsx, and lesson 6 in useKillAll.jsx.
  'cpu-stress': {
    title: 'A pod has too much work',
    act: 'Overload',
    predict: {
      intro: () => 'Your shop is busy today. One of your pods gets more work than it can do.',
      question: () => 'You\'re about to overload one pod. What happens to that pod?',
      options: [
        { id: 'slow', label: 'It gets slow, but it keeps running' },
        { id: 'new', label: 'It stops, and Kubernetes makes a new pod' },
        { id: 'same', label: 'Nothing. It works as fast as before' },
      ],
    },
  },
  'memory-stress': {
    title: 'A pod runs out of memory',
    act: 'Fill up',
    predict: {
      intro: () => 'In lesson 3, a pod had too much work and got slow. Now a pod uses more and more memory, until it reaches its limit.',
      question: () => 'You\'re about to fill one pod\'s memory. What happens to that pod?',
      options: [
        { id: 'slow', label: 'It gets slow, but it keeps running' },
        { id: 'restart', label: 'It stops, and Kubernetes starts the same pod again' },
        { id: 'new', label: 'It stops, and Kubernetes makes a new pod' },
      ],
    },
  },
  'db-failure': {
    title: 'The database is gone',
    act: 'Turn off',
    predict: {
      intro: () => 'Every order your customers ever made is saved in a database. The database runs in one pod, and you are about to remove that pod.',
      question: () => 'You\'re about to turn the database off and on again. What happens to your saved orders?',
      options: [
        { id: 'lost', label: 'They are all gone' },
        { id: 'some', label: 'Only the newest orders are gone' },
        { id: 'kept', label: 'They are all still there' },
      ],
    },
  },
  'kill-all-pods': {
    title: 'Both pods stop at once',
    act: 'Delete',
    predict: {
      intro: () => 'Until now, your second pod could help. This time someone runs one wrong command, and it deletes both pods at the same moment.',
      question: () => 'You\'re about to delete both pods. What happens to your shop?',
      options: answers('It stays down until someone fixes it'),
    },
  },
  'fail-readiness': {
    title: 'A pod is not ready',
    act: 'Say no',
    predict: {
      intro: () => 'In lesson 6, the new pods were running, but your shop was still down. They weren\'t ready yet. Kubernetes asks every pod: are you ready for customers?',
      question: () => 'You\'re about to make one pod say no. What happens to that pod?',
      options: [
        { id: 'new', label: 'Kubernetes stops it and makes a new pod' },
        { id: 'cut', label: 'It keeps running, but it gets no customers' },
        { id: 'same', label: 'Nothing. Customers still reach it' },
      ],
    },
  },
};

/**
 * One shop, one story. Each lesson is one incident that teaches one idea, and `then` is the question that opens the next one.
 * `line` says where the story is when the lesson starts.
 */
export const PATH = [
  { id: 'kill-pod', title: 'Kill a pod', line: 'Your shop runs as two copies, called pods. One pod stops.',
    learned: 'When a pod stops, Kubernetes makes a new one. Your second pod keeps the shop open.',
    then: 'But your pods run on two computers. What if one of the computers needs repairs?' },
  { id: 'drain-node', title: 'Empty a computer', line: 'Your pods run on two computers. One of the computers needs repairs.',
    learned: 'Two pods only protect your shop when they run on different computers.',
    then: 'Now your shop gets busy. What if a pod has more work than it can do?' },
  { id: 'cpu-stress', title: 'Overload a pod', line: 'Your shop gets busy, and one pod has more work than it can do.',
    learned: 'A pod that reaches its CPU limit gets slow, but it keeps running.',
    then: 'Memory works differently. What if a pod uses too much memory?' },
  { id: 'memory-stress', title: 'Run out of memory', line: 'Too much work made a pod slow. Too much memory stops it.',
    learned: 'A pod that goes over its memory limit is stopped at once. Kubernetes starts the same pod again.',
    then: 'Your shop\'s pods are easy to replace. But your orders are in a database. What if the database stops?' },
  { id: 'db-failure', title: 'Turn off the database', line: 'Your orders are in a database, and the database has only one pod.',
    learned: 'The orders are on a disk, not in the pod. So the orders are still there when a new database pod starts.',
    then: 'You can lose the database and keep the orders. But what if both shop pods stop at the same moment?' },
  { id: 'kill-all-pods', title: 'Kill every pod', line: 'Both shop pods stop in the same second.',
    learned: 'Two pods can\'t help you if both pods stop together. Your shop is down until a new pod is ready.',
    then: 'The new pods were running before they could take orders. How does Kubernetes know when to send customers?' },
  { id: 'fail-readiness', title: 'Cut off a pod', line: 'A pod can be running and still not be ready for customers.',
    learned: 'Running is not the same as ready. Kubernetes only sends customers to pods that say they are ready.' },
];
export const storyOf = (id) => PATH.find((l) => l.id === id);
