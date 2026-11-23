import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowDown, Clock, Lock } from 'lucide-react';
import { useVotingCountdown } from '../hooks/useVotingCountdown';
import { useCountdownDock } from '../contexts/CountdownDockContext';
import { computeRollUpSnapshot } from '../utils/countdown';
import {
  CAMPUS_SHORT_NAME,
  VOTING_CLOSED_MESSAGE,
  VOTING_DEADLINE_DISPLAY,
} from '../utils/constants';
import { CountdownDigits } from './CountdownDigits';

const ROLLUP_DURATION_MS = 550;

export function HeroCountdownOverlay() {
  const countdown = useVotingCountdown();
  const { isDocked, dockNow } = useCountdownDock();
  const prefersReducedMotion = useReducedMotion();

  const [rollProgress, setRollProgress] = useState<number>(() =>
    prefersReducedMotion ? 1 : 0
  );

  useEffect(() => {
    if (isDocked || prefersReducedMotion) {
      setRollProgress(1);
      return;
    }

    let frameId = 0;
    const startMs = performance.now();

    const step = (nowMs: number) => {
      const elapsed = nowMs - startMs;
      const next = Math.min(1, elapsed / ROLLUP_DURATION_MS);
      setRollProgress(next);
      if (next < 1) {
        frameId = window.requestAnimationFrame(step);
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isDocked, prefersReducedMotion]);

  const displayed = computeRollUpSnapshot(countdown, rollProgress);

  return (
    <>
      <AnimatePresence>
        {!isDocked && (
          <motion.div
            key="hero-countdown-veil"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
            className="fixed inset-x-0 top-[93px] sm:top-[105px] bottom-0 z-20 bg-[#FAFAFA]/92 pointer-events-none"
          />
        )}
      </AnimatePresence>

      {!isDocked && (
        <div
          data-testid="countdown-hero-stage"
          className="fixed inset-x-0 top-[93px] sm:top-[105px] bottom-0 z-30 flex items-center justify-center px-4 pointer-events-none"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
            role="region"
            aria-label={
              displayed.isClosed
                ? VOTING_CLOSED_MESSAGE
                : `Voting closes ${VOTING_DEADLINE_DISPLAY}. Time remaining ${displayed.formatted}`
            }
            className="pointer-events-auto max-w-xl w-full bg-[#111111] text-white border border-neutral-800 rounded-2xl p-6 sm:p-10 shadow-2xl text-center"
          >
            <div className="inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#FC8019]">
              {displayed.isClosed ? (
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{CAMPUS_SHORT_NAME} · Campus Voting</span>
            </div>

            <h2 className="mt-2 font-display text-xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              {displayed.isClosed
                ? VOTING_CLOSED_MESSAGE
                : 'Campus Voting Closes In'}
            </h2>

            <div className="mt-5 sm:mt-7 flex flex-col items-center">
              <CountdownDigits
                days={displayed.days}
                hours={displayed.hours}
                minutes={displayed.minutes}
                seconds={displayed.seconds}
                isClosed={displayed.isClosed}
                variant="hero"
                animateFlip={rollProgress >= 1}
                testId="hero-countdown-timer"
              />

              <div
                aria-hidden="true"
                className="mt-2.5 inline-flex items-center gap-1 sm:gap-3 text-lg sm:text-3xl font-mono font-bold"
              >
                <span className="w-[52px] sm:w-[84px] text-center font-sans text-[10px] sm:text-xs font-medium text-neutral-400">
                  Days
                </span>
                <span className="opacity-0 select-none">:</span>
                <span className="w-[52px] sm:w-[84px] text-center font-sans text-[10px] sm:text-xs font-medium text-neutral-400">
                  Hours
                </span>
                <span className="opacity-0 select-none">:</span>
                <span className="w-[52px] sm:w-[84px] text-center font-sans text-[10px] sm:text-xs font-medium text-neutral-400">
                  Minutes
                </span>
                <span className="opacity-0 select-none">:</span>
                <span className="w-[52px] sm:w-[84px] text-center font-sans text-[10px] sm:text-xs font-medium text-neutral-400">
                  Seconds
                </span>
              </div>
            </div>

            <div className="mt-5 sm:mt-7 pt-4 sm:pt-5 border-t border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-neutral-300">
              <span>{VOTING_DEADLINE_DISPLAY}</span>
              <button
                type="button"
                onClick={dockNow}
                data-testid="hero-countdown-continue-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FC8019] hover:bg-[#E06808] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Continue to Vote</span>
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}
