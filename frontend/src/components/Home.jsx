/** The front page: the learner's own shop, working, and one button to start. One lesson is shown at a time. */
import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { docLinks } from '../config/docLinks';
import { PATH } from '../data/lessons';
import { sound } from '../lib/sound';
import { loadCompleted } from '../lib/progress';
import Shop from './lesson/Shop';

export default function Home({ traffic, cluster, error, databaseOff, onOpen, onLab, onFinished }) {
  const [done] = useState(() => loadCompleted(PATH.map((l) => l.id)));
  const [chosen, setPicked] = useState(null);
  // A database left off by lesson 5 keeps the shop down, and lesson 5 can turn it back on.
  const picked = chosen ?? PATH.find((l) => (databaseOff ? l.id === 'db-failure' : !done.has(l.id))) ?? PATH[0];
  const last = traffic.samples[traffic.samples.length - 1];
  const down = last && !last.ok;
  const number = PATH.indexOf(picked) + 1;
  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col px-4 sm:px-8 py-4">
      <header className="flex items-center justify-between">
        <p className="text-base font-bold">KubeLab</p>
        <button type="button" onClick={onLab} className="nudge inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-blue-100">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true"><span className="absolute inset-0 rounded-full bg-green-500 animate-ping motion-reduce:hidden" /><span className="relative h-2.5 w-2.5 rounded-full bg-green-600" /></span>
          Open the full lab <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center text-center py-1">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">{down ? 'Your shop is down.' : 'This is your shop.'}</h1>
        <p className="mt-1.5 max-w-xl text-base sm:text-lg text-gray-200">{down ? databaseOff ? 'The database is still off. Open lesson 5 to turn it back on.' : 'An earlier lesson left something switched off.' : done.size === PATH.length ? <>You finished all seven lessons. <button type="button" onClick={() => { sound.unlock(); onFinished(); }} className="font-semibold text-green-300 underline underline-offset-4 hover:text-white">See what you did</button></> : 'Buy a coffee. Then shut down part of the shop and try again.'}</p>

        <Shop samples={traffic.samples} onOrder={traffic.send} className="mt-4 w-full max-w-xl h-60 sm:h-[18.5rem]" />

        <button type="button" onClick={() => onOpen(picked.id)} className="mt-4 inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-blue-600 px-8 py-4 text-lg font-semibold hover:bg-blue-500 transition-colors">
          Start lesson {number}: {picked.title} <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
        <p className="mt-1.5 min-h-[1.5rem] text-sm sm:text-base text-gray-300" aria-live="polite">
          {picked.line}
        </p>

        <ol className="mt-2 flex gap-1.5 sm:gap-2.5" aria-label="Lessons">
          {PATH.map((lesson, i) => {
            const on = lesson === picked;
            const finished = done.has(lesson.id);
            return (
              <li key={lesson.id}>
                <button type="button" title={lesson.title} aria-pressed={on} aria-label={`Lesson ${i + 1}: ${lesson.title}${finished ? ', done' : ''}`} onClick={() => setPicked(lesson)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold transition-colors ${on ? 'ring-2 ring-white ring-offset-2 ring-offset-gray-950' : ''} ${finished ? 'bg-green-700 text-white' : on ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}>
                  {finished ? <Check className="w-5 h-5" aria-hidden="true" /> : i + 1}
                </button>
              </li>
            );
          })}
        </ol>

        {error
          ? <p role="alert" className="mt-4 text-sm text-red-300">Can&apos;t reach your cluster. {error.message}</p>
          : cluster?.mock ? (
            <p className="mt-3 rounded-full border border-amber-300 px-4 py-1 text-sm text-amber-100">
              These pods are not real. This is a preview. <a href={docLinks.setupCluster} target="_blank" rel="noreferrer" className="font-semibold text-white underline underline-offset-4">Run it on a real cluster</a>
            </p>
          ) : cluster && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-green-500 px-4 py-1 text-sm text-green-100">
              <span className="h-2 w-2 shrink-0 rounded-full bg-green-400" aria-hidden="true" /> Connected to a real cluster: {cluster.nodes?.length} computers, {cluster.pods?.length} pods
            </p>
          )}
      </main>
    </div>
  );
}
