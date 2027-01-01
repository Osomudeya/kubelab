/** Lesson 1: the two pods behind the shop, and what happens when one is killed. */
import StageFrame from './StageFrame';
import { shortId } from '../../lib/lessonRun';

const SHARDS = Array.from({ length: 12 }, (_, i) => {
  const col = i % 4;
  const row = Math.floor(i / 4);
  return {
    left: `${col * 25}%`, top: `${row * 33.34}%`,
    '--x': `${(col - 1.5) * 70}px`, '--y': `${(row - 1) * 60 + 50}px`, '--r': `${(i % 2 ? 1 : -1) * (40 + i * 9)}deg`,
  };
});

function Pod({ seat, showRunning, label, big, hitAt, seconds, killLabel, onKill, busy }) {
  const id = shortId(seat.name);
  const shell = 'relative w-full rounded-2xl flex flex-col items-center justify-center text-center '
    + (big ? 'h-32 sm:h-36' : 'h-20 sm:h-28');

  if (seat.state === 'dead') {
    return (
      <div className={`${shell} border-2 border-dashed border-red-400/60`}>
        <p className="text-2xl sm:text-4xl font-bold text-red-300 line-through">{label}</p>
        <p className="mt-2 text-sm sm:text-base text-red-200">Dead</p>
        <span aria-hidden="true" className="absolute inset-0 pointer-events-none">
          {SHARDS.map((style, i) => <span key={i} className="pod-shard" style={style} />)}
        </span>
      </div>
    );
  }
  if (seat.state === 'starting') {
    return (
      <div className={`${shell} pod-spawn`}>
        <span aria-hidden="true" className="pod-breathe absolute inset-0 rounded-2xl border-2 border-blue-400 bg-blue-500/20" />
        <p className="relative text-2xl sm:text-4xl font-bold text-blue-100">{label}</p>
        <p className="relative mt-1 text-sm sm:text-base text-blue-200 tabular-nums">{showRunning && seat.running ? 'Running, not ready yet' : 'Coming to life'}{seconds !== null && ` ${seconds}s`}</p>
      </div>
    );
  }
  const face = (
    <>
      {seat.kill && onKill && <span aria-hidden="true" className="pod-burst" />}
      {hitAt && <span key={hitAt} aria-hidden="true" className="pod-hit" />}
      <span className="relative text-2xl sm:text-4xl font-bold">{label}</span>
      <span className="absolute right-3 top-2 hidden sm:block font-mono text-[11px] text-blue-100">{id}</span>
      <span className="relative mt-1 text-sm sm:text-base text-blue-100">{seat.kill ? 'New and Ready' : 'Ready'}</span>
      {onKill && <span className="relative mt-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-gray-900 group-hover:bg-red-600 group-hover:text-white transition-colors">{killLabel}</span>}
    </>
  );
  const look = `${shell} bg-blue-600 text-white pod-glow`;
  return onKill
    ? <button type="button" aria-label={`${killLabel}: ${label}`} disabled={busy} onClick={() => onKill(seat.name)} className={`group ${look} hover:ring-4 hover:ring-red-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white transition-shadow`}>{face}</button>
    : <div className={look}>{face}</div>;
}

export default function ReplicaStage({ names, seats, samples, now, big, onKill, busy, kills, showRunning, ...frame }) {
  const last = samples[samples.length - 1];
  const target = last ? seats.findIndex((s) => s.name === last.pod && s.state === 'ready') : -1;
  const killLabel = (i) => {
    if (!kills) return 'Kill this pod';
    return seats[1 - i]?.state === 'ready' ? 'Kill it' : 'Kill this one too';
  };

  return (
    <StageFrame {...frame} names={names} big={big} samples={samples} lanes={seats.map((s) => s.state === 'ready')} target={target}>
      <div className={`grid grid-cols-2 gap-4 ${big ? 'sm:grid-cols-1 sm:flex-1' : ''}`}>
        {seats.map((s, i) => (
          <Pod key={`${i}-${s.name}-${s.state}`} seat={s} showRunning={showRunning} label={names[s.name] ?? 'New pod'} big={big} hitAt={last?.ok && target === i ? last.at : null}
            seconds={s.kill ? Math.max(0, Math.round((now - s.kill.startedAt) / 1000)) : null} killLabel={killLabel(i)} onKill={onKill} busy={busy} />
        ))}
      </div>
    </StageFrame>
  );
}
