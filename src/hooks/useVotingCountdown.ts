import { useEffect, useState } from 'react';
import { VOTING_DEADLINE_MS } from '../utils/constants';
import {
  computeCountdownSnapshot,
  computeSyncedServerTimeMs,
  type CountdownSnapshot,
  type ServerTimeAnchor,
} from '../utils/countdown';
import { fetchServerVotingStatus } from '../lib/votingService';

export interface VotingCountdownState extends CountdownSnapshot {
  isSyncedFromServer: boolean;
  syncWithServer: () => Promise<void>;
}

const RESYNC_INTERVAL_MS = 60_000;
const TICK_INTERVAL_MS = 250;

let deadlineMs = VOTING_DEADLINE_MS;
let anchor: ServerTimeAnchor = {
  anchorServerMs: Date.now(),
  anchorPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
};
let isSyncedFromServer = false;
let serverForcedClosed = false;
let lastFormatted = '';
let lastClosed = false;
let currentSnapshot: CountdownSnapshot = computeCountdownSnapshot(
  anchor.anchorServerMs,
  deadlineMs
);

type Listener = (state: {
  snapshot: CountdownSnapshot;
  isSyncedFromServer: boolean;
}) => void;

const listeners = new Set<Listener>();
let tickTimer: number | null = null;
let resyncTimer: number | null = null;
let inFlightSync: Promise<void> | null = null;
let visibilityBound = false;

function getEffectiveSnapshot(): CountdownSnapshot {
  const perfNow = typeof performance !== 'undefined' ? performance.now() : anchor.anchorPerfMs;
  const nowMs = computeSyncedServerTimeMs(anchor, perfNow);
  const raw = computeCountdownSnapshot(nowMs, deadlineMs);
  if (serverForcedClosed && !raw.isClosed) {
    return {
      days: '00',
      hours: '00',
      minutes: '00',
      seconds: '00',
      formatted: '00 : 00 : 00 : 00',
      remainingMs: 0,
      isClosed: true,
    };
  }
  return raw;
}

function notifyListeners(force = false): void {
  const next = getEffectiveSnapshot();
  if (!force && next.formatted === lastFormatted && next.isClosed === lastClosed) {
    return;
  }
  currentSnapshot = next;
  lastFormatted = next.formatted;
  lastClosed = next.isClosed;
  for (const listener of listeners) {
    listener({ snapshot: currentSnapshot, isSyncedFromServer });
  }
}

export async function syncVotingCountdownWithServer(): Promise<void> {
  if (inFlightSync) return inFlightSync;
  inFlightSync = (async () => {
    try {
      const status = await fetchServerVotingStatus();
      const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
      if (status.fromServer) {
        deadlineMs = status.deadlineMs;
        anchor = {
          anchorServerMs: status.serverNowMs,
          anchorPerfMs: perfNow,
        };
        isSyncedFromServer = true;
        serverForcedClosed = status.isClosed;
      } else if (!isSyncedFromServer) {
        deadlineMs = status.deadlineMs;
        anchor = {
          anchorServerMs: status.serverNowMs,
          anchorPerfMs: perfNow,
        };
        serverForcedClosed = status.isClosed;
      }
      notifyListeners(true);
    } finally {
      inFlightSync = null;
    }
  })();
  return inFlightSync;
}

function handleVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    void syncVotingCountdownWithServer();
  }
}

function ensureTimersStarted(): void {
  if (typeof window === 'undefined') return;

  if (tickTimer === null) {
    tickTimer = window.setInterval(() => {
      notifyListeners(false);
    }, TICK_INTERVAL_MS);
  }
  if (resyncTimer === null) {
    resyncTimer = window.setInterval(() => {
      void syncVotingCountdownWithServer();
    }, RESYNC_INTERVAL_MS);
  }
  if (!visibilityBound && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    visibilityBound = true;
  }
  if (!isSyncedFromServer) {
    void syncVotingCountdownWithServer();
  }
}

function stopTimersIfIdle(): void {
  if (listeners.size > 0 || typeof window === 'undefined') return;
  if (tickTimer !== null) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
  if (resyncTimer !== null) {
    window.clearInterval(resyncTimer);
    resyncTimer = null;
  }
  if (visibilityBound && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    visibilityBound = false;
  }
}

export function useVotingCountdown(): VotingCountdownState {
  const [state, setState] = useState<{
    snapshot: CountdownSnapshot;
    isSyncedFromServer: boolean;
  }>(() => ({
    snapshot: getEffectiveSnapshot(),
    isSyncedFromServer,
  }));

  useEffect(() => {
    const listener: Listener = (next) => {
      setState(next);
    };
    listeners.add(listener);
    ensureTimersStarted();
    listener({ snapshot: getEffectiveSnapshot(), isSyncedFromServer });

    return () => {
      listeners.delete(listener);
      stopTimersIfIdle();
    };
  }, []);

  return {
    ...state.snapshot,
    isSyncedFromServer: state.isSyncedFromServer,
    syncWithServer: syncVotingCountdownWithServer,
  };
}
