/**
 * LiveTraffic — what each failure does to real requests.
 * One bar per request: height is response time, full-height red is a failure.
 */
import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { summarise } from '../lib/traffic';
import TrafficBars, { FAILED_COLOR, OK_COLOR, trafficScale } from './TrafficBars';
import { splitPodName } from '../lib/cluster';

const time = (at) => new Date(at).toLocaleTimeString('en-GB');
const shortPod = (name) => splitPodName(name).id || name;
const describe = (s) => (s.ok
  ? `${time(s.at)} · ${s.ms} ms · served by ${shortPod(s.pod)}`
  : `${time(s.at)} · failed: ${s.reason}`);

const Stat = ({ label, value, hint }) => (
  <div className="min-w-0">
    <p className="text-xs text-gray-500">{label}</p>
    <p className="text-lg font-semibold text-gray-900 truncate" title={hint}>{value}</p>
  </div>
);

export default function LiveTraffic({ samples, unsupported = false, compact = false }) {
  const [hovered, setHovered] = useState(null);
  if (unsupported) {
    return (
      <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 text-sm text-gray-600">
        Live traffic needs a newer backend image. Rebuild and redeploy the backend to see it.
      </section>
    );
  }

  const s = summarise(samples);
  const scale = trafficScale(samples);

  return (
    <section className={`bg-white rounded-lg shadow-sm border border-gray-200 h-full ${compact ? 'p-4' : 'p-4 sm:p-6'}`} aria-label="Live traffic">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Live Traffic</h2>
          {!compact && <p className="text-xs text-gray-500">One real request a second: frontend → Service → backend pod → Postgres</p>}
        </div>
        <p role="status" className={`flex items-center gap-1.5 text-sm font-medium ${s.failing ? 'text-red-700' : 'text-green-700'}`}>
          {samples.length === 0 ? <span className="text-gray-500">Starting…</span>
            : s.failing ? <><XCircle className="w-4 h-4" /> Failing: {s.failing}</>
              : <><CheckCircle2 className="w-4 h-4" /> Requests succeeding</>}
        </p>
      </div>

      <div className={`grid gap-3 mb-3 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
        <Stat label="Success, last 15" value={s.successRate === null ? '–' : `${s.successRate}%`} />
        <Stat label="Slowest, last 15" value={s.slowest === null ? '–' : `${s.slowest} ms`} hint={s.median === null ? undefined : `Median ${s.median} ms`} />
        <Stat label="Served by" value={s.pods.length ? s.pods.map(shortPod).join(', ') : '–'} hint={s.pods.join(', ')} />
        <Stat label="Counter in Postgres" value={s.hits === null ? '–' : s.hits.toLocaleString('en-US')} hint="Stored in the database. It survives a Postgres restart." />
      </div>

      <TrafficBars samples={samples} hovered={hovered} onHover={setHovered} className={compact ? 'h-14' : 'h-20'} />
      <div className="flex flex-wrap justify-between gap-x-4 mt-1.5 text-xs text-gray-600 min-h-[1.25rem]">
        {hovered ? <span>{describe(hovered)}</span> : (
          <span className="flex flex-wrap gap-x-3">
            <span><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ backgroundColor: OK_COLOR }} />OK, height = response time (top = {scale} ms)</span>
            <span><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ backgroundColor: FAILED_COLOR }} />Failed</span>
          </span>
        )}
      </div>
      {!compact && samples.length > 0 && (
        <details className="mt-2 text-xs text-gray-600">
          <summary className="cursor-pointer">Last 10 requests as text</summary>
          <ul className="mt-1 font-mono">{samples.slice(-10).reverse().map((x) => <li key={x.at}>{describe(x)}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
