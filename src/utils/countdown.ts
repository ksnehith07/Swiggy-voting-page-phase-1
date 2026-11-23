import { VOTING_DEADLINE_MS } from './constants';

export interface CountdownSnapshot {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
  remainingMs: number;
  isClosed: boolean;
}

export interface ServerTimeAnchor {
  anchorServerMs: number;
  anchorPerfMs: number;
}

export function isVotingClosedAt(
  serverNowMs: number,
  deadlineMs: number = VOTING_DEADLINE_MS
): boolean {
  return serverNowMs >= deadlineMs;
}

export function computeSyncedServerTimeMs(
  anchor: ServerTimeAnchor,
  currentPerfMs: number
): number {
  const elapsed = Math.max(0, currentPerfMs - anchor.anchorPerfMs);
  return anchor.anchorServerMs + elapsed;
}

export function computeCountdownSnapshot(
  serverNowMs: number,
  deadlineMs: number = VOTING_DEADLINE_MS
): CountdownSnapshot {
  const closed = isVotingClosedAt(serverNowMs, deadlineMs);
  const remainingMs = closed ? 0 : Math.max(0, deadlineMs - serverNowMs);
  const totalSeconds = Math.floor(remainingMs / 1000);

  const daysNum = Math.floor(totalSeconds / 86400);
  const hoursNum = Math.floor((totalSeconds % 86400) / 3600);
  const minutesNum = Math.floor((totalSeconds % 3600) / 60);
  const secondsNum = totalSeconds % 60;

  const days = String(daysNum).padStart(2, '0');
  const hours = String(hoursNum).padStart(2, '0');
  const minutes = String(minutesNum).padStart(2, '0');
  const seconds = String(secondsNum).padStart(2, '0');

  return {
    days,
    hours,
    minutes,
    seconds,
    formatted: `${days} : ${hours} : ${minutes} : ${seconds}`,
    remainingMs,
    isClosed: closed,
  };
}

export function computeRollUpSnapshot(
  target: CountdownSnapshot,
  progress: number
): CountdownSnapshot {
  if (target.isClosed || progress >= 1) {
    return target;
  }
  const clamped = Math.max(0, Math.min(1, progress));
  const eased = 1 - Math.pow(1 - clamped, 3);

  const days = String(Math.round(Number(target.days) * eased)).padStart(2, '0');
  const hours = String(Math.round(Number(target.hours) * eased)).padStart(2, '0');
  const minutes = String(Math.round(Number(target.minutes) * eased)).padStart(2, '0');
  const seconds = String(Math.round(Number(target.seconds) * eased)).padStart(2, '0');

  return {
    days,
    hours,
    minutes,
    seconds,
    formatted: `${days} : ${hours} : ${minutes} : ${seconds}`,
    remainingMs: target.remainingMs,
    isClosed: false,
  };
}
