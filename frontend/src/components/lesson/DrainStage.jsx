/** Lesson 2: the two computers behind the shop, and the pods on them. Close one, and watch what its pods do. */
import { Coffee, Database, Monitor, Power, Wrench } from 'lucide-react';
import { splitPodName } from '../../lib/cluster';
import StageFrame from './StageFrame';

const STATE = { leaving: 'Stopping', stopped: 'Stopped', starting: 'Starting', ready: 'Ready' };

function PodTile({ pod, big, hitAt }) {
  const Icon = pod.state === 'stopped' ? Power : pod.app === 'postgres' ? Database : Coffee;
  const look = {
    leaving: 'overflow-hidden border-2 border-red-400 bg-red-950 text-white',
    stopped: 'border-2 border-dashed border-gray-600 text-gray-400',
    starting: 'pod-spawn border-2 border-dashed border-blue-300 text-blue-100',
    ready: pod.app === 'postgres' ? 'bg-gray-700 text-white' : 'bg-blue-600 text-white pod-glow',
  }[pod.state];
  return (
    <li className={`relative flex flex-col items-center justify-center rounded-xl px-1 text-center leading-tight ${look} ${big ? 'h-[3.25rem] sm:h-[4.75rem]' : 'h-14'}`}>
      {pod.state === 'starting' && <span aria-hidden="true" className="pod-breathe absolute inset-0 rounded-xl bg-blue-500/25" />}
      {pod.state === 'leaving' && <span aria-hidden="true" className={`absolute inset-0 origin-bottom bg-red-600 ${pod.draining ? 'pod-drain' : ''}`} />}
      {hitAt && <span key={hitAt} aria-hidden="true" className="pod-hit !rounded-xl" />}
      <span className={`relative flex items-center justify-center gap-1 font-bold ${big ? 'text-[13px] sm:text-lg max-sm:flex-col max-sm:gap-0' : 'text-xs'}`}>
        <Icon className={`w-4 h-4 shrink-0 ${big ? 'sm:w-5 sm:h-5' : 'hidden xl:block'}`} aria-hidden="true" />{pod.label}
      </span>
      <span className={`relative text-[11px] ${big ? 'sm:text-xs' : ''}`}>{STATE[pod.state]}</span>
      {big && pod.app === 'backend' && <span className="relative hidden sm:block font-mono text-[10px] opacity-80">{splitPodName(pod.name).id}</span>}
    </li>
  );
}

function Computer({ machine, action, onAction, busy, last, big }) {
  const mine = action?.node === machine.name ? action : null;
  const { closed, pods } = machine;
  return (
    <div role="group" aria-label={machine.label} className={`relative flex flex-col rounded-2xl border-4 p-2 sm:p-3 transition-colors duration-500 ${closed ? 'border-amber-400 bg-gray-950' : 'border-gray-500 bg-gray-800'}`}>
      <div aria-hidden="true" className={`hazard absolute inset-x-0 top-0 rounded-t-xl transition-all duration-500 ${closed ? 'h-1.5' : 'h-0'}`} />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:min-h-[2.25rem]">
        <Monitor className={`w-5 h-5 shrink-0 ${closed ? 'text-amber-300' : 'text-green-300'}`} aria-hidden="true" />
        <p className={`font-bold text-white whitespace-nowrap ${big ? 'text-sm sm:text-lg' : 'text-sm'}`}>{machine.label}</p>
        {big && <p className="hidden lg:block font-mono text-xs text-gray-300">{machine.name}</p>}
        {machine.emptying && <p className="sm:ml-auto text-sm font-semibold text-red-200">Emptying…</p>}
        {mine && onAction && (
          <button type="button" aria-label={`${mine.label}: ${machine.label}`} disabled={busy} onClick={() => onAction(mine)}
            className={`machine-call max-sm:w-full sm:ml-auto rounded-full px-4 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${mine.kind === 'open' ? 'bg-green-600 text-white hover:bg-green-500' : 'bg-white text-gray-900 hover:bg-red-600 hover:text-white'}`}>{mine.label}</button>
        )}
      </div>
      {pods.length > 0 ? (
        <ul className={`mt-2 flex-1 grid gap-2 content-center ${big ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
          {pods.map((p) => <PodTile key={`${p.key}-${p.state}`} pod={p} big={big} hitAt={last?.ok && p.state === 'ready' && p.name === last.pod ? last.at : null} />)}
        </ul>
      ) : (
        <p className={`mt-2 flex-1 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm sm:text-base font-semibold ${closed ? 'border-amber-400/50 text-amber-200' : 'border-gray-600 text-gray-300'} ${big ? 'min-h-[3.25rem] sm:min-h-[4.75rem]' : 'min-h-[3.5rem]'}`}>
          {closed ? <span className="flex flex-wrap justify-center items-center gap-x-2 text-center"><span>Empty</span><span className="inline-flex items-center gap-1 font-normal"><Wrench className="w-4 h-4" aria-hidden="true" /> Being repaired</span></span> : 'Empty'}
        </p>
      )}
    </div>
  );
}

export default function DrainStage({ view, samples, big, onAction, busy, ...frame }) {
  const last = samples[samples.length - 1];
  const { machines, action } = view;
  return (
    <StageFrame {...frame} big={big} width="max-w-6xl" samples={samples}
      lanes={machines.map((m) => m.pods.some((p) => p.app === 'backend' && p.state === 'ready'))}
      target={last ? machines.findIndex((m) => m.pods.some((p) => p.name === last.pod && p.state === 'ready')) : -1}>
      <div className={`grid grid-cols-2 gap-2.5 sm:gap-3 min-w-0 ${big ? 'sm:grid-cols-1 sm:auto-rows-fr sm:flex-1' : ''}`}>
        {machines.map((m) => <Computer key={m.name} machine={m} action={action} onAction={onAction} busy={busy} last={last} big={big} />)}
      </div>
    </StageFrame>
  );
}
