import { motion } from 'motion/react';
import type { VoteChoice } from '../utils/validation';
import { ShareVoteBlock } from './ShareVoteBlock';

interface VoteSuccessCardProps {
  choice: VoteChoice;
  referralCode: string;
  campus: string;
  votingClosed?: boolean;
}

export function VoteSuccessCard({
  choice,
  referralCode,
  campus,
  votingClosed = false,
}: VoteSuccessCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      data-testid="vote-success-card"
      className="py-4 sm:py-6 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="mx-auto w-16 h-16 sm:w-20 sm:h-20 relative flex items-center justify-center">
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1.25, opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="absolute inset-0 rounded-full bg-[#16A34A]/20"
        />
        <motion.div
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#16A34A] flex items-center justify-center"
        >
          <svg
            viewBox="0 0 36 36"
            className="w-8 h-8 sm:w-10 sm:h-10 text-white"
            fill="none"
            aria-hidden="true"
          >
            <motion.path
              d="M9 18.5L15.2 24.5L27.5 11.5"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.42, delay: 0.15, ease: 'easeOut' }}
            />
          </svg>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.25 }}
      >
        <h3 className="mt-4 sm:mt-6 font-display text-xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
          THANK YOU FOR YOUR VALUABLE VOTE!
        </h3>
        <p className="mt-2 text-sm sm:text-base text-neutral-600">
          Your response has been recorded successfully.
        </p>

        <div className="mt-6 pt-5 border-t border-neutral-200 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm text-neutral-600">
          <span>
            Recorded Choice:{' '}
            <strong className="font-semibold text-[#111111]">{choice.toUpperCase()}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Source:{' '}
            <strong className="font-mono font-semibold text-[#111111]">
              {referralCode || 'Direct'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>{campus}</span>
        </div>

        {!votingClosed && <ShareVoteBlock referralCode={referralCode} />}

        <p className="mt-4 text-xs text-neutral-500 max-w-md mx-auto">
          Voting is locked for this authenticated session to protect vote integrity.
        </p>
      </motion.div>
    </motion.div>
  );
}
