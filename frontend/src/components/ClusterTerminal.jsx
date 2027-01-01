/** What stands behind a number on the overview: the command you would type, and its answer from your cluster right now. */
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { isReady, problemPods } from '../lib/cluster';
import { PATH } from '../data/lessons';
import Modal from './Modal';
import { CopyBtn } from './simulation/TerminalGuide';

const GET_PODS = 'kubectl get pods -n kubelab';
const TYPING_MS = 700; // as long as .type-in in index.css
// The API sends the status in lower case. kubectl writes these with capitals inside.
const STATUS = { crashloopbackoff: 'CrashLoopBackOff', oomkilled: 'OOMKilled', errimagepull: 'ErrImagePull', imagepullbackoff: 'ImagePullBackOff', containercreating: 'ContainerCreating', createcontainerconfigerror: 'CreateContainerConfigError' };

const age = (createdAt) => {
  if (!createdAt) return '-';
  const s = Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 1000));
  if (s < 120) return `${s}s`;
  if (s < 7200) return `${Math.floor(s / 60)}m`;
  return s < 172800 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const podRow = (p) => {
  const state = p.actualStatus || p.status || '';
  const containers = p.containers || [];
  return {
    key: p.name, bad: !isReady(p),
    cells: [p.name, `${containers.filter((c) => c.ready).length}/${containers.length}`, STATUS[state.toLowerCase()] ?? state.charAt(0).toUpperCase() + state.slice(1), p.restartCount ?? 0, age(p.createdAt), p.nodeName || '<none>'],
  };
};
const nodeRow = (n) => ({
  key: n.name, bad: n.status !== 'True' || n.unschedulable,
  cells: [n.name, `${n.status === 'True' ? 'Ready' : 'NotReady'}${n.unschedulable ? ',SchedulingDisabled' : ''}`, n.role],
});
const POD_COLUMNS = ['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE', 'NODE'];

/** One entry per overview card, so a card and its terminal can never show different numbers. */
export const VIEWS = {
  pods: {
    label: 'Total Pods', cmd: `${GET_PODS} -o wide`, columns: POD_COLUMNS,
    rows: (data) => (data.pods || []).map(podRow),
    means: () => 'Each line is one pod. The backend pods run your shop, and postgres is its database.',
  },
  ready: {
    label: 'Ready Pods', cmd: `${GET_PODS} -o wide | grep 1/1`, columns: null,
    rows: (data) => (data.pods || []).filter((p) => isReady(p) && p.actualStatus !== 'terminating').map(podRow),
    means: () => '1/1 means the pod is ready, so it can get work. A pod can be running and still show 0/1.',
  },
  nodes: {
    label: 'Total Nodes', cmd: 'kubectl get nodes', columns: ['NAME', 'STATUS', 'ROLES'],
    rows: (data) => (data.nodes || []).map(nodeRow),
    means: () => 'A node is a computer. Your shop runs on the workers. The control plane decides which computer each pod runs on.',
  },
  issues: {
    label: 'Issues', cmd: `${GET_PODS} -o wide | grep -v 1/1`, columns: POD_COLUMNS,
    rows: (data) => problemPods(data).map(podRow),
    means: (rows) => (rows.length ? 'These pods are not ready, so they get no work.' : 'The list is empty, so every pod is ready. Start a lesson to see what a problem looks like.'),
  },
};

export default function ClusterTerminal({ view: opened, data, onClose, onOpenLesson }) {
  const [view, setView] = useState(opened);
  const { label, cmd, columns, rows: rowsOf, means } = VIEWS[view];
  const rows = rowsOf(data);
  const appear = (i) => ({ animationDelay: `${TYPING_MS + 100 + i * 70}ms` });
  return (
    <Modal title={`${label}: ${rows.length}`} onClose={onClose} width="max-w-4xl">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Commands">
        {Object.entries(VIEWS).map(([id, v]) => (
          <button key={id} type="button" aria-pressed={id === view} onClick={() => setView(id)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${id === view ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}>{v.label}</button>
        ))}
      </div>

      <div key={view} className="mt-3 rounded-xl bg-gray-950 text-gray-100 font-mono text-xs sm:text-sm">
        <div className="flex items-center gap-2 border-b border-gray-800 px-4 py-3">
          <span className="text-green-400 select-none">$</span>
          <code className="flex-1 min-w-0 text-green-300"><span className="type-in">{cmd}</span></code>
          <CopyBtn text={cmd} />
        </div>
        <div className="overflow-x-auto px-4 py-3 min-h-[9rem]" tabIndex={0} role="region" aria-label="Output">
          <table className="w-full text-left whitespace-nowrap">
            {columns && <thead><tr className="picture-in text-gray-400" style={appear(0)}>{columns.map((c) => <th key={c} scope="col" className="pr-5 pb-1 font-normal">{c}</th>)}</tr></thead>}
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key} className={`picture-in ${r.bad ? 'text-red-300' : ''}`} style={appear(i + 1)}>{r.cells.map((c, n) => <td key={n} className="pr-5 py-0.5">{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-4 text-base text-gray-800">{means(rows)}</p>
      <p className="mt-1 text-sm text-gray-600">{data.mock ? 'This answer comes from the simulated cluster.' : 'This is live from your cluster.'} A real terminal shows a few more columns.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        {view === 'issues' && !rows.length && (
          <button type="button" onClick={() => onOpenLesson(PATH[0].id)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Start lesson 1: {PATH[0].title} <ArrowRight className="w-4 h-4" aria-hidden="true" /></button>
        )}
        <button type="button" onClick={onClose} className="rounded-lg bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-200">Close</button>
      </div>
    </Modal>
  );
}
