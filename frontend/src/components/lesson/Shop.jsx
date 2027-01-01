/**
 * The learner's own little shop. Buy and Reload send real requests through the same path as everyone
 * else's orders, so the page is up or down because the pods are, not because we say so.
 */
import { useEffect, useState } from 'react';
import { MessageCircle, RotateCw } from 'lucide-react';
import { ITEMS, itemFor } from '../../lib/lessonRun';
import { sound } from '../../lib/sound';
import Checkout from './Checkout';
import ProductArt from './ProductArt';

const PAYING_MS = 900; // long enough to see the card pay; the real answer usually arrives sooner
const SHOW_MS = { paid: 6000, failed: 1800 };
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const ERRORS = { 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Time-out' };

// One per failed order, in this order.
const MESSAGES = [
  ['Customer', 'Hi, is your site down?'],
  ['Customer', 'I can\'t order. It just shows an error.'],
  ['Your boss', 'Why is the shop down?!'],
  ['Customer', 'Forget it. I\'ll buy somewhere else.'],
  ['Your boss', 'We\'re losing money every second!'],
  ['Customer', 'One star. Couldn\'t even buy a coffee.'],
  ['Your boss', 'Is anyone fixing this??'],
];

const failuresInARow = (samples) => {
  const lastOk = samples.map((s) => s.ok).lastIndexOf(true);
  return samples.length - 1 - lastOk;
};

/** `names`: what the lesson calls each pod, for the receipt. */
export default function Shop({ samples, names, onOrder, className = '' }) {
  const [reloading, setReloading] = useState(false);
  const [pay, setPay] = useState(null); // the learner's own purchase: { item, phase: paying | paid | failed, hits, pod }
  const last = samples[samples.length - 1];
  const dead = last && !last.ok;
  const fails = dead ? failuresInARow(samples) : 0;

  useEffect(() => {
    if (!SHOW_MS[pay?.phase]) return undefined;
    const timer = setTimeout(() => setPay(null), SHOW_MS[pay.phase]);
    return () => clearTimeout(timer);
  }, [pay]);

  const reload = async () => {
    setReloading(true);
    await onOrder();
    setReloading(false);
  };
  const buy = async (item) => {
    sound.unlock();
    sound.tap();
    setPay({ item, phase: 'paying' });
    const [result] = await Promise.all([onOrder(item), wait(PAYING_MS)]);
    if (result?.ok) sound.paid();
    setPay({ item, phase: result?.ok ? 'paid' : 'failed', hits: result?.hits, pod: result?.pod });
  };

  return (
    <div role="group" aria-label="Your shop" className={`relative flex flex-col rounded-2xl overflow-hidden bg-white text-left text-gray-900 ${dead ? 'shop-dies' : ''} ${className}`}>
      <div className="flex items-center gap-2 bg-gray-200 px-3 py-1.5">
        <span className="flex gap-1" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="w-2.5 h-2.5 rounded-full bg-gray-400" />)}</span>
        <span className="flex-1 truncate rounded-md bg-white px-3 py-0.5 text-xs text-gray-700">my-coffee-shop</span>
        {onOrder && (
          <button type="button" aria-label="Reload the shop" disabled={reloading} onClick={reload} className="p-1 rounded text-gray-700 hover:bg-gray-300">
            <RotateCw className={`w-4 h-4 ${reloading ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      {dead ? (
        <div className="flex-1 flex flex-col items-center pt-5 sm:pt-8 px-4 text-center" role="alert">
          <p className="font-serif text-2xl sm:text-3xl font-bold">{last.status ? `${last.status} ${ERRORS[last.status] || 'Error'}` : 'This site can\'t be reached'}</p>
          <hr className="my-2 w-full max-w-xs border-gray-400" />
          <p className="font-serif text-sm text-gray-700">{last.status ? 'nginx' : 'No response'}</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col bg-amber-50 shop-opens">
          <div className="flex items-baseline justify-between px-4 pt-2 sm:pt-3">
            <p className="text-lg sm:text-xl font-bold text-amber-950">Corner Coffee</p>
            <p className="text-xs font-semibold text-green-800">Open</p>
          </div>
          <div className="flex-1 grid grid-cols-3 gap-2 px-3 sm:px-4 py-2 sm:py-3">
            {ITEMS.map((item) => (
              <div key={item.name} className="group flex flex-col items-center justify-center rounded-xl bg-white border border-amber-200 p-1.5 sm:p-2 text-center">
                <ProductArt name={item.name} className={`w-12 h-12 ${onOrder ? 'sm:w-20 sm:h-20' : 'sm:w-14 sm:h-14'} transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3`} />
                <p className="text-xs sm:text-sm font-semibold leading-tight">{item.name}</p>
                {onOrder ? (
                  <button type="button" aria-label={`Buy ${item.name}`} disabled={!!pay} onClick={() => buy(item)} className="mt-1 sm:mt-2 rounded-full bg-amber-800 hover:bg-amber-900 active:scale-90 transition-transform px-3 py-1 text-xs sm:text-sm font-semibold text-white">
                    Buy ${item.price}
                  </button>
                ) : <p className="text-xs text-gray-600">${item.price}</p>}
              </div>
            ))}
          </div>
          <p aria-hidden="true" className="px-4 py-1.5 sm:py-2 text-xs sm:text-sm truncate bg-amber-100 text-amber-950">
            {last ? `${last.hits ? `Order #${last.hits}` : 'New order'}: ${(last.item ?? itemFor(last.at)).name.toLowerCase()}` : 'Opening…'}
          </p>
        </div>
      )}

      {pay && !(dead && pay.phase === 'paid') && <Checkout pay={pay} podLabel={names?.[pay.pod]} onClose={() => setPay(null)} />}

      {fails > 0 && !pay && (
        <ul className="absolute inset-x-2 sm:inset-x-4 bottom-2 sm:bottom-3 space-y-1.5" aria-label="Messages">
          {Array.from({ length: fails }, (_, i) => i).slice(-3).map((i) => {
            const [from, text] = MESSAGES[i % MESSAGES.length];
            return (
              <li key={i} className={`message-in flex items-start gap-2 rounded-xl px-3 py-1.5 text-sm text-white shadow-lg ${from === 'Your boss' ? 'bg-red-700' : 'bg-gray-800'} ${i < fails - 2 ? 'hidden sm:flex' : ''}`}>
                <MessageCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span><strong>{from}:</strong> {text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
