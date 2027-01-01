/**
 * What happened inside Kubernetes, on a screen of its own: one card at a time, no scrolling.
 * Content comes from data/simulations.js (SIMULATIONS[id].deepDive), so it works for every lesson.
 */
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, X } from 'lucide-react';
import { SIMULATIONS } from '../data/simulations';
import Modal from './Modal';
import EventLog from './lesson/EventStream';

const PARTS = [
  ['API server', 'Takes every request', /API server|etcd|\b(DELETE|PATCH|POST)\b/],
  ['Controllers', 'Keep the count right', /controller|ReplicaSet|StatefulSet/i],
  ['Scheduler', 'Picks a node', /(?<!Linux )scheduler/i],
  ['Kubelet', 'Runs pods on a node', /kubelet/i],
  ['Service', 'Sends traffic to pods', /\bService\b|endpoint/i],
];

const cardsFor = ({ anatomy, verify, trap, defend }) => ({
  'What happened': anatomy.map((s) => ({ title: s.title, text: s.text, parts: true })),
  'See it yourself': verify.map((v) => ({ title: 'Run this in your terminal', cmd: v.cmd, text: v.annotation })),
  'In production': [{ title: 'The trap', text: trap }, { title: 'How to avoid it', text: defend }],
});

function Command({ cmd }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(cmd); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* select and copy by hand */ }
  };
  return (
    <div className="flex items-start gap-3 rounded-xl bg-black border border-gray-700 px-4 py-3">
      <code className="flex-1 font-mono text-sm sm:text-base text-green-300 break-words min-w-0 select-all">{cmd}</code>
      <button type="button" onClick={copy} aria-label="Copy command" className="p-1 text-gray-300 hover:text-white">{copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}</button>
    </div>
  );
}

export default function ControlPlane({ simId, events = [], onClose }) {
  const sim = SIMULATIONS[simId];
  const cards = cardsFor(sim.deepDive);
  const tabs = [...Object.keys(cards), ...(events.length ? ['Your cluster\'s log'] : [])];
  const [tab, setTab] = useState(tabs[0]);
  const [index, setIndex] = useState(0);
  const list = cards[tab];
  const card = list?.[index];
  const go = (by) => setIndex((i) => Math.min(Math.max(i + by, 0), list.length - 1));
  const open = (name) => { setTab(name); setIndex(0); };
  const nextTab = tabs[tabs.indexOf(tab) + 1];

  const onKeyDown = (e) => {
    if (!list) return;
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };

  return (
    <Modal screen title={`Inside the control plane: ${sim.label}`} onClose={onClose}>
      <div className="flex-1 flex flex-col" onKeyDown={onKeyDown}>
        <button type="button" onClick={onClose} className="absolute right-4 sm:right-8 top-4 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-gray-200 hover:text-white">Close <X className="w-5 h-5" /></button>
        <div className="flex flex-wrap gap-2">
          {tabs.map((name) => (
            <button key={name} type="button" aria-pressed={tab === name} onClick={() => open(name)} className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${tab === name ? 'bg-white text-gray-900' : 'bg-gray-800 text-gray-200 hover:bg-gray-700'}`}>{name}</button>
          ))}
        </div>

        <div className="flex-1 flex flex-col justify-center w-full max-w-3xl mx-auto py-6">
          {card ? (
            <>
              {card.parts && (
                <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-8" aria-label="Parts of Kubernetes involved in this step">
                  {PARTS.map(([name, job, test]) => {
                    const on = test.test(card.text);
                    return (
                      <li key={name} className={`rounded-xl border-2 px-2 py-3 text-center transition-colors duration-500 ${on ? 'border-blue-400 bg-blue-600 text-white pod-glow' : 'border-gray-800 text-gray-400'}`}>
                        <span className="block text-sm font-semibold">{name}</span>
                        <span className="hidden sm:block mt-0.5 text-xs">{job}</span>
                        {on && <span className="sr-only">(involved)</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div aria-live="polite" key={`${tab}-${index}`} className="headline-in min-h-[13rem]">
                <p className="text-sm text-gray-300">{index + 1} of {list.length}</p>
                {card.title && <h3 className="mt-1 text-2xl sm:text-4xl font-bold tracking-tight text-white">{card.title}</h3>}
                {card.cmd && <div className="mt-4"><Command cmd={card.cmd} /></div>}
                <p className="mt-4 text-base sm:text-xl text-gray-200 leading-relaxed">{card.text}</p>
              </div>
              <div className="mt-6 flex items-center gap-3">
                <button type="button" disabled={index === 0} onClick={() => go(-1)} className="inline-flex items-center gap-2 rounded-xl border-2 border-gray-600 px-5 py-3 text-base font-semibold text-white hover:border-white disabled:opacity-40 disabled:hover:border-gray-600"><ArrowLeft className="w-5 h-5" /> Back</button>
                {index < list.length - 1
                  ? <button type="button" onClick={() => go(1)} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-base font-semibold text-white hover:bg-blue-500">Next <ArrowRight className="w-5 h-5" /></button>
                  : <button type="button" onClick={() => (nextTab ? open(nextTab) : onClose())} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-base font-semibold text-white hover:bg-blue-500">{nextTab || 'Back to the lesson'} <ArrowRight className="w-5 h-5" /></button>}
              </div>
            </>
          ) : <EventLog events={events} />}
        </div>
      </div>
    </Modal>
  );
}
