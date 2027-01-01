/** What Kubernetes reported during the lesson: one quiet line live, the full log afterwards. */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import { eventKey, runEvents } from '../../lib/lessonRun';
import { splitPodName } from '../../lib/cluster';

const MEANING = {
  Killing: 'the old pod is being stopped',
  SuccessfulCreate: 'the ReplicaSet made a new pod',
  Scheduled: 'the new pod was given a node',
  Pulled: 'its image is ready',
  Created: 'its container was created',
  Started: 'its container is running',
  Unhealthy: 'it isn\'t answering its probe yet',
};

/** Events that were already there before the first kill don't belong to this run. */
export function useRunEvents(active, about) {
  const before = useRef(new Set());
  const { data } = useQuery({
    queryKey: ['clusterEvents'],
    queryFn: async () => (await api.get('/cluster/events?limit=50')).data,
    refetchInterval: 1000,
  });
  const all = data?.data?.events || [];
  useEffect(() => {
    if (!active) before.current = new Set(all.map(eventKey));
  });
  return active ? runEvents(all, before.current, about) : [];
}

/** Backend pods go by their ID alone; other pods keep their name, and a ReplicaSet loses its hash. */
const subject = ({ kind, object }) => {
  if (kind === 'ReplicaSet') return object.replace(/-[a-z0-9]{1,10}$/, '');
  if (kind !== 'Pod') return object;
  const { app, id } = splitPodName(object);
  return app === 'backend' && id ? id : [app, id].filter(Boolean).join(' ');
};

const Line = ({ event }) => (
  <>
    <span className={event.reason === 'Killing' || event.type === 'Warning' ? 'text-red-300' : 'text-green-300'}>{event.reason}</span>{' '}
    <span className="text-gray-100">{subject(event)}</span>
    {MEANING[event.reason] && <span className="text-gray-400"> # {event.kind === 'StatefulSet' ? 'the StatefulSet made a new pod' : MEANING[event.reason]}</span>}
  </>
);

export const LatestEvent = ({ events }) => (
  <p className="font-mono text-xs min-h-[1.2rem] truncate" aria-hidden="true">
    {events.length > 0 && <Line event={events[events.length - 1]} />}
  </p>
);

export default function EventLog({ events }) {
  return (
    <div className="rounded-xl bg-gray-950 px-4 py-3 font-mono text-xs leading-relaxed">
      <p className="text-gray-300"><span className="text-green-400">$</span> kubectl get events -n kubelab</p>
      <ul className="mt-1 max-h-48 overflow-y-auto" aria-label="Cluster events">
        {events.map((e) => <li key={eventKey(e)}><Line event={e} /></li>)}
      </ul>
    </div>
  );
}
