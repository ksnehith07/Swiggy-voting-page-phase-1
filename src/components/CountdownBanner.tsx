import { Clock, Lock } from 'lucide-react';
import { useVotingCountdown } from '../hooks/useVotingCountdown';
import { useCountdownDock } from '../contexts/CountdownDockContext';
import { VOTING_CLOSED_MESSAGE, VOTING_DEADLINE_DISPLAY } from '../utils/constants';
import { CountdownDigits } from './CountdownDigits';

export function CountdownBanner() {
  const { days, hours, minutes, seconds, formatted, isClosed } = useVotingCountdown();
  const { isDocked } = useCountdownDock();

  return (
    <div
      data-testid="countdown-banner"
      data-docked={isDocked ? 'true' : 'false'}
      aria-label={
        isClosed
          ? VOTING_CLOSED_MESSAGE
          : `Voting closes ${VOTING_DEADLINE_DISPLAY}. Time remaining ${formatted}`
      }
      className="w-full h-9 sm:h-10 bg-[#111111] text-white border-b border-neutral-800 flex items-center"
    >
      <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {isClosed ? (
            <Lock
              className="w-3.5 h-3.5 text-[#FC8019] shrink-0"
              aria-hidden="true"
            />
          ) : (
            <Clock
              className="w-3.5 h-3.5 text-[#FC8019] shrink-0"
              aria-hidden="true"
            />
          )}

          {isClosed ? (
            <span
              data-testid="header-closed-message"
              className="text-[11px] sm:text-xs font-semibold text-[#FC8019] truncate"
            >
              {VOTING_CLOSED_MESSAGE}
            </span>
          ) : (
            <span className="text-[11px] sm:text-xs font-medium text-neutral-200 truncate">
              <span className="text-[#FC8019] font-semibold">Closes:</span>{' '}
              <span className="hidden sm:inline">{VOTING_DEADLINE_DISPLAY}</span>
              <span className="sm:hidden">26 Nov · 3 PM IST</span>
            </span>
          )}
        </div>

        <div className="flex items-center justify-end min-w-[136px] sm:min-w-[172px] h-6 sm:h-7 shrink-0">
          {isDocked && (
            <CountdownDigits
              days={days}
              hours={hours}
              minutes={minutes}
              seconds={seconds}
              isClosed={isClosed}
              variant="header"
              animateFlip
              testId="countdown-timer"
            />
          )}
        </div>
      </div>
    </div>
  );
}
