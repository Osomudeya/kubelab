/**
 * The first visit to the lab page: what is on it. "Start the first lesson" opens lesson 1.
 */

import { useState } from 'react';
import Modal from './Modal';
import { docLinks } from '../config/docLinks';

const ONBOARDING_KEY = 'kubelab_onboarding_seen';

export default function OnboardingModal({ onStartHere, mock = false }) {
  const [open, setOpen] = useState(() => {
    try { return !localStorage.getItem(ONBOARDING_KEY); } catch { return true; }
  });
  if (!open) return null;

  const dismiss = (start) => {
    try { localStorage.setItem(ONBOARDING_KEY, '1'); } catch {}
    setOpen(false);
    if (start) onStartHere?.();
  };

  return (
    <Modal title="How the lab works" onClose={() => dismiss(false)} width="max-w-lg">
      <ol className="list-decimal list-outside pl-5 space-y-3 text-sm text-gray-700 leading-relaxed">
        <li><strong>The numbers.</strong> Click one to see the command behind it, and its answer.</li>
        <li><strong>Your lessons.</strong> Each one opens in your coffee shop.</li>
        <li><strong>The live view.</strong> Below the lessons you see every order, pod and event as it happens.</li>
      </ol>
      {mock ? (
        <p className="mt-4 text-sm text-gray-700 leading-relaxed">This is a preview, and its pods are not real. To learn on real pods, <a href={docLinks.setupCluster} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">run it on a real cluster</a>.</p>
      ) : (
        <div className="mt-4 text-sm text-gray-700">
          <p className="mb-2">This is a real cluster. To see the same pods in your own terminal, run this:</p>
          <pre className="text-xs bg-gray-100 rounded-lg p-3 font-mono text-gray-800 overflow-x-auto">kubectl get pods -n kubelab -w</pre>
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-3 justify-end">
        <button type="button" onClick={() => dismiss(true)} className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors">Start the first lesson</button>
        <button type="button" onClick={() => dismiss(false)} className="px-4 py-2.5 text-sm text-gray-700 rounded-lg hover:bg-gray-100">Look around first</button>
      </div>
    </Modal>
  );
}
