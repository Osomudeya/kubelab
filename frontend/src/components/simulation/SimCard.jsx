/** One lesson in the lab's list. It opens in the coffee shop. */
import { ArrowRight, Check, Coffee } from 'lucide-react';
import { SIMULATIONS } from '../../data/simulations';
import { storyOf } from '../../data/lessons';

export default function SimCard({ simId, isNext, isCompleted, needsUndo, onPlay }) {
  const { number } = SIMULATIONS[simId];
  const story = storyOf(simId);
  return (
    <button type="button" onClick={onPlay} aria-label={`Lesson ${number}: ${story.title}${isCompleted ? ', done' : ''}`}
      className={`group flex w-full items-center gap-3 rounded-xl border-2 bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:border-blue-600 hover:shadow-md ${isNext ? 'border-blue-600' : 'border-gray-200'}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${isCompleted ? 'bg-green-700 text-white' : isNext ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>
        {isCompleted ? <Check className="w-5 h-5" aria-hidden="true" /> : number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-gray-900">{story.title}</span>
          {isNext && <span className="nudge rounded-full bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white">Start here</span>}
          {needsUndo && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-900">Still switched off</span>}
        </span>
        <span className="mt-0.5 block text-sm text-gray-600">{story.line}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-blue-700 group-hover:underline"><Coffee className="hidden sm:block w-4 h-4" aria-hidden="true" /><span className="hidden sm:inline">Play</span> <ArrowRight className="w-4 h-4" aria-hidden="true" /></span>
    </button>
  );
}
