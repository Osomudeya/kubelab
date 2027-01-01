/** Accessible dialog: labelled, Escape closes, focus stays inside and returns afterwards. */
import { useEffect, useId, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), select, input, a[href]';

export default function Modal({ title, onClose, children, width = 'max-w-md', screen = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const previous = document.activeElement;
    ref.current.querySelector(FOCUSABLE)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') closeRef.current?.();
      if (e.key !== 'Tab') return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || !ref.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, []);

  if (screen) {
    return (
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-gray-950 text-white px-4 sm:px-8 py-5">
        <h2 id={titleId} className="mb-4 pr-24 text-base font-semibold text-gray-200">{title}</h2>
        {children}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`bg-white rounded-xl shadow-xl p-6 w-full max-h-[90vh] overflow-y-auto ${width}`}>
        <h2 id={titleId} className="text-lg font-semibold text-gray-900 mb-3">{title}</h2>
        {children}
      </div>
    </div>
  );
}
