/** One bar per request: height is response time, full-height red is a failure. */
import { WINDOW } from '../lib/traffic';

export const OK_COLOR = '#2a78d6';
export const FAILED_COLOR = '#d03b3b';

export const trafficScale = (samples) => Math.max(250, ...samples.filter((x) => x.ok).map((x) => x.ms));

export default function TrafficBars({ samples, hovered, onHover, className = 'h-20' }) {
  const scale = trafficScale(samples);
  const slots = [...Array(WINDOW - samples.length).fill(null), ...samples];
  return (
    <div className={`flex items-end gap-0.5 border-b border-gray-300 ${className}`} aria-hidden="true" onMouseLeave={() => onHover?.(null)}>
      {slots.map((x, i) => (
        <div key={x ? `${x.at}-${i}` : `empty-${i}`} className="flex-1 h-full flex items-end" onMouseEnter={() => onHover?.(x)}>
          {x && (
            <div
              className={`w-full rounded-t ${hovered === x ? 'opacity-60' : ''}`}
              style={{ height: x.ok ? `${Math.max(8, (x.ms / scale) * 100)}%` : '100%', backgroundColor: x.ok ? OK_COLOR : FAILED_COLOR }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
