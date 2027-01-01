/** Countdown while a simulation plays out, with a way to skip ahead to the explanation. */
export default function ObservationBar({ secondsLeft, totalSeconds, prompt, onReveal, mock = false }) {
  const pct = totalSeconds > 0 ? Math.max(0, (secondsLeft / totalSeconds) * 100) : 0;
  return (
    <div className="mb-4 rounded-lg border-2 border-amber-300 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900 mb-2">{mock ? 'Watch Live Traffic and the Cluster Map now' : 'Watch your terminal and Live Traffic now'}</p>
      {prompt && <p className="text-sm text-amber-900 mb-3 leading-relaxed">{prompt}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-amber-900">
          Explanation in <span className="font-mono tabular-nums font-semibold">{secondsLeft}s</span>
        </span>
        <div className="flex-1 min-w-[80px] h-2 bg-amber-200 rounded-full overflow-hidden max-w-[200px]" aria-hidden="true">
          <div className="h-full bg-amber-600 transition-all duration-1000 rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <button type="button" onClick={onReveal} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 transition-colors">
          I saw it. Show the explanation
        </button>
      </div>
    </div>
  );
}
