/** The live view every lesson shares: the headline, the learner's shop, and lines to whatever keeps it open. */
import Shop from './Shop';

const TITLE = { calm: 'text-white', busy: 'text-blue-300', bad: 'text-red-300', good: 'text-green-300' };

/** Lines from the shop to each lane, and a dot for the latest order. `across` runs sideways, for wide screens. */
function Wires({ lanes, last, target, across, className }) {
  const end = (i) => ((i + 0.5) * 100) / lanes.length;
  const path = (i) => (across ? `M0 50 C12 50 8 ${end(i)} 20 ${end(i)}` : `M50 0 C50 12 ${end(i)} 6 ${end(i)} 20`);
  const shift = target < 0 ? '0%' : `${end(target) - 50}%`;
  return (
    <div className={`relative ${className}`} aria-hidden="true">
      <svg viewBox={across ? '0 0 20 100' : '0 0 100 20'} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        {lanes.map((ready, i) => (
          <path key={i} d={path(i)} fill="none" vectorEffect="non-scaling-stroke"
            stroke={ready ? '#60a5fa' : '#4b5563'} strokeWidth="2" strokeDasharray={ready ? undefined : '4 6'} />
        ))}
      </svg>
      {last && <span key={last.at} className={`request-dot ${across ? 'across' : ''} ${last.item ? 'mine' : ''} ${!last.ok ? 'bg-red-500' : last.item ? 'bg-amber-300' : 'bg-white'}`} style={{ '--dx': shift, '--dy': shift }} />}
    </div>
  );
}

/** `lanes`: for each thing on the right, can it take orders now? `target`: which one took the latest (-1 = none). */
export default function StageFrame({ says, big, headingRef, samples, names, onOrder, lanes, target, width = 'max-w-5xl', children }) {
  const last = samples[samples.length - 1];
  const Title = big ? 'h1' : 'p';
  return (
    <section aria-label="Live view" className={`w-full mx-auto ${big ? width : 'max-w-md'}`}>
      <div aria-live="polite" className={`text-center ${big ? 'min-h-[5rem]' : 'sm:min-h-[5.5rem]'}`}>
        <Title ref={headingRef} tabIndex={big ? -1 : undefined} key={says.title} className={`headline-in outline-none font-bold tracking-tight leading-tight ${TITLE[says.tone]} ${big ? 'text-2xl sm:text-5xl' : 'text-xl sm:text-2xl lg:text-3xl'}`}>{says.title}</Title>
        <p className={`mt-1 sm:mt-2 text-gray-200 tabular-nums ${big ? 'text-base sm:text-xl' : 'max-sm:hidden sm:text-base'}`}>{says.sub}</p>
      </div>
      <div className={`mt-2 sm:mt-4 ${big ? 'sm:flex sm:items-stretch' : ''}`}>
        <Shop samples={samples} names={names} onOrder={onOrder} className={big ? 'h-56 sm:h-auto sm:flex-1' : 'h-64 max-sm:hidden'} />
        {big && <Wires across lanes={lanes} last={last} target={target} className="hidden sm:block w-12 lg:w-28 shrink-0" />}
        <Wires lanes={lanes} last={last} target={target} className={`h-8 ${big ? 'sm:hidden' : 'max-sm:hidden'}`} />
        {children}
      </div>
    </section>
  );
}
