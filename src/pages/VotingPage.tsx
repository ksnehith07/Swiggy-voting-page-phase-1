import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  APP_TITLE,
  CAMPUS_FULL_LABEL,
  CAMPUS_SHORT_NAME,
  IDEA_STATEMENT,
  LIMITS,
  PROBLEM_QUESTION,
  PROJECT_FEATURES,
  VOTING_CLOSED_MESSAGE,
  VOTING_DEADLINE_DISPLAY,
  VOTING_QUESTION,
} from '../utils/constants';
import { summarizeVotingSession } from '../utils/session';
import { readLocalVoteReceipt } from '../utils/deviceLock';
import { resolveShareReferralCode, validateProblemText, type VoteChoice } from '../utils/validation';
import {
  AlreadyVotedError,
  checkDeviceAndVoteLock,
  ensureStudentSession,
  getReferralFromUrl,
  persistPendingReferral,
  readStoredPendingReferral,
  signInStudentWithGoogle,
  submitCampusProblem,
  submitStudentVote,
  subscribeToAuthUser,
  switchToAnonymousStudentSession,
  verifyActiveReferralCode,
  VotingClosedError,
  type ExistingVoteState,
} from '../lib/votingService';
import { useVotingCountdown } from '../hooks/useVotingCountdown';
import { TopNav } from '../components/TopNav';
import { HeroCountdownOverlay } from '../components/HeroCountdownOverlay';
import { VoteSuccessCard } from '../components/VoteSuccessCard';
import { AlreadyVotedCard } from '../components/AlreadyVotedCard';

export function VotingPage() {
  const location = useLocation();
  const countdown = useVotingCountdown();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [anonymousDisabled, setAnonymousDisabled] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [switchingSession, setSwitchingSession] = useState(false);

  const [referralCode, setReferralCode] = useState<string>('');
  const [referralMemberName, setReferralMemberName] = useState<string | undefined>(undefined);
  const [referralNotice, setReferralNotice] = useState<string | null>(null);

  const [existingVote, setExistingVote] = useState<ExistingVoteState | null>(null);
  const [lockedByDevice, setLockedByDevice] = useState(false);
  const [justVoted, setJustVoted] = useState<ExistingVoteState | null>(null);
  const [voteSubmitting, setVoteSubmitting] = useState<VoteChoice | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);

  const [problemText, setProblemText] = useState('');
  const [problemSubmitting, setProblemSubmitting] = useState(false);
  const [problemError, setProblemError] = useState<string | null>(null);
  const [problemSuccess, setProblemSuccess] = useState(false);

  // Preserve and verify referral code unless already locked by an existing vote
  useEffect(() => {
    if (existingVote) {
      setReferralCode(existingVote.referralCode);
      return;
    }

    const fromUrl = getReferralFromUrl(location.search);
    const candidate = fromUrl || readStoredPendingReferral();
    if (!candidate) {
      setReferralCode('');
      setReferralMemberName(undefined);
      setReferralNotice(null);
      return;
    }

    if (fromUrl) {
      persistPendingReferral(fromUrl);
    }

    let cancelled = false;
    void verifyActiveReferralCode(candidate).then((res) => {
      if (cancelled) return;
      if (res.valid) {
        setReferralCode(res.code);
        setReferralMemberName(res.memberName);
        setReferralNotice(null);
      } else {
        setReferralCode('');
        setReferralMemberName(undefined);
        if (fromUrl) {
          setReferralNotice(
            `Referral link "${fromUrl}" is inactive or unrecognized. Your response will be recorded as direct campus feedback.`
          );
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [location.search, existingVote]);

  // Initialize student auth session and check UID + device/browser vote locks
  useEffect(() => {
    let mounted = true;
    const safetyTimer = window.setTimeout(() => {
      if (mounted) {
        setAuthLoading(false);
      }
    }, 10000);

    // Immediate cross-storage browser lock check
    void readLocalVoteReceipt().then((receipt) => {
      if (!mounted || !receipt) return;
      setExistingVote(receipt);
      setLockedByDevice(true);
      setReferralCode(receipt.referralCode);
    });

    const unsubscribe = subscribeToAuthUser((firebaseUser) => {
      if (!mounted) return;
      if (firebaseUser) {
        setUser(firebaseUser);
        setAnonymousDisabled(false);
        setAuthError(null);
        void checkDeviceAndVoteLock(firebaseUser)
          .then(({ existingVote: vote, lockedByDevice: deviceLocked }) => {
            if (!mounted) return;
            setExistingVote(vote);
            setLockedByDevice(deviceLocked);
            if (vote) {
              setReferralCode(vote.referralCode);
            }
          })
          .catch((err) => {
            if (!mounted) return;
            console.error(err);
          })
          .finally(() => {
            if (mounted) {
              window.clearTimeout(safetyTimer);
              setAuthLoading(false);
            }
          });
      } else {
        void ensureStudentSession().then((res) => {
          if (!mounted) return;
          setUser(res.user);
          setAnonymousDisabled(res.anonymousDisabled);
          setAuthError(res.errorMessage ?? null);
          if (!res.user) {
            window.clearTimeout(safetyTimer);
            setAuthLoading(false);
          }
        });
      }
    });

    return () => {
      mounted = false;
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  async function handleRetrySession() {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await ensureStudentSession();
      setUser(res.user);
      setAnonymousDisabled(res.anonymousDisabled);
      setAuthError(res.errorMessage ?? null);
      if (res.user) {
        const lock = await checkDeviceAndVoteLock(res.user).catch(() => ({
          existingVote: null,
          lockedByDevice: false,
        }));
        setExistingVote(lock.existingVote);
        setLockedByDevice(lock.lockedByDevice);
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSwitchToAnonymousSession() {
    if (!user || user.isAnonymous || lockedByDevice) return;
    setSwitchingSession(true);
    setAuthError(null);
    setVoteError(null);
    try {
      const res = await switchToAnonymousStudentSession();
      setUser(res.user);
      setAnonymousDisabled(res.anonymousDisabled);
      setAuthError(res.errorMessage ?? null);
      setJustVoted(null);
      if (res.user) {
        const lock = await checkDeviceAndVoteLock(res.user).catch(() => ({
          existingVote: null,
          lockedByDevice: false,
        }));
        setExistingVote(lock.existingVote);
        setLockedByDevice(lock.lockedByDevice);
      } else {
        setExistingVote(null);
        setLockedByDevice(false);
      }
    } catch (error) {
      if (error instanceof AlreadyVotedError) {
        setExistingVote(error.existingVote);
        setLockedByDevice(true);
      } else {
        setAuthError(
          error instanceof Error
            ? error.message
            : 'Could not switch to an anonymous device session.'
        );
      }
    } finally {
      setSwitchingSession(false);
    }
  }

  async function handleGoogleFallback() {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const signedIn = await signInStudentWithGoogle();
      setUser(signedIn);
      setAnonymousDisabled(false);
      const lock = await checkDeviceAndVoteLock(signedIn);
      setExistingVote(lock.existingVote);
      setLockedByDevice(lock.lockedByDevice);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'Google sign-in could not be completed.'
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleVote(choice: VoteChoice) {
    setVoteError(null);
    if (countdown.isClosed) {
      setVoteError(VOTING_CLOSED_MESSAGE);
      return;
    }
    let activeUser = user;
    if (!activeUser) {
      const res = await ensureStudentSession();
      activeUser = res.user;
      setUser(res.user);
      setAnonymousDisabled(res.anonymousDisabled);
      setAuthError(res.errorMessage ?? null);
    }
    if (!activeUser) {
      setVoteError('Please initialize a verified voting session before submitting.');
      return;
    }
    if (existingVote || justVoted) {
      return;
    }

    setVoteSubmitting(choice);
    try {
      const candidateReferral =
        referralCode || getReferralFromUrl(location.search) || readStoredPendingReferral();
      const res = await submitStudentVote({
        user: activeUser,
        choice,
        referralCode: candidateReferral,
      });
      setJustVoted(res.vote);
      setLockedByDevice(true);
    } catch (error) {
      if (error instanceof VotingClosedError) {
        setVoteError(error.message || VOTING_CLOSED_MESSAGE);
        void countdown.syncWithServer();
      } else if (error instanceof AlreadyVotedError) {
        setExistingVote(error.existingVote);
        setLockedByDevice(true);
      } else {
        setVoteError(
          error instanceof Error ? error.message : 'Failed to submit vote. Please retry.'
        );
      }
    } finally {
      setVoteSubmitting(null);
    }
  }

  async function handleProblemSubmit(e: FormEvent) {
    e.preventDefault();
    setProblemError(null);
    setProblemSuccess(false);

    const check = validateProblemText(problemText);
    if (!check.valid) {
      setProblemError(check.error ?? 'Please enter a valid problem description.');
      return;
    }

    if (!user) {
      setProblemError('Please start a voting session above before submitting feedback.');
      return;
    }

    setProblemSubmitting(true);
    try {
      const lockedRef = existingVote?.referralCode ?? justVoted?.referralCode ?? referralCode;
      await submitCampusProblem({
        user,
        problemText: check.value!,
        referralCode: lockedRef,
      });
      setProblemText('');
      setProblemSuccess(true);
    } catch (error) {
      setProblemError(
        error instanceof Error
          ? error.message
          : 'Could not submit your response. Please try again.'
      );
    } finally {
      setProblemSubmitting(false);
    }
  }

  const effectiveReferral =
    existingVote?.referralCode ?? justVoted?.referralCode ?? referralCode;
  const charProgress = Math.min(1, problemText.length / LIMITS.PROBLEM_MAX);
  const sessionSummary = summarizeVotingSession({
    uid: user?.uid,
    isAnonymous: user?.isAnonymous,
    email: user?.email,
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111111]">
      <TopNav />
      <HeroCountdownOverlay />

      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-10 space-y-8 sm:space-y-12">
        {/* Compact Campus Attribution Header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="border-b border-neutral-200 pb-3.5 sm:pb-6"
        >
          <p className="text-[11px] sm:text-sm font-semibold text-[#FC8019]">
            {CAMPUS_SHORT_NAME} · Independent Student Concept
          </p>
          <h1 className="mt-1 sm:mt-1.5 font-display text-xl sm:text-4xl font-extrabold tracking-tight text-[#111111] [text-wrap:balance]">
            {APP_TITLE}
          </h1>
          <div className="mt-1.5 sm:mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-600">
            <span>{CAMPUS_FULL_LABEL}</span>
            {effectiveReferral && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Ref:{' '}
                  <strong className="font-mono font-semibold text-[#111111]">
                    {effectiveReferral}
                  </strong>
                  {referralMemberName ? ` (${referralMemberName})` : ''}
                </span>
              </>
            )}
          </div>
          {referralNotice && (
            <p className="mt-1.5 text-xs text-neutral-500">{referralNotice}</p>
          )}
        </motion.div>

        {/* SECTION A – OUR IDEA (VOTE) */}
        <motion.section
          id="idea"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-[#FC8019] uppercase">
                Section A
              </p>
              <h2 className="mt-0.5 font-display text-xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                01. Our Idea
              </h2>
            </div>
            <span className="text-[11px] sm:text-sm text-neutral-500">
              One vote per session
            </span>
          </div>

          <div className="mt-3 sm:mt-5 bg-white border border-neutral-200 rounded-2xl p-4 sm:p-10">
            <blockquote className="text-[15px] sm:text-xl font-medium text-[#111111] leading-snug sm:leading-relaxed">
              “{IDEA_STATEMENT}”
            </blockquote>

            <div className="mt-4 pt-3.5 sm:mt-7 sm:pt-6 border-t border-neutral-200">
              <h3 className="font-display text-[11px] sm:text-sm font-bold uppercase tracking-wider text-neutral-500">
                Project Features
              </h3>
              <ul className="mt-2.5 sm:mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 sm:gap-y-2.5">
                {PROJECT_FEATURES.map((feature, index) => (
                  <motion.li
                    key={feature}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: 0.26,
                      delay: 0.08 + index * 0.04,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    whileHover={{ x: 4 }}
                    className="flex items-center sm:items-start gap-2.5 sm:gap-3 py-0.5 sm:py-1.5 text-[13px] sm:text-base text-neutral-800"
                  >
                    <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-[#FC8019]/12 text-[#E06808] font-mono text-[11px] sm:text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                      0{index + 1}
                    </span>
                    <span>{feature}</span>
                  </motion.li>
                ))}
              </ul>
            </div>

            <div
              id="vote-box"
              className="scroll-mt-24 mt-4 pt-4 sm:mt-8 sm:pt-8 border-t border-neutral-200"
            >
              {countdown.isClosed && (
                <div
                  role="status"
                  data-testid="voting-closed-banner"
                  className="mb-4 p-3.5 sm:p-4 bg-[#111111] text-white border border-neutral-800 rounded-xl flex items-start gap-3"
                >
                  <Lock className="w-5 h-5 text-[#FC8019] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-display text-sm sm:text-base font-bold text-white">
                      {VOTING_CLOSED_MESSAGE}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-300">
                      Voting ended on {VOTING_DEADLINE_DISPLAY}. Previously submitted votes remain preserved and no new votes are accepted.
                    </p>
                  </div>
                </div>
              )}

              <AnimatePresence mode="wait">
                {authLoading ? (
                  <motion.div
                    key="auth-loading"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="py-8 flex flex-col items-center justify-center text-neutral-500"
                    aria-live="polite"
                  >
                    <Loader2 className="w-6 h-6 animate-spin text-[#FC8019]" aria-hidden="true" />
                    <p className="mt-2.5 text-sm">Verifying your voting session...</p>
                  </motion.div>
                ) : justVoted ? (
                  <motion.div
                    key="just-voted"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <VoteSuccessCard
                      choice={justVoted.choice}
                      referralCode={resolveShareReferralCode({
                        voteReferralCode: justVoted.referralCode,
                        activeReferralCode: referralCode,
                        urlReferralCode: getReferralFromUrl(location.search),
                      })}
                      campus={justVoted.campus}
                      votingClosed={countdown.isClosed}
                    />
                  </motion.div>
                ) : existingVote ? (
                  <motion.div
                    key="already-voted"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <AlreadyVotedCard
                      vote={{
                        ...existingVote,
                        referralCode: resolveShareReferralCode({
                          voteReferralCode: existingVote.referralCode,
                          activeReferralCode: referralCode,
                          urlReferralCode: getReferralFromUrl(location.search),
                        }),
                      }}
                      isGoogleAccount={sessionSummary.canSwitchToAnonymous && !lockedByDevice}
                      accountEmail={user?.email}
                      onSwitchToAnonymous={() => void handleSwitchToAnonymousSession()}
                      switchingSession={switchingSession}
                      votingClosed={countdown.isClosed}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="vote-buttons"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                  >
                    <h3 className="font-display text-lg sm:text-2xl font-bold text-[#111111]">
                      {VOTING_QUESTION}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-600">
                      {countdown.isClosed
                        ? VOTING_CLOSED_MESSAGE
                        : 'Tap one option below. Votes are final once submitted.'}
                    </p>

                    {sessionSummary.canSwitchToAnonymous && !lockedByDevice && !countdown.isClosed && (
                      <div className="mt-3 p-3 bg-neutral-50 border border-neutral-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-700">
                        <span>
                          Active session: <strong className="text-[#111111]">{sessionSummary.label}</strong>
                        </span>
                        <button
                          type="button"
                          disabled={switchingSession}
                          onClick={() => void handleSwitchToAnonymousSession()}
                          data-testid="switch-anonymous-pre-btn"
                          className="inline-flex items-center gap-1.5 font-semibold text-[#FC8019] hover:text-[#E06808] disabled:opacity-50"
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

                    {anonymousDisabled && !user && !countdown.isClosed && (
                      <div className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs sm:text-sm text-amber-950">
                        <p className="font-semibold">
                          Anonymous voting requires enabling Anonymous Sign-In in Firebase Auth
                        </p>
                        <p className="mt-1 text-amber-900">{authError}</p>
                        <button
                          type="button"
                          onClick={handleGoogleFallback}
                          className="mt-3 px-4 py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors"
                        >
                          Sign in with Google to Vote
                        </button>
                      </div>
                    )}

                    {!anonymousDisabled && !user && !countdown.isClosed && (
                      <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-900 flex items-start gap-2.5">
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="flex-1">
                          <p className="font-semibold">Session Initialization Error</p>
                          <p className="mt-0.5">
                            {authError ||
                              'Could not initialize a voting session on this browser/network yet.'}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRetrySession()}
                              data-testid="retry-session-btn"
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111111] hover:bg-[#FC8019] text-white text-xs font-semibold rounded-lg transition-colors"
                            >
                              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Retry Session</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleGoogleFallback()}
                              className="px-3.5 py-2 border border-red-300 bg-white hover:bg-red-100/60 text-red-950 text-xs font-semibold rounded-lg transition-colors"
                            >
                              Sign in with Google
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {voteError && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        role="alert"
                        className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-900 flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{voteError}</span>
                      </motion.div>
                    )}

                    <div className="mt-3.5 sm:mt-6 grid grid-cols-2 gap-2.5 sm:gap-4">
                      <motion.button
                        type="button"
                        whileHover={countdown.isClosed ? undefined : { y: -3, scale: 1.01 }}
                        whileTap={countdown.isClosed ? undefined : { scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                        disabled={Boolean(voteSubmitting) || !user || countdown.isClosed}
                        onClick={() => void handleVote('Agree')}
                        data-testid="vote-agree-btn"
                        className="group relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 px-3.5 py-3.5 sm:px-6 sm:py-5 rounded-xl bg-[#FC8019] hover:bg-[#E06808] disabled:opacity-50 disabled:cursor-not-allowed text-white font-display text-sm sm:text-lg font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                      >
                        <span className="flex items-center gap-2 sm:gap-3">
                          {voteSubmitting === 'Agree' ? (
                            <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ThumbsUp
                              className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-200 group-hover:-rotate-12 group-hover:scale-110"
                              aria-hidden="true"
                            />
                          )}
                          <span>AGREE</span>
                        </span>
                        <span className="text-[11px] sm:text-xs font-sans font-medium text-white/90">
                          Support Idea
                        </span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={countdown.isClosed ? undefined : { y: -3, scale: 1.01 }}
                        whileTap={countdown.isClosed ? undefined : { scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                        disabled={Boolean(voteSubmitting) || !user || countdown.isClosed}
                        onClick={() => void handleVote('Disagree')}
                        data-testid="vote-disagree-btn"
                        className="group relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 px-3.5 py-3.5 sm:px-6 sm:py-5 rounded-xl bg-[#111111] hover:bg-neutral-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-display text-sm sm:text-lg font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]"
                      >
                        <span className="flex items-center gap-2 sm:gap-3">
                          {voteSubmitting === 'Disagree' ? (
                            <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ThumbsDown
                              className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-110"
                              aria-hidden="true"
                            />
                          )}
                          <span>DISAGREE</span>
                        </span>
                        <span className="text-[11px] sm:text-xs font-sans font-medium text-neutral-300">
                          Do Not Support
                        </span>
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.section>

        {/* SECTION B – CAMPUS PROBLEMS */}
        <motion.section
          id="problems"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="scroll-mt-20 pb-4 sm:pb-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-[#FC8019] uppercase">
                Section B
              </p>
              <h2 className="mt-0.5 font-display text-xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                02. Campus Problems
              </h2>
            </div>
            <span className="text-[11px] sm:text-sm text-neutral-500">
              {CAMPUS_SHORT_NAME} night feedback
            </span>
          </div>

          <form
            onSubmit={handleProblemSubmit}
            className="mt-3 sm:mt-5 bg-white border border-neutral-200 rounded-2xl p-4 sm:p-10"
          >
            <label
              htmlFor="campus-problem-input"
              className="block font-display text-lg sm:text-2xl font-bold text-[#111111]"
            >
              {PROBLEM_QUESTION}
            </label>
            <p className="mt-1.5 text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Describe delivery cutoffs, hostel gate restrictions, high night surcharges, or
              limited food availability you experience on campus.
            </p>

            <textarea
              id="campus-problem-input"
              rows={4}
              maxLength={LIMITS.PROBLEM_MAX}
              value={problemText}
              onChange={(e) => {
                setProblemText(e.target.value);
                if (problemError) setProblemError(null);
                if (problemSuccess) setProblemSuccess(false);
              }}
              placeholder="Describe the challenges you face when ordering food on campus at night..."
              className="mt-4 sm:mt-5 w-full rounded-xl border border-neutral-300 bg-[#FAFAFA] px-3.5 py-3 sm:px-4 sm:py-3.5 text-base text-[#111111] placeholder:text-neutral-400 focus:bg-white focus:border-[#FC8019] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/20 transition-colors"
            />

            <div className="mt-2 h-1 w-full bg-neutral-100 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-[#FC8019] origin-left"
                animate={{ scaleX: charProgress }}
                transition={{ duration: 0.15 }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-xs text-neutral-500">
              <span>Minimum {LIMITS.PROBLEM_MIN} characters</span>
              <span className="font-mono tabular-nums">
                {problemText.length} / {LIMITS.PROBLEM_MAX}
              </span>
            </div>

            <AnimatePresence>
              {problemError && (
                <motion.div
                  key="problem-error"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  role="alert"
                  className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{problemError}</span>
                </motion.div>
              )}

              {problemSuccess && (
                <motion.div
                  key="problem-success"
                  initial={{ opacity: 0, scale: 0.98, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  role="status"
                  data-testid="problem-success-banner"
                  className="mt-4 p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs sm:text-sm text-emerald-950 flex items-center gap-2.5"
                >
                  <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" aria-hidden="true" />
                  <span>
                    Thank you! Your campus night-ordering problem has been recorded for our study.
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-5 sm:mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="text-[11px] sm:text-xs text-neutral-500">
                Attributed to:{' '}
                <span className="font-medium text-neutral-700">{CAMPUS_FULL_LABEL}</span>
                {effectiveReferral ? ` · Ref: ${effectiveReferral}` : ''}
              </div>

              <motion.button
                type="submit"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                disabled={problemSubmitting || !user}
                data-testid="submit-problem-btn"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 sm:py-3 bg-[#111111] hover:bg-[#FC8019] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm sm:text-base font-semibold rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]"
              >
                {problemSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Submit Problem</span>
                  </>
                )}
              </motion.button>
            </div>
          </form>
        </motion.section>
      </main>

      {/* Quiet Footer with Privacy & Disclaimer */}
      <footer className="bg-white border-t border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-neutral-600 leading-relaxed">
          <div>
            <p className="font-display font-bold text-[#111111] text-sm">
              {APP_TITLE} — {CAMPUS_SHORT_NAME}
            </p>
            <p className="mt-1.5">
              Independent student innovation concept developed for {CAMPUS_FULL_LABEL}. Not an
              official Swiggy product or corporate service.
            </p>
            <div className="mt-3">
              <Link
                to="/admin"
                className="font-semibold text-[#111111] hover:text-[#FC8019] underline underline-offset-4 transition-colors"
              >
                Admin &amp; Team Dashboard
              </Link>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FC8019] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#111111]">
                Privacy &amp; Voting Integrity Notice
              </p>
              <p className="mt-1">
                One vote is enforced per authenticated Firebase session UID (authentication
                identifies a voting account/session rather than an infallible physical device).
                When processed by our server endpoint, the request IP address is captured solely
                on the server with restricted admin access as a duplicate-detection signal—never
                blocking multiple students sharing campus Wi-Fi. No GPS coordinates are collected.
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
