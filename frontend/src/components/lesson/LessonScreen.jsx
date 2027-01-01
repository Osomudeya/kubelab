/**
 * LessonScreen — one lesson, one step at a time, with the live cluster always in view.
 * Predict → Shut down (each lesson has its own word for it, `act`) → Watch → Explain → Prove.
 * The second and third steps are one full-screen moment: the learner shuts something down, and sees what Kubernetes does.
 *
 * What is special about a lesson lives in its own hook (LIVE below), which returns:
 *   Stage, stage          the live view and its props
 *   started, recovered    has the learner broken something; has it healed at least once
 *   done, skip, cta       when the explanation unlocks, an optional shortcut, and the button's words
 *   waitingSince          when the current wait began, or null
 *   down, lost            is the shop down now; how many orders have failed
 *   control               something to press that isn't on the stage
 *   totals                pods this lesson stopped and brought back, for the last screen; some lessons stop none
 *   hint, problem, scores, events, pages, nudge
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { SIMULATIONS, SIM_ORDER } from '../../data/simulations';
import { LESSONS, storyOf } from '../../data/lessons';
import { loadCompleted, saveCompleted, saveTotals } from '../../lib/progress';
import { shuffle } from '../../lib/shuffle';
import { sound } from '../../lib/sound';
import ControlPlane from '../ControlPlane';
import { LatestEvent } from './EventStream';
import { Choice, Primary, Score, Text } from './parts';
import useKillPod from './useKillPod';
import useDrain from './useDrain';
import useKillAll from './useKillAll';
import { useDatabase, useMemory, useOverload, useReadiness } from './useIncident';

const LIVE = {
  'kill-pod': useKillPod, 'drain-node': useDrain, 'cpu-stress': useOverload, 'memory-stress': useMemory,
  'db-failure': useDatabase, 'kill-all-pods': useKillAll, 'fail-readiness': useReadiness,
};
const GIVE_UP_MS = 60000; // never trap a learner behind a cluster that is slow to recover

export default function LessonScreen({ simId, cluster, error, traffic, onExit, onFinish }) {
  const sim = SIMULATIONS[simId];
  const copy = LESSONS[simId];
  const useLive = LIVE[simId]; // never changes while this screen is open: App gives each lesson its own key
  const [step, setStep] = useState(0);
  const [muted, setMuted] = useState(sound.isMuted);
  const [page, setPage] = useState(0); // Explain has more than one screen
  const [inside, setInside] = useState(false); // the control plane screen
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState(null);
  const [slow, setSlow] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [tried, setTried] = useState([]);
  const [finished, setFinished] = useState(false); // this answer completed the course
  const [showInterview, setShowInterview] = useState(false);
  const headingRef = useRef(null);
  const story = storyOf(simId);
  const STEPS = ['Predict', copy.act, 'Watch', 'Explain', 'Prove'];
  const order = useMemo(() => shuffle(sim.quiz.options.map((_, i) => i)), [sim]);

  // Each new step starts at its heading, for the eye and for screen readers.
  const first = useRef(true);
  useEffect(() => {
    setReached((r) => Math.max(r, step));
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step, page]);

  const live = step === 1 || step === 2;
  const prediction = copy.predict.options.find((o) => o.id === guess);
  const play = useLive({ cluster, traffic, live, now, prediction, copy, tick: () => setNow(Date.now()) });
  const { Stage, started, down, done, waitingSince } = play;

  useEffect(() => { if (step === 1 && started) setStep(2); }, [step, started]);
  useEffect(() => {
    setSlow(false);
    if (!waitingSince) return undefined;
    const timer = setTimeout(() => setSlow(true), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [waitingSince]);

  // A clock for the seconds counters and for anything held on screen.
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [live]);

  useEffect(() => { if (down) sound.down(); }, [down]);
  useEffect(() => { if (play.lost) sound.fail(); }, [play.lost]);
  const toggleSound = () => { sound.unlock(); sound.setMuted(!muted); setMuted(!muted); };

  const stage = cluster
    ? <Stage {...play.stage} samples={traffic.samples} big={live} headingRef={live ? headingRef : undefined} onOrder={live ? traffic.send : undefined} />
    : <p className="text-base text-gray-200 text-center">{error ? `Can't read the cluster. ${error.message}` : 'Connecting to the cluster…'}</p>;
  const solved = tried.includes(sim.quiz.correct);

  const answer = (i) => {
    if (solved || tried.includes(i)) return;
    setTried((prev) => [...prev, i]);
    if (i !== sim.quiz.correct) return;
    const before = loadCompleted(SIM_ORDER);
    const after = new Set(before).add(simId);
    saveCompleted(after);
    if (play.totals && started) saveTotals(simId, play.totals);
    setFinished(after.size === SIM_ORDER.length && (before.size < after.size || !sim.next));
  };

  const heading = (text) => (
    <h1 ref={headingRef} tabIndex={-1} className="text-2xl md:text-3xl lg:text-4xl font-bold tracking-tight text-gray-900 leading-tight outline-none">{text}</h1>
  );
  const screen = step === 3 && play.pages ? play.pages[page] : null;

  const nav = (dark) => (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <button type="button" onClick={() => onExit()} className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm ${dark ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'}`}>
          <ArrowLeft className="w-4 h-4" /> All lessons
        </button>
        {step > 2
          ? <button type="button" onClick={() => setInside(true)} className="rounded-full bg-gray-950 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors">Look inside the control plane</button>
          : (
            <div className="flex items-center gap-2">
              <p className={`whitespace-nowrap text-sm ${dark ? 'text-gray-300' : 'text-gray-500'}`}>Lesson {sim.number} of {SIM_ORDER.length}{cluster && (cluster.mock ? ' · Simulated' : ' · Real cluster')}</p>
              {dark && (
                <button type="button" aria-pressed={muted} aria-label="Mute sounds" title={muted ? 'Sound is off' : 'Sound is on'} onClick={toggleSound} className="p-1.5 rounded-lg text-gray-200 hover:text-white hover:bg-gray-800">
                  {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
              )}
            </div>
          )}
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-1.5 md:gap-2" aria-label="Lesson steps">
        {STEPS.map((name, i) => {
          const canReopen = reached >= 3 && i >= 2 && i <= reached && i !== step;
          const text = dark
            ? (i === step ? 'font-semibold text-white' : canReopen ? 'text-blue-300 underline underline-offset-2' : 'text-gray-400')
            : (i === step ? 'font-semibold text-gray-900' : canReopen ? 'text-blue-700 underline underline-offset-2' : 'text-gray-500');
          return (
            <li key={name} aria-current={i === step ? 'step' : undefined}>
              <button type="button" disabled={!canReopen} onClick={() => { setPage(0); setStep(i); }} className="w-full text-left">
                <span className={`block h-1 rounded-full ${i <= reached ? (dark ? 'bg-blue-400' : 'bg-blue-600') : (dark ? 'bg-gray-700' : 'bg-gray-200')}`} />
                <span className={`mt-1.5 block whitespace-nowrap text-[11px] lg:text-xs ${text}`}>{name}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );

  if (live) {
    const explain = () => { setPage(0); setStep(3); };
    return (
      <div className={`min-h-screen flex flex-col px-4 sm:px-8 py-3 sm:py-5 transition-colors duration-700 ${down ? 'bg-red-950' : 'bg-gray-950'}`}>
        {nav(true)}
        <div className="flex-1 flex flex-col justify-center gap-3 sm:gap-4 py-2 sm:py-3">
          {stage}
          <div className="text-center min-h-[1.75rem]">
            {play.problem ? <p role="alert" className="text-base text-red-300">{play.problem}</p>
              : play.control ? play.control
              : play.hint ? <p className="text-sm sm:text-lg font-medium text-white">{play.hint}</p>
                : started ? <LatestEvent events={play.events} /> : null}
          </div>
          <div className={`mx-auto w-full max-w-3xl flex flex-wrap items-center justify-center gap-x-10 gap-y-4 transition-opacity duration-500 ${started ? '' : 'invisible'}`}>
            <div className="w-full sm:w-auto sm:flex-1 grid grid-cols-3 gap-4 text-center">
              {play.scores.map(([value, label, bad]) => <Score key={label} value={value} label={label} bad={bad} />)}
            </div>
            <div className="w-full sm:w-72 text-center">
              {play.skip
                ? <button type="button" onClick={explain} className="py-3.5 text-base text-gray-200 underline underline-offset-4 hover:text-white">{play.skip}</button>
                : <Primary onClick={explain} disabled={!done && !slow}>{done || !slow ? play.cta : 'Continue anyway'} <ArrowRight className="w-5 h-5" /></Primary>}
              {slow && !play.recovered && <p className="mt-3 text-sm text-gray-200">This is taking longer than usual. Check: <code className="font-mono">kubectl get pods -n kubelab</code></p>}
            </div>
          </div>
          {!started && !cluster?.mock && (
            <p className="text-center text-sm text-gray-300">Want to see it in your own terminal too? <code className="font-mono text-green-300 select-all">{sim.terminal.also.cmd}</code></p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white sm:grid sm:grid-cols-2">
      {inside && <ControlPlane simId={simId} events={play.events} onClose={() => setInside(false)} />}
      {/* Live view: right half on large screens. Phones show it above the question, then give the space to the lesson. */}
      <div className={`${step > 2 ? 'hidden sm:flex' : 'flex'} order-2 sticky top-0 z-10 sm:h-screen bg-gray-950 px-4 sm:px-5 md:px-8 lg:px-12 py-3 sm:py-4 sm:overflow-y-auto`}><div className="w-full m-auto">
        {stage}
      </div></div>

      <div className="sm:h-screen sm:overflow-y-auto flex flex-col px-5 md:px-8 lg:px-14 py-5 sm:py-8">
        {nav(false)}

        <div className="flex-1 flex flex-col sm:justify-center max-w-xl w-full py-7 sm:py-6 space-y-5">
          {step === 0 && (
            <>
              {heading(copy.title)}
              <Text>{copy.predict.intro(play)}</Text>
              <div>
                <p className="text-base sm:text-lg font-semibold text-gray-900 mb-3">{copy.predict.question(play)}</p>
                <div className="space-y-2.5">
                  {copy.predict.options.map((o) => (
                    <Choice key={o.id} onClick={() => { setGuess(o.id); setStep(1); }}>{o.label}</Choice>
                  ))}
                </div>
                <p className="mt-3 text-sm text-gray-500">Just guess. First you&apos;ll see what happens, then whether you were right.</p>
              </div>
            </>
          )}

          {screen && (
            <>
              {heading(screen.heading)}
              {screen.body}
              <div>
                <Primary onClick={() => (page < play.pages.length - 1 ? setPage(page + 1) : setStep(4))}>{screen.next ?? 'Check I\'ve got it'} <ArrowRight className="w-5 h-5" /></Primary>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              {heading(solved ? 'You\'ve got it' : sim.quiz.q)}
              <div className="space-y-2.5">
                {order.filter((i) => !solved || i === sim.quiz.correct).map((i) => (
                  <Choice key={i} state={tried.includes(i) ? (i === sim.quiz.correct ? 'right' : 'wrong') : null} disabled={solved || tried.includes(i)} onClick={() => answer(i)}>{sim.quiz.options[i]}</Choice>
                ))}
              </div>
              <div role="status">
                {tried.length > 0 && !solved && <p className="text-base text-gray-700">Not that one. {play.nudge}</p>}
                {solved && <Text>{story.learned}</Text>}
              </div>
              {solved && (
                <>
                  <div className="rounded-2xl bg-gray-950 p-4 sm:p-5 text-white">
                    <p className="text-lg sm:text-xl font-semibold leading-snug">{finished ? 'That was the last lesson. You have now seen all seven problems.' : sim.next ? story.then : 'You skipped a lesson. Play it to finish the course.'}</p>
                    <button type="button" onClick={() => { sound.unlock(); if (finished) onFinish(); else onExit(sim.next); }} className="mt-3 inline-flex items-center gap-2 rounded-full bg-blue-600 px-5 py-2.5 text-base font-semibold hover:bg-blue-500 transition-colors">
                      {finished ? 'Finish the course' : sim.next ? `Lesson ${sim.number + 1}: ${storyOf(sim.next).title}` : 'Back to your shop'} <ArrowRight className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">You can now answer this in an interview</p>
                    <p className="mt-1 text-lg font-semibold text-gray-900">{sim.interviewQuestion.replace(/"/g, '')}</p>
                    {showInterview ? <p className="mt-3 text-base text-gray-700 leading-relaxed">{sim.interviewAnswer}</p>
                      : <button type="button" onClick={() => setShowInterview(true)} className="mt-2 text-base font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4">Say it out loud, then compare</button>}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
