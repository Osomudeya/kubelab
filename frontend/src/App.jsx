/**
 * KubeLab — App root
 *
 * #lesson/<id> is a lesson, #lab is the full lab, #finished is the end of the course, and anything else is the front page (Home).
 * Lab layout: Header → Cluster Overview → Lessons → Live Traffic → Cluster Map + Events Feed.
 */

import { useState, useEffect } from 'react';
import { Activity, Coffee, LineChart } from 'lucide-react';
import { useClusterStatus } from './hooks/useClusterStatus';
import { useTraffic } from './hooks/useTraffic';
import LiveTraffic from './components/LiveTraffic';
import ClusterOverview    from './components/ClusterOverview';
import SimulationPanel   from './components/SimulationPanel';
import ClusterMap        from './components/ClusterMap';
import EventsFeed        from './components/EventsFeed';
import OnboardingModal   from './components/OnboardingModal';
import Home              from './components/Home';
import Finish            from './components/Finish';
import LessonScreen      from './components/lesson/LessonScreen';
import { LESSONS } from './data/lessons';
import { SIM_ORDER } from './data/simulations';
import { loadCompleted } from './lib/progress';
import { isDatabaseDown } from './lib/cluster';
import { docLinks } from './config/docLinks';
import { getGrafanaUrl } from './utils/grafana';

// The page lives in the address, so Back and reload work.
const pageFromHash = () => {
  const [page, id] = window.location.hash.slice(1).split('/');
  return { lesson: page === 'lesson' && LESSONS[id] ? id : null, lab: page === 'lab', finished: page === 'finished' && loadCompleted(SIM_ORDER).size === SIM_ORDER.length };
};
const go = (hash) => { window.location.hash = hash; };
const openLesson = (id) => go(`lesson/${id}`);

function App() {
  const [{ lesson, lab, finished }, setPage] = useState(pageFromHash);
  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [lesson, lab, finished]);
  const { data, isLoading, error } = useClusterStatus(lesson !== null, 1000);

  const traffic = useTraffic();
  const mockMode = data?.data?.mock === true;
  const nodes = data?.data?.nodes;
  const pods  = data?.data?.pods;

  if (lesson) {
    return (
      <LessonScreen
        key={lesson}
        simId={lesson}
        cluster={data?.data}
        error={error}
        traffic={traffic}
        onExit={(next) => (next ? openLesson(next) : go(''))}
        onFinish={() => go('finished')}
      />
    );
  }

  if (finished) return <Finish traffic={traffic} onHome={() => go('')} />;

  if (!lab) return <Home traffic={traffic} cluster={data?.data} error={error} databaseOff={isDatabaseDown(data?.data) === true} onOpen={openLesson} onLab={() => go('lab')} onFinished={() => go('finished')} />;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Activity className="hidden sm:block w-7 h-7 text-blue-600" />
              <div>
                <h1 className="text-xl font-bold text-gray-900 leading-none">KubeLab</h1>
                <p className="hidden sm:block text-xs text-gray-500 mt-0.5">Kubernetes Failure Simulation Lab</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {data?.data?.mock === false && (
                <a href={getGrafanaUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-3 sm:px-4 py-2 text-sm font-semibold text-gray-800 hover:border-blue-600 hover:text-blue-700 whitespace-nowrap"><LineChart className="w-4 h-4" aria-hidden="true" /> <span className="sr-only sm:not-sr-only">Open Grafana</span></a>
              )}
              <button type="button" onClick={() => go('')} className="nudge inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-3 sm:px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap"><Coffee className="w-4 h-4" aria-hidden="true" /> Back to your shop</button>
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${isLoading ? 'bg-yellow-400 animate-pulse' : error ? 'bg-red-400' : 'bg-green-400'}`} />
                <span className="sr-only sm:not-sr-only text-sm text-gray-500">
                  {isLoading ? 'Connecting…' : error ? 'Error' : mockMode ? 'Simulated' : 'Live'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {mockMode && (
        <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-center text-sm text-amber-800">
          <strong className="font-semibold">This cluster is not real.</strong> It is a preview. KubeLab is made to run on a real cluster,
          where you see the same pods with kubectl and in Grafana.{' '}
          <a
            href={docLinks.setupCluster}
            target="_blank"
            rel="noreferrer"
            className="underline font-medium hover:text-amber-900"
          >
            Run it on a real cluster →
          </a>
        </div>
      )}

      <OnboardingModal mock={mockMode} onStartHere={() => openLesson('kill-pod')} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
            <strong className="font-semibold">Can&apos;t read the cluster. </strong>{error.message}
            <code className="block mt-1 text-xs bg-red-100 px-2 py-1 rounded">
              kubectl get pods -n kubelab -l app=backend
            </code>
          </div>
        )}

        {!error && !isLoading && data?.data && (nodes?.length === 0) && (pods?.length === 0) && !mockMode && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
            <strong className="font-semibold">Connected to backend but no pods found.</strong>
            {' '}Run <code className="text-xs bg-amber-100 px-1.5 py-0.5 rounded">kubectl get pods -n kubelab</code> to check deployment status. If nothing is deployed, run the deploy script from the README.
          </div>
        )}

        <ClusterOverview data={data} isLoading={isLoading} onOpenLesson={openLesson} />

        <SimulationPanel cluster={data?.data} onOpenLesson={openLesson} />

        <LiveTraffic {...traffic} />
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
          <div className="xl:col-span-3"><ClusterMap nodes={nodes} pods={pods} isLoading={isLoading} /></div>
          <div className="xl:col-span-2"><EventsFeed /></div>
        </div>

      </main>

      <footer className="mt-8 border-t border-gray-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <p className="text-center text-xs text-gray-500">
            {mockMode
              ? 'KubeLab preview. Nothing here touches a real cluster.'
              : 'KubeLab — every action calls the real Kubernetes API'}
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
