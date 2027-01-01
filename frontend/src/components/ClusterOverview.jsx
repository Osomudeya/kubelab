/** ClusterOverview: cluster health at a glance. Every number opens a terminal that shows what it counts. */

import { useState } from 'react';
import { Activity, Server, AlertCircle, CheckCircle, Terminal } from 'lucide-react';
import ClusterTerminal, { VIEWS } from './ClusterTerminal';

const CARDS = {
  pods: { Icon: Activity, color: 'text-blue-600', bg: 'bg-blue-50' },
  ready: { Icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50' },
  nodes: { Icon: Server, color: 'text-purple-600', bg: 'bg-purple-50' },
  issues: { Icon: AlertCircle, color: 'text-gray-500', bg: 'bg-gray-50' },
};

const StatCard = ({ id, value, onOpen }) => {
  const { Icon, color, bg } = CARDS[id];
  const alarm = id === 'issues' && value > 0;
  return (
    <button type="button" aria-label={`${VIEWS[id].label}: ${value}. Show them`} onClick={() => onOpen(id)}
      className={`group rounded-xl border-2 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-blue-600 hover:shadow-md ${alarm ? 'border-red-400 bg-red-50' : `border-gray-200 ${bg}`}`}>
      <span className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700">{VIEWS[id].label}</span>
        <Icon className={`w-6 h-6 ${alarm ? 'text-red-600' : color}`} aria-hidden="true" />
      </span>
      <span className="mt-1 block text-3xl font-bold text-gray-900">{value}</span>
      <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 group-hover:underline"><Terminal className="w-4 h-4" aria-hidden="true" /> Show them</span>
    </button>
  );
};

const ClusterOverview = ({ data, isLoading, onOpenLesson }) => {
  const [open, setOpen] = useState(null);
  if (isLoading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-5 bg-gray-200 rounded w-1/4" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => <div key={i} className="h-20 bg-gray-200 rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  if (!data?.data) return null;

  const counts = Object.fromEntries(Object.entries(VIEWS).map(([id, view]) => [id, view.rows(data.data).length]));
  const hasNoData = counts.pods === 0 && counts.nodes === 0;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Cluster Overview</h2>
        {data.data.timestamp && (
          <span className="text-xs text-gray-500">
            Updated {Math.floor((Date.now() - new Date(data.data.timestamp).getTime()) / 1000)}s ago
          </span>
        )}
      </div>
      {hasNoData && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
          No cluster data. These cards are live stats from the API. If you use port-forward, ensure the backend is reachable (see README).
        </p>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" role="group" aria-label="Cluster numbers">
        {Object.keys(VIEWS).map((id) => <StatCard key={id} id={id} value={counts[id]} onOpen={setOpen} />)}
      </div>
      {open && <ClusterTerminal view={open} data={data.data} onClose={() => setOpen(null)} onOpenLesson={onOpenLesson} />}
    </div>
  );
};

export default ClusterOverview;
