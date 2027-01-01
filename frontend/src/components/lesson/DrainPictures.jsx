/** The explanation of lesson 2, as pictures: small computers with the learner's own pods on them. */
import { useState } from 'react';
import { ArrowRight, Check, Coffee, Monitor, X } from 'lucide-react';

const Pod = ({ label, off, className = '' }) => (
  <span className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-0.5 text-sm font-bold whitespace-nowrap ${off ? 'border-2 border-dashed border-red-500 text-red-700 line-through' : 'bg-blue-600 text-white'} ${className}`}>
    <Coffee className="w-4 h-4" aria-hidden="true" />{label}
  </span>
);

const Computer = ({ label, closed, pods, icon, children }) => (
  <div className={`flex flex-col items-center rounded-xl border-[3px] p-2 transition-colors ${closed ? 'border-amber-500 bg-amber-50' : 'border-gray-400 bg-white'}`}>
    <p className="flex items-center gap-1 text-sm font-semibold text-gray-900 whitespace-nowrap">{icon && <Monitor className="w-4 h-4" aria-hidden="true" />}{label}</p>
    <p className={`text-xs font-semibold ${closed ? 'text-amber-800' : 'text-gray-600'}`}>{closed ? 'Emptied' : 'Running'}</p>
    <div className="mt-1.5 flex-1 flex flex-col justify-center gap-1 min-h-[3.25rem]">
      {pods.length ? pods.map((p) => <Pod key={p} label={p} off={closed} />) : <p className="text-sm text-gray-600">Empty</p>}
    </div>
    {children}
  </div>
);

const Verdict = ({ good, children }) => (
  <p className={`flex items-center gap-1.5 text-base font-bold ${good ? 'text-green-800' : 'text-red-700'}`}>
    {good ? <Check className="w-5 h-5 shrink-0" aria-hidden="true" /> : <X className="w-5 h-5 shrink-0" aria-hidden="true" />}{children}
  </p>
);

/** Two big tiles: the pod that shut down, then the different pod that started. */
export const Swap = ({ from, to }) => (
  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
    <div className="picture-in rounded-xl border-2 border-gray-200 p-4 text-center">
      <p className="text-sm text-gray-700">{from.on}</p>
      <Pod label={from.label} off className="my-2 !text-lg" />
      <p className="text-base font-bold text-red-700">Shut down</p>
    </div>
    <ArrowRight className="w-6 h-6 text-gray-500" aria-label="then" />
    <div className="picture-in rounded-xl border-2 border-gray-200 p-4 text-center" style={{ animationDelay: '900ms' }}>
      <p className="text-sm text-gray-700">{to.on}</p>
      <Pod label={to.label} className="my-2 !text-lg" />
      <p className="text-base font-bold text-green-800">Brand new</p>
    </div>
  </div>
);

/** One closing: what was on each computer, and whether a pod was left. */
export const Closing = ({ title, computers, left, lost, delay = 0 }) => (
  <div className="picture-in grid gap-3 items-center lg:grid-cols-[1fr_13.25rem] rounded-xl border-2 border-gray-200 p-2.5" style={{ animationDelay: `${delay}ms` }}>
    <div>
      <p className="text-base font-semibold text-gray-900">{title}</p>
      <div className="mt-1"><Verdict good={left}>{left ? 'One pod was left' : lost === null ? 'No pod would be left' : 'No pod was left'}</Verdict></div>
      {lost !== null && <p className="text-sm text-gray-700">You lost ${lost}</p>}
    </div>
    <div className="grid grid-cols-2 gap-2">{computers.map((c) => <Computer key={c.label} {...c} />)}</div>
  </div>
);

/** Try the fix: with one pod on each computer, closing either one leaves a pod running. */
export function TryTheRule() {
  const [closed, setClosed] = useState(null);
  return (
    <div className="rounded-xl border-2 border-gray-200 p-4">
      <p className="mb-3 text-center text-base font-semibold text-gray-900">One pod on each computer. Empty either one.</p>
      <div className="grid grid-cols-2 gap-3">
        {['Computer 1', 'Computer 2'].map((label, i) => (
          <Computer key={label} icon label={label} closed={closed === i} pods={[`Pod ${i ? 'B' : 'A'}`]}>
            <button type="button" aria-label={`${closed === i ? 'Reopen' : 'Empty'} ${label}`} onClick={() => setClosed(closed === i ? null : i)}
              className="mt-1 rounded-full bg-gray-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors">{closed === i ? 'Reopen' : 'Empty it'}</button>
          </Computer>
        ))}
      </div>
      <div role="status" className="mt-3 min-h-[1.5rem] flex justify-center">{closed !== null && <Verdict good>{`Pod ${closed ? 'A' : 'B'} keeps your shop open.`}</Verdict>}</div>
    </div>
  );
}
