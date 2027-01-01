/** The lab's list of lessons. Every lesson opens in the coffee shop (components/lesson). */
import { useState } from 'react';
import { Search } from 'lucide-react';
import { SIM_ORDER } from '../data/simulations';
import { SYMPTOMS } from '../data/symptoms';
import { cordonedWorker, isDatabaseDown } from '../lib/cluster';
import { loadCompleted } from '../lib/progress';
import { SimCard } from './simulation';

export default function SimulationPanel({ cluster, onOpenLesson }) {
  const [completed] = useState(() => loadCompleted(SIM_ORDER));
  const [symptomsOpen, setSymptomsOpen] = useState(false);
  const next = SIM_ORDER.find((id) => !completed.has(id));
  // What an unfinished lesson left behind. The same lesson can put it right.
  const leftOver = { 'db-failure': isDatabaseDown(cluster) === true, 'drain-node': !!cordonedWorker(cluster) };

  return (
    <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6" aria-label="Lessons">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Your lessons</h2>
          <p className="text-sm text-gray-600">One shop, seven problems. Each lesson opens in your coffee shop.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <button type="button" aria-expanded={symptomsOpen} onClick={() => setSymptomsOpen((p) => !p)} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:border-gray-500 transition-colors">
              <Search className="w-4 h-4 text-gray-500" /> I&apos;m debugging…
            </button>
            {symptomsOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setSymptomsOpen(false)} aria-hidden="true" />
                <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1 z-20 w-72 sm:w-80 max-h-[70vh] overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg py-2">
                  <p className="px-3 py-1.5 text-xs font-semibold text-gray-600">What are you seeing in production?</p>
                  {SYMPTOMS.map((entry) => (
                    <button key={entry.id} type="button" onClick={() => onOpenLesson(entry.simId)} className="w-full text-left px-3 py-2.5 text-sm text-gray-700 hover:bg-orange-50 hover:text-orange-900">{entry.label}</button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1" aria-hidden="true">
              {SIM_ORDER.map((id) => <span key={id} className={`w-2 h-2 rounded-full ${completed.has(id) ? 'bg-green-600' : 'bg-gray-300'}`} />)}
            </div>
            <span className="text-sm text-gray-600">{next ? `${completed.size} of ${SIM_ORDER.length} complete` : 'All complete'}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        {SIM_ORDER.map((id) => (
          <SimCard key={id} simId={id} isNext={id === next} isCompleted={completed.has(id)} needsUndo={!!leftOver[id]} onPlay={() => onOpenLesson(id)} />
        ))}
      </div>
    </section>
  );
}
