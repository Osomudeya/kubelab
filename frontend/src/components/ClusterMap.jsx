/**
 * ClusterMap — Visual Pod-to-Node Layout
 *
 * Shows pods grouped inside their node so you can literally watch:
 *   - Pods disappear and reappear during a kill-pod
 *   - Pods migrate out of a drained node to other nodes
 *   - Stress-test pods appear as distinct "simulation" chips
 *
 * Data comes from the existing /api/cluster/status endpoint — no new backend needed.
 */

import { useState } from 'react';
import { Server, Crown, AlertTriangle, Eye, EyeOff, Info } from 'lucide-react';
import Tooltip from './Tooltip';
import { isReady, splitPodName } from '../lib/cluster';

const OBSERVABILITY_NAMES = ['prometheus', 'grafana', 'kube-state-metrics', 'node-exporter', 'alertmanager'];
const isObservability = (name) => OBSERVABILITY_NAMES.some(s => name?.includes(s));

// ─── Pod chip colours ─────────────────────────────────────────────────────────
const SIM_STATUS_STYLES = {
  running:   'bg-yellow-100 border-yellow-400 text-yellow-800 ring-1 ring-yellow-300',
  succeeded: 'bg-yellow-50 border-yellow-300 text-yellow-600',
  completed: 'bg-yellow-50 border-yellow-300 text-yellow-600',
};
const SIM_DEFAULT_STYLE = 'bg-orange-100 border-orange-400 text-orange-800 ring-1 ring-orange-300 animate-pulse';

const POD_STATUS_STYLES = {
  running:          'bg-green-100 border-green-300 text-green-800',
  pending:          'bg-yellow-100 border-yellow-300 text-yellow-800 animate-pulse',
  containercreating: 'bg-yellow-100 border-yellow-300 text-yellow-800 animate-pulse',
  terminating:      'bg-red-100 border-red-300 text-red-700 opacity-70 line-through',
  failed:           'bg-red-100 border-red-400 text-red-800 ring-1 ring-red-300',
  oomkilled:        'bg-red-100 border-red-400 text-red-800 ring-1 ring-red-300',
  crashloopbackoff: 'bg-red-100 border-red-400 text-red-800 ring-1 ring-red-300',
  succeeded:        'bg-blue-50 border-blue-200 text-blue-600',
};
const POD_DEFAULT_STYLE = 'bg-gray-100 border-gray-300 text-gray-600';

function podChipStyle(pod) {
  const isSimulation = pod.name?.includes('cpu-stress') || pod.name?.includes('mem-stress');
  const status = (pod.actualStatus || pod.status)?.toLowerCase();
  if (isSimulation) return SIM_STATUS_STYLES[status] || SIM_DEFAULT_STYLE;
  return POD_STATUS_STYLES[status] || POD_DEFAULT_STYLE;
}

const STATUS_DOT = {
  running:          'bg-green-500',
  pending:          'bg-yellow-400 animate-pulse',
  terminating:      'bg-red-400 opacity-60',
  failed:           'bg-red-500',
  oomkilled:        'bg-red-500',
  crashloopbackoff: 'bg-red-500',
  succeeded:        'bg-blue-400',
};
function statusDot(status) {
  return STATUS_DOT[status?.toLowerCase()] || 'bg-gray-400';
}

// ─── Single pod chip ──────────────────────────────────────────────────────────
const PodChip = ({ pod, isHighlighted }) => {
  const isSimulation = pod.name?.includes('cpu-stress') || pod.name?.includes('mem-stress');
  const state = (pod.actualStatus || pod.status || '').toLowerCase();
  const notReady = state === 'running' && !isReady(pod);
  const restarts = pod.restartCount ?? 0;
  const wasOOM = pod.lastTerminationReason === 'OOMKilled';
  const { app, id } = splitPodName(pod.name);

  return (
    <div
      title={[pod.name, `Status: ${state}${notReady ? ' (not ready: gets no traffic)' : ''}`, `Node: ${pod.nodeName || 'unscheduled'}`, `Restarts: ${restarts}${wasOOM ? ' (last: OOMKilled)' : ''}`].join('\n')}
      className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 max-w-full px-2 py-1 rounded border text-xs font-mono transition-all duration-300
        ${notReady ? 'bg-amber-50 border-amber-400 border-dashed text-amber-900' : podChipStyle(pod)}
        ${isHighlighted ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${notReady ? 'bg-amber-500' : statusDot(state)}`} />
      <span>{app}{id && <span className="font-bold"> {id}</span>}</span>
      {notReady && <span className="font-sans font-semibold whitespace-nowrap">not ready</span>}
      {restarts > 0 && (
        <span className="px-1.5 rounded-full bg-white/70 text-gray-800 font-sans font-semibold tabular-nums whitespace-nowrap">
          {wasOOM ? 'OOMKilled' : 'restarted'} ×{restarts}
        </span>
      )}
      {isSimulation && <span className="font-sans font-semibold">sim</span>}
    </div>
  );
};

// Which pods does the running simulation act on?
function getHighlightedPodNames(pods, activeSim, targetPod) {
  if (targetPod) return new Set([targetPod]);
  const prefix = { 'kill-all-pods': 'backend', 'db-failure': 'postgres' }[activeSim];
  return new Set(prefix ? pods.filter((p) => p.name?.startsWith(prefix)).map((p) => p.name) : []);
}

// ─── Node zone card ───────────────────────────────────────────────────────────
const NodeZone = ({ node, pods, activeSim, targetPod, showObservability }) => {
  const isControlPlane = node.role === 'control-plane';
  const isCordoned = node.unschedulable;
  const ip = node.addresses?.find(a => a.type === 'InternalIP')?.address;
  const highlighted = getHighlightedPodNames(pods, activeSim, targetPod);

  const appPods    = pods.filter(p => !isObservability(p.name));
  const systemPods = pods.filter(p => isObservability(p.name));

  return (
    <div
      className={`
        rounded-xl border-2 p-3 flex flex-col gap-3 min-w-0 transition-all duration-500
        ${isControlPlane ? 'border-purple-300 bg-purple-50/40' : isCordoned ? 'border-orange-400 bg-orange-50/40' : 'border-gray-200 bg-gray-50/60'}
      `}
    >
      {/* Node header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isControlPlane
            ? <Crown className="w-4 h-4 text-purple-500" />
            : <Server className="w-4 h-4 text-gray-500" />
          }
          <div>
            <span className={`font-semibold text-sm ${isControlPlane ? 'text-purple-800' : 'text-gray-800'}`}>
              {node.name}
            </span>
            {ip && <span className="ml-2 text-xs text-gray-500 font-mono">{ip}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isCordoned && (
            <span className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded bg-orange-200 text-orange-800 border border-orange-300">
              <AlertTriangle className="w-3 h-3" />
              CORDONED
            </span>
          )}
          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium
            ${isControlPlane ? 'bg-purple-100 text-purple-700 border-purple-200' : 'bg-blue-50 text-blue-700 border-blue-200'}
          `}>
            {node.role}
          </span>
        </div>
      </div>

      {/* App pods */}
      {appPods.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-1.5 font-medium uppercase tracking-wide">
            App Pods · {appPods.length}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {appPods.map(pod => (
              <PodChip key={pod.name} pod={pod} isHighlighted={highlighted.has(pod.name)} />
            ))}
          </div>
        </div>
      )}

      {/* Observability pods — hidden by default, revealed by toggle */}
      {showObservability && systemPods.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-1.5 font-medium uppercase tracking-wide">
            Observability · {systemPods.length}
          </p>
          <div className="flex flex-wrap gap-1">
            {systemPods.map(pod => (
              <span
                key={pod.name}
                title={pod.name}
                className="text-xs px-1.5 py-0.5 rounded bg-gray-100 border border-gray-200 text-gray-500 font-mono"
              >
                {splitPodName(pod.name).app}
              </span>
            ))}
          </div>
        </div>
      )}

      {appPods.length === 0 && systemPods.length === 0 && (
        <div className="text-xs text-gray-500 italic py-2 text-center border border-dashed border-gray-300 rounded-lg">
          {isCordoned ? 'All pods evicted — node cordoned' : 'No pods scheduled here'}
        </div>
      )}
    </div>
  );
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function sortNodes(nodes) {
  return [...nodes].sort((a, b) => {
    if (a.role === 'control-plane') return -1;
    if (b.role === 'control-plane') return 1;
    return a.name.localeCompare(b.name);
  });
}

function groupPodsByNode(pods) {
  const map = {};
  (pods || []).forEach(pod => {
    const key = pod.nodeName || '__unscheduled__';
    if (!map[key]) map[key] = [];
    map[key].push(pod);
  });
  return map;
}

// ─── Main ClusterMap ──────────────────────────────────────────────────────────
const ClusterMap = ({ nodes, pods, isLoading, activeSim, targetPod, compact = false }) => {
  const [showObservability, setShowObservability] = useState(false);
  if (isLoading) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-5 bg-gray-200 rounded w-32" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => <div key={i} className="h-48 bg-gray-100 rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  if (!nodes?.length) return null;

  const sortedNodes = sortNodes(nodes);
  const podsByNode  = groupPodsByNode(pods);
  const unscheduled = podsByNode['__unscheduled__'] || [];

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Cluster Map</h2>
            {!compact && <p className="text-xs text-gray-500 mt-0.5">Each pod&apos;s ID is in bold. A new ID means a new pod</p>}
          </div>
          <Tooltip
            content="Pods are distributed across nodes for high availability. If a node goes down, pods on other nodes keep serving traffic."
            side="right"
            width="w-64"
          >
            <Info className="w-4 h-4 text-gray-300 hover:text-gray-500 cursor-help ml-1" />
          </Tooltip>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowObservability(p => !p)}
            className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 transition-colors border border-gray-200 px-2 py-1 rounded-lg"
          >
            {showObservability ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showObservability ? 'Show only your shop' : 'Show monitoring too'}
          </button>
          <span className="text-xs text-gray-500">{nodes.length} nodes · {pods?.length || 0} pods</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {sortedNodes.map(node => (
          <NodeZone
            key={node.name}
            node={node}
            pods={podsByNode[node.name] || []}
            activeSim={activeSim}
            targetPod={targetPod}
            showObservability={showObservability}
          />
        ))}
      </div>

      {/* Unscheduled pods (pending, no node yet) */}
      {unscheduled.length > 0 && (
        <div className="mt-4 p-3 rounded-lg border border-dashed border-yellow-300 bg-yellow-50">
          <p className="text-xs font-medium text-yellow-700 mb-2">⏳ Unscheduled / Pending</p>
          <div className="flex flex-wrap gap-1.5">
            {unscheduled.map(pod => <PodChip key={pod.name} pod={pod} />)}
          </div>
        </div>
      )}
    </div>
  );
};

export default ClusterMap;

