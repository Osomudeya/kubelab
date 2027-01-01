/** Small pieces every lesson uses. */
import { CheckCircle2, XCircle } from 'lucide-react';

export const Primary = ({ children, ...props }) => (
  <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-base font-semibold text-white hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed transition-colors w-full sm:w-auto" {...props}>{children}</button>
);

export const Choice = ({ state, children, ...props }) => (
  <button
    type="button"
    className={`w-full text-left rounded-xl border-2 px-4 py-3.5 text-base transition-colors ${{
      right: 'border-green-600 bg-green-50 text-gray-900', wrong: 'border-gray-200 bg-gray-50 text-gray-400 line-through',
    }[state] || 'border-gray-200 bg-white text-gray-900 hover:border-blue-600'}`}
    {...props}
  >{children}</button>
);

export const Score = ({ value, label, bad }) => (
  <div>
    <p className={`text-3xl font-bold tabular-nums ${bad ? 'text-red-300' : 'text-white'}`}>{value}</p>
    <p className="text-xs sm:text-sm text-gray-300">{label}</p>
  </div>
);

export const Text = ({ children }) => <p className="text-base sm:text-lg text-gray-700 leading-relaxed">{children}</p>;
export const Strong = ({ children }) => <strong className="text-gray-900">{children}</strong>;

/** Was the guess right? `right` is the id of the true answer, and `what` says what really happened. */
export const Guess = ({ guess, right, what, why }) => {
  const yes = guess?.id === right;
  const Icon = yes ? CheckCircle2 : XCircle;
  return (
    <div className={`flex gap-3 rounded-xl border-2 px-4 py-3 ${yes ? 'border-green-600 bg-green-50' : 'border-amber-500 bg-amber-50'}`}>
      <Icon className={`mt-0.5 w-6 h-6 shrink-0 ${yes ? 'text-green-700' : 'text-amber-700'}`} aria-hidden="true" />
      <div className="text-base text-gray-900">
        <p className="font-semibold">{yes ? 'Your guess was right.' : 'Your guess was wrong, and that\'s fine.'}</p>
        <p>{!yes && guess && `You said "${guess.label}". `}{what} {why}</p>
      </div>
    </div>
  );
};

/** What happened, in order, with the learner's own times. */
export const Timeline = ({ rows, children }) => (
  <div className="rounded-xl border-2 border-gray-200 p-4">
    <ol className="space-y-1.5">
      {rows.map(([when, what]) => (
        <li key={when + String(what.key)} className="flex gap-4 text-base text-gray-900"><span className="w-9 shrink-0 font-semibold tabular-nums text-blue-700">{when}</span><span>{what}</span></li>
      ))}
    </ol>
    {children}
  </div>
);

/** Two things side by side: [what it is, the big word, one more line]. */
export const Tiles = ({ items }) => (
  <div className="grid grid-cols-2 gap-3 text-center">
    {items.map(([label, value, more]) => (
      <div key={label} className="rounded-xl border-2 border-gray-200 px-2 py-3">
        <p className="text-sm text-gray-600">{label}</p>
        <p className="mt-1 text-xl md:text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
        {more && <p className="mt-1 text-sm text-gray-600">{more}</p>}
      </div>
    ))}
  </div>
);

/** Lengths to compare: [label, size, words, bad]. */
export const Bars = ({ title, rows }) => {
  const most = Math.max(1, ...rows.map(([, size]) => size));
  return (
    <div className="rounded-xl border-2 border-gray-200 p-4">
      <p className="text-sm text-gray-600">{title}</p>
      {rows.map(([label, size, words, bad]) => (
        <div key={label} className="mt-2 flex items-center gap-3 text-base text-gray-900">
          <span className="w-14 shrink-0 font-semibold">{label}</span>
          <span className="flex-1" aria-hidden="true"><span className={`bar-grow block h-5 rounded ${bad ? 'bg-red-600' : 'bg-blue-600'}`} style={{ width: `${Math.max(1, (size / most) * 100)}%` }} /></span>
          <span className="shrink-0 tabular-nums">{words}</span>
        </div>
      ))}
    </div>
  );
};

/** A few lines of a real file, with its own line numbers. The lit lines are the ones that matter. */
export const FileLines = ({ file, lines }) => {
  const indent = Math.min(...lines.map(([, text]) => text.search(/\S/)));
  return (
    <figure className="overflow-hidden rounded-xl bg-gray-950 font-mono text-sm text-gray-300">
      <figcaption className="border-b border-gray-800 px-4 py-2 text-gray-400">{file}</figcaption>
      <ol className="py-2">
        {lines.map(([number, text, lit], i) => {
          const skipped = i > 0 && number > lines[i - 1][0] + 1;
          return (
            <li key={number} className={`flex gap-4 px-4 leading-6 ${lit ? 'line-lit text-base font-bold text-white' : ''} ${skipped ? 'mt-1 border-t border-dashed border-gray-700 pt-1' : ''}`}>
              <span className="w-5 shrink-0 select-none text-right text-sm font-normal leading-6 opacity-70" aria-hidden="true">{number}</span>
              <code className="whitespace-pre">{text.slice(indent)}</code>
            </li>
          );
        })}
      </ol>
    </figure>
  );
};

/** What the whole run cost. */
export const Result = ({ title, lost, served, sales }) => (
  <div className="mt-2 pt-2 border-t border-gray-200">
    {title && <p className="text-base font-semibold text-gray-900">{title}</p>}
    {lost + served > 0 && <p className={`text-base ${lost ? 'text-red-700' : 'text-gray-900'}`}>{lost} of {lost + served} orders failed.{sales > 0 && ` That cost you $${sales} in sales.`}</p>}
  </div>
);
