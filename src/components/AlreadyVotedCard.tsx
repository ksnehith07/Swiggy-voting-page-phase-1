import { motion } from 'motion/react';
import { CheckCircle2, Loader2, Lock, RefreshCw } from 'lucide-react';
import type { ExistingVoteState } from '../lib/votingService';
import { ShareVoteBlock } from './ShareVoteBlock';

interface AlreadyVotedCardProps {
  vote: ExistingVoteState;
  isGoogleAccount?: boolean;
  accountEmail?: string | null;
  onSwitchToAnonymous?: () => void;
  switchingSession?: boolean;
  votingClosed?: boolean;
}

export function AlreadyVotedCard({
  vote,
  isGoogleAccount = false,
  accountEmail,
  onSwitchToAnonymous,
  switchingSession = false,
  votingClosed = false,
}: AlreadyVotedCardProps) {
  const formattedTime = new Date(vote.createdAtMs).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      data-testid="already-voted-card"
      className="py-2 sm:py-3"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.28, delay: 0.08 }}
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#16A34A]/10 text-[#16A34A] flex items-center justify-center shrink-0"
        >
          <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
        </motion.div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg sm:text-2xl font-bold text-[#111111]">
            You have already submitted your vote. Thank you!
          </h3>
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-neutral-600 leading-relaxed">
            Your voting account/session already has a recorded submission on{' '}
            <span className="font-medium text-[#111111]">{vote.campus}</span>. Voting and
            referral attribution are locked for this session.
          </p>

          <div className="mt-5 pt-4 border-t border-neutral-200 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-neutral-600">
            <span>
              Your Vote:{' '}
              <strong className="font-semibold text-[#111111]">
                {vote.choice.toUpperCase()}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Referral:{' '}
              <strong className="font-mono font-semibold text-[#111111]">
                {vote.referralCode || 'Direct'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formattedTime}</span>
          </div>

          {!votingClosed && <ShareVoteBlock referralCode={vote.referralCode} compact />}

          {isGoogleAccount && onSwitchToAnonymous && (
            <div className="mt-4 p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 text-xs sm:text-sm text-amber-950">
              <p className="font-medium">
                This vote is linked to your signed-in Google account
                {accountEmail ? ` (${accountEmail})` : ''}.
              </p>
              <p className="mt-1 text-amber-900">
                Using the same Google account across two devices shares one voting ID. If this is
                a different device, switch to an anonymous session for this device.
              </p>
              <button
                type="button"
                disabled={switchingSession}
                onClick={onSwitchToAnonymous}
                data-testid="switch-anonymous-btn"
                className="mt-2.5 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#111111] hover:bg-[#FC8019] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {switchingSession ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Use Anonymous Device Session</span>
              </button>
            </div>
          )}

          <div className="mt-4 flex items-start gap-2 text-xs text-neutral-500">
            <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Note: Firebase Authentication identifies a voting account/session to deter
              duplicate submissions rather than guaranteeing infallible physical-device
              identification.
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
