/** Paying for one item: the card pays, then a receipt prints, or the payment fails because the request did. */
import { X } from 'lucide-react';
import { shortId } from '../../lib/lessonRun';
import ProductArt from './ProductArt';

const money = (n) => `$${n.toFixed(2)}`;

export default function Checkout({ pay, podLabel, onClose }) {
  const { item, phase, hits, pod } = pay;
  return (
    <div className="absolute inset-x-0 bottom-0 top-8 z-10 flex items-end bg-black/45" role="status">
      {phase === 'paid' ? (
        <div className="sheet-up relative h-full w-full flex items-center justify-center gap-3 sm:gap-5 bg-amber-50 px-3 overflow-hidden">
          <div className="flex flex-col items-center shrink-0">
            <div className="relative">
              <ProductArt name={item.name} steam className="product-served w-20 h-20 sm:w-28 sm:h-28" />
              <svg viewBox="0 0 36 36" className="tick-pop absolute -right-2 -bottom-1 w-9 h-9" aria-hidden="true">
                <circle cx="18" cy="18" r="17" fill="#15803d" stroke="#fff" strokeWidth="2" />
                <path d="M10.5 18.500l5 5 10-11" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="tick-draw" />
              </svg>
            </div>
            <p className="mt-2 text-base sm:text-lg font-bold text-amber-950">Enjoy!</p>
            <button type="button" onClick={onClose} className="mt-1 rounded-full bg-amber-800 hover:bg-amber-900 px-3 py-1 text-xs sm:text-sm font-semibold text-white">Buy another</button>
          </div>
          <div className="self-start w-40 sm:w-44 overflow-hidden">
            <div className="receipt bg-white px-3 pt-3 pb-5 font-mono text-[11px] sm:text-xs leading-relaxed text-gray-900">
              <p className="text-center font-bold">CORNER COFFEE</p>
              {hits && <p className="text-center">Order #{hits}</p>}
              <p className="my-1 border-t border-dashed border-gray-400" />
              <p className="flex justify-between"><span>1 {item.name}</span><span>{money(item.price)}</span></p>
              <p className="flex justify-between font-bold"><span>Paid</span><span>{money(item.price)}</span></p>
              <p className="my-1 border-t border-dashed border-gray-400" />
              {pod && <p className="text-center">Served by<br /><strong className="text-blue-700 text-sm">{podLabel ?? `pod ${shortId(pod)}`}</strong></p>}
            </div>
          </div>
        </div>
      ) : (
        <div className={`sheet-up w-full rounded-t-2xl bg-white px-4 py-3 sm:py-5 ${phase === 'failed' ? 'shop-dies' : ''}`}>
          <div className="flex items-center gap-3">
            <ProductArt name={item.name} className="w-12 h-12 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-base font-semibold">{item.name}</p>
              <p className="text-sm text-gray-600">Corner Coffee</p>
            </div>
            <p className="text-xl font-bold tabular-nums">{money(item.price)}</p>
          </div>
          <div className="mt-3 sm:mt-4 flex items-center gap-3 h-12">
            <span aria-hidden="true" className={`relative w-16 h-10 rounded-md bg-gray-900 shrink-0 ${phase === 'paying' ? 'card-tap' : ''}`}>
              <span className="absolute left-2 top-2.5 w-3 h-2.5 rounded-sm bg-amber-300" />
              <span className="absolute left-2 bottom-1 text-[9px] font-mono text-white">4242</span>
            </span>
            {phase === 'paying' ? (
              <div className="flex-1">
                <p className="text-sm font-semibold">Paying…</p>
                <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded-full bg-gray-200 overflow-hidden"><span className="pay-bar block h-full rounded-full bg-gray-900" /></span>
              </div>
            ) : (
              <p className="flex-1 flex items-center gap-2 text-base font-bold text-red-700"><X className="w-6 h-6 shrink-0" aria-hidden="true" /> Payment failed. No order.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
