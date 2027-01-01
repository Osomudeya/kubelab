/** Lessons 3, 4, 5 and 7: the two shop pods, or the database, and the one thing that goes wrong with them. */
import { Database, HardDrive } from 'lucide-react';
import { shortId } from '../../lib/lessonRun';
import StageFrame from './StageFrame';

const LOOK = {
  ready: 'bg-blue-600 text-white pod-glow',
  busy: 'bg-red-700 text-white',
  starting: 'pod-spawn border-2 border-dashed border-blue-300 text-blue-100',
  stopped: 'border-2 border-dashed border-red-400 text-red-200',
  cut: 'border-2 border-gray-500 bg-gray-800 text-gray-100',
};

/** A bar that shows how much a pod uses. The line at its end is the limit. */
const Meter = ({ name, full, filling, words }) => (
  <div className="mt-1.5 w-full max-w-[15rem]">
    <div className="flex justify-between text-[11px] sm:text-xs"><span className="font-semibold">{name}</span><span>{words}</span></div>
    <div aria-hidden="true" className="mt-0.5 h-3 rounded-full border border-white/60 border-r-4 border-r-white bg-black/30 overflow-hidden">
      <div className={`h-full origin-left ${full || filling ? 'bg-amber-300' : 'bg-white/80'} ${filling ? 'meter-fill' : full ? 'meter-full' : ''}`} style={{ width: full || filling ? '100%' : '18%' }} />
    </div>
  </div>
);

/** Kubernetes asks, the pod answers. One mark for each "no" in a row. */
const Question = ({ answer, strikes }) => (
  <div className="mt-1 flex items-center justify-center gap-1 sm:gap-2 whitespace-nowrap text-xs sm:text-sm">
    <span className="rounded-full bg-black/35 px-1.5 sm:px-2.5 py-1">Ready?</span>
    <span key={`${answer}${strikes}`} className={`headline-in rounded-full px-1.5 sm:px-2.5 py-1 font-bold ${answer === 'Yes' ? 'bg-green-200 text-green-950' : 'bg-red-200 text-red-950'}`}>{Array.from({ length: Math.max(1, strikes) }, () => answer).join(' ')}</span>
  </div>
);

const Act = ({ action, label, busy, className = 'mt-2' }) => (
  <button type="button" aria-label={`${action.label}: ${label}`} disabled={busy} onClick={action.run}
    className={`machine-call ${className} rounded-full px-4 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${action.good ? 'bg-green-700 text-white hover:bg-green-600' : 'bg-white text-gray-900 hover:bg-red-600 hover:text-white'}`}>{action.label}</button>
);

function Pod({ pod, big, hitAt, busy }) {
  return (
    <div role="group" aria-label={pod.label} className={`relative w-full rounded-2xl flex flex-col items-center justify-center px-3 py-2 text-center ${big ? 'min-h-[9rem]' : 'min-h-[6.5rem]'} ${LOOK[pod.state]}`}>
      {pod.state === 'starting' && <span aria-hidden="true" className="pod-breathe absolute inset-0 rounded-2xl bg-blue-500/25" />}
      {hitAt && <span key={hitAt} aria-hidden="true" className="pod-hit" />}
      {big && <span className="absolute right-3 top-2 hidden sm:block font-mono text-[11px] opacity-90">{shortId(pod.name)}</span>}
      {pod.restarts > 0 && <span className="tick-pop absolute left-2 top-2 rounded-full bg-amber-300 px-2 py-0.5 text-[11px] sm:text-xs font-bold text-gray-950">Restarts: {pod.restarts}</span>}
      <p className={`relative font-bold ${big ? 'text-2xl sm:text-3xl' : 'text-xl'} ${pod.restarts > 0 ? (big ? 'max-sm:mt-5' : 'mt-5') : ''}`}>{pod.label}</p>
      <p className="relative text-xs sm:text-sm">{pod.words}</p>
      {pod.meter && <Meter {...pod.meter} />}
      {pod.ask && <Question {...pod.ask} />}
      {pod.note && <p className="relative mt-1 text-xs sm:text-sm font-semibold tabular-nums">{pod.note}</p>}
      {pod.action && <Act action={pod.action} label={pod.label} busy={busy} />}
    </div>
  );
}

export function PodsStage({ pods, samples, big, busy, ...frame }) {
  const last = samples[samples.length - 1];
  const target = last?.ok ? pods.findIndex((p) => p.name === last.pod) : -1;
  return (
    <StageFrame {...frame} big={big} samples={samples} lanes={pods.map((p) => p.serving)} target={target}>
      <div className={`grid grid-cols-2 gap-2.5 sm:gap-4 min-w-0 ${big ? 'sm:grid-cols-1 sm:flex-1' : ''}`}>
        {pods.map((p, i) => <Pod key={`${p.name}-${p.state}`} pod={p} big={big} busy={busy} hitAt={target === i ? last.at : null} />)}
      </div>
    </StageFrame>
  );
}

const DB = { ready: ['Ready', 'bg-gray-700 text-white'], stopping: ['Stopping', 'border-2 border-red-400 bg-red-950 text-white'], off: ['Off', 'border-2 border-dashed border-gray-500 text-gray-300'], starting: ['Starting', 'pod-spawn border-2 border-dashed border-blue-300 text-blue-100'] };

/** Lesson 5: pods, then the database, then the disk under it. The disk is there the whole time. */
export function DatabaseStage({ db, disk, action, podNames, samples, big, busy, ...frame }) {
  const last = samples[samples.length - 1];
  const [words, look] = DB[db];
  const pipe = <span aria-hidden="true" className={`mx-auto block h-3 sm:h-4 w-0.5 ${db === 'ready' ? 'bg-blue-400' : 'bg-gray-700'}`} />;
  return (
    <StageFrame {...frame} big={big} samples={samples} lanes={[true]} target={last ? 0 : -1}>
      <div className={`min-w-0 ${big ? 'sm:flex-1 sm:flex sm:flex-col sm:justify-center' : ''}`}>
        <ul className="grid grid-cols-2 gap-2.5">
          {podNames.map((label) => <li key={label} className="rounded-xl bg-blue-600 py-1.5 sm:py-2 text-center text-white"><span className="font-bold">{label}</span> <span className="sm:block text-xs">Ready</span></li>)}
        </ul>
        {pipe}
        <div role="group" aria-label="Database" key={db} className={`relative flex flex-wrap items-center justify-center gap-x-4 sm:flex-col rounded-2xl px-3 py-2 sm:py-2.5 text-center ${big ? 'min-h-[4rem] sm:min-h-[7rem]' : 'min-h-[3.5rem] sm:min-h-[4.5rem]'} ${look}`}>
          {db === 'stopping' && <span aria-hidden="true" className="pod-drain absolute inset-0 origin-bottom rounded-2xl bg-red-700" />}
          {db === 'starting' && <span aria-hidden="true" className="pod-breathe absolute inset-0 rounded-2xl bg-blue-500/25" />}
          <div className="relative">
            <p className={`flex items-center justify-center gap-2 font-bold ${big ? 'text-xl sm:text-2xl' : 'text-lg'}`}><Database className="w-5 h-5" aria-hidden="true" /> Database</p>
            <p className="text-xs sm:text-sm">{words}</p>
          </div>
          {action && <Act action={action} label="Database" busy={busy} className="sm:mt-2" />}
        </div>
        {pipe}
        <div role="group" aria-label="Disk" className={`flex items-center justify-between gap-3 rounded-xl border-2 border-amber-300 bg-amber-950 px-3 sm:px-4 py-2 text-amber-100 ${db === 'off' ? 'machine-call' : ''}`}>
          <span className="flex items-center gap-2 font-bold"><HardDrive className="w-5 h-5" aria-hidden="true" /> Disk</span>
          <span className="text-sm tabular-nums">{disk ? <>Last order: <strong className="text-white">#{disk}</strong></> : 'Your orders'}</span>
        </div>
      </div>
    </StageFrame>
  );
}
