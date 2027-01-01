/** The end of the course: confetti, a coffee on the house, and what the learner really did. Opens at #finished. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, MessageCircle } from 'lucide-react';
import { PATH } from '../data/lessons';
import { docLinks } from '../config/docLinks';
import { loadTotals } from '../lib/progress';
import { sound } from '../lib/sound';
import ProductArt from './lesson/ProductArt';

const COLORS = ['#60a5fa', '#4ade80', '#fbbf24', '#f87171', '#c084fc', '#ffffff'];
const between = (low, high) => low + Math.random() * (high - low);

/** Paper that falls once and is gone. Not shown to people who ask for less motion. */
function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 110 }, (_, i) => ({
    left: `${between(0, 100)}%`, width: between(7, 12), height: between(10, 18), background: COLORS[i % COLORS.length],
    animationDelay: `${between(0, 1.4)}s`, animationDuration: `${between(2.6, 4.6)}s`,
    '--drift': `${between(-140, 140)}px`, '--spin': `${between(360, 1260)}deg`,
  })), []);
  return <div aria-hidden="true" data-testid="confetti" className="pointer-events-none fixed inset-0 z-20 overflow-hidden">{pieces.map((style, i) => <span key={i} className="confetti" style={style} />)}</div>;
}

export default function Finish({ traffic, onHome }) {
  const [party, setParty] = useState(0);
  const [{ stopped, back }] = useState(loadTotals);
  const saved = traffic.samples.filter((s) => s.ok && s.hits).pop()?.hits;
  useEffect(() => { sound.win(); }, [party]);
  const totals = [[stopped, stopped === 1 ? 'Pod you stopped' : 'Pods you stopped'], [back, 'Came back'], [saved, 'Orders saved']].filter(([value]) => value);

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-4 sm:gap-5 px-4 sm:px-8 py-5 text-center">
      <Confetti key={party} />
      <button type="button" aria-label="Celebrate again" title="Celebrate again" onClick={() => { sound.unlock(); setParty(party + 1); }} className="product-served rounded-3xl bg-amber-50 p-4 transition-transform hover:scale-105">
        <ProductArt name="Latte" steam className="h-20 w-20 sm:h-24 sm:w-24" />
      </button>
      <p className="message-in inline-flex items-center gap-2 rounded-xl bg-gray-800 px-4 py-2 text-sm sm:text-base"><MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" /><span><strong>Customer:</strong> You&apos;re open! This coffee is on me.</span></p>
      <div>
        <h1 className="headline-in text-5xl sm:text-6xl font-bold tracking-tight">You did it.</h1>
        <p className="mt-2 text-lg sm:text-xl text-gray-200">You finished all seven lessons. Your shop went down, it came back, and you know why.</p>
      </div>
      {totals.length > 0 && (
        <dl className="flex justify-center gap-8 sm:gap-16">
          {totals.map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm sm:text-base text-gray-300">{label}</dt>
              <dd className="headline-in text-4xl sm:text-5xl font-bold tabular-nums text-green-300">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul aria-label="Lessons you finished" className="flex max-w-3xl flex-wrap justify-center gap-2">
        {PATH.map((lesson, i) => (
          <li key={lesson.id} className="tick-pop inline-flex items-center gap-1.5 rounded-full bg-green-800 px-3 py-1.5 text-sm font-semibold" style={{ animationDelay: `${0.5 + i * 0.18}s`, animationFillMode: 'backwards' }}>
            <Check className="w-4 h-4" aria-hidden="true" /> {lesson.title}
          </li>
        ))}
      </ul>
      <div className="flex flex-col items-center gap-3">
        <a href={docLinks.interviewPrep} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-8 py-4 text-lg font-semibold hover:bg-blue-500 transition-colors">Try the interview questions <ArrowRight className="w-5 h-5" aria-hidden="true" /></a>
        <button type="button" onClick={onHome} className="text-base text-gray-200 underline underline-offset-4 hover:text-white">Back to your shop</button>
      </div>
    </main>
  );
}
