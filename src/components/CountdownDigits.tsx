import { AnimatePresence, motion } from 'motion/react';

export const FLIP_DOCK_TRANSITION = {
  duration: 0.68,
  ease: [0.22, 1, 0.36, 1] as const,
};

interface SegmentProps {
  value: string;
  label: string;
  isClosed: boolean;
  variant: 'hero' | 'header';
  animateFlip: boolean;
}

function CountdownSegment({
  value,
  label,
  isClosed,
  variant,
  animateFlip,
}: SegmentProps) {
  const isHero = variant === 'hero';

  return (
    <span
      title={label}
      className={`relative inline-flex items-center justify-center overflow-hidden font-mono font-bold tabular-nums select-none ${
        isHero
          ? 'min-w-[52px] sm:min-w-[84px] h-[52px] sm:h-[76px] px-2 sm:px-4 rounded-xl text-xl sm:text-4xl tracking-tight border'
          : 'min-w-[26px] sm:min-w-[34px] h-6 sm:h-7 px-1 sm:px-1.5 rounded-md text-[11px] sm:text-xs tracking-wider border'
      } ${
        isClosed
          ? 'bg-neutral-900/80 border-red-500/40 text-neutral-400'
          : 'bg-neutral-900 border-neutral-700/90 text-white shadow-inner'
      }`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/50 z-10"
      />
      {animateFlip ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={value}
            initial={{ y: isHero ? -10 : -5, opacity: 0.65 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: isHero ? 10 : 5, opacity: 0.65 }}
            transition={{ duration: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="inline-block leading-none"
          >
            {value}
          </motion.span>
        </AnimatePresence>
      ) : (
        <span className="inline-block leading-none">{value}</span>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

interface CountdownDigitsProps {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  isClosed: boolean;
  variant: 'hero' | 'header';
  animateFlip?: boolean;
  testId?: string;
}

export function CountdownDigits({
  days,
  hours,
  minutes,
  seconds,
  isClosed,
  variant,
  animateFlip = true,
  testId = 'countdown-timer',
}: CountdownDigitsProps) {
  const isHero = variant === 'hero';

  return (
    <motion.div
      layoutId="voting-countdown-digits"
      transition={{ layout: FLIP_DOCK_TRANSITION }}
      data-testid={testId}
      aria-live="off"
      className={`inline-flex items-center shrink-0 font-mono font-bold text-[#FC8019] ${
        isHero
          ? 'gap-1 sm:gap-3 text-lg sm:text-3xl'
          : 'gap-1 sm:gap-1.5 text-[11px] sm:text-xs'
      }`}
    >
      <CountdownSegment
        value={days}
        label="Days"
        isClosed={isClosed}
        variant={variant}
        animateFlip={animateFlip}
      />
      <span aria-hidden="true">:</span>
      <CountdownSegment
        value={hours}
        label="Hours"
        isClosed={isClosed}
        variant={variant}
        animateFlip={animateFlip}
      />
      <span aria-hidden="true">:</span>
      <CountdownSegment
        value={minutes}
        label="Minutes"
        isClosed={isClosed}
        variant={variant}
        animateFlip={animateFlip}
      />
      <span aria-hidden="true">:</span>
      <CountdownSegment
        value={seconds}
        label="Seconds"
        isClosed={isClosed}
        variant={variant}
        animateFlip={animateFlip}
      />
    </motion.div>
  );
}
