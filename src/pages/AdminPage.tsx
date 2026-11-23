import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Loader2,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { TopNav } from '../components/TopNav';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { VoteTrackingPanel } from '../components/admin/VoteTrackingPanel';
import { ReferralManagerPanel } from '../components/admin/ReferralManagerPanel';
import { ProblemsPanel } from '../components/admin/ProblemsPanel';
import { TeamAccessPanel } from '../components/admin/TeamAccessPanel';
import {
  addOrUpdateTeamMember,
  createReferralLink,
  deleteProblemRecord,
  fetchPrivateIpForVotes,
  fetchUserAccessCapabilities,
  signInAdminWithEmail,
  signInAdminWithGoogle,
  signOutAdmin,
  subscribeProblems,
  subscribeReferrals,
  subscribeTeamMembers,
  subscribeVotes,
  toggleReferralActive,
  toggleTeamMemberAccess,
  updateTeamMemberRole,
} from '../lib/adminService';
import { subscribeToAuthUser } from '../lib/votingService';
import {
  computeDashboardSummary,
  computeReferralStats,
  type ProblemRecord,
  type ReferralRecord,
  type TeamMemberRecord,
  type TeamRole,
  type VoteRecord,
} from '../utils/analytics';
import {
  buildProblemsReportCsv,
  buildSummaryReportCsv,
  buildVoteReportCsv,
  triggerCsvDownload,
} from '../utils/csv';
import { CAMPUS_SHORT_NAME } from '../utils/constants';
import type { AccessCapabilities } from '../utils/permissions';

type AdminTab = 'votes' | 'referrals' | 'problems' | 'team';

export function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [capabilities, setCapabilities] = useState<AccessCapabilities | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);

  const [authMode, setAuthMode] = useState<'google' | 'email'>('google');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('votes');
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [privateIps, setPrivateIps] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<ProblemRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToAuthUser((firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser || firebaseUser.isAnonymous) {
        setCapabilities(null);
        setAccessLoading(false);
        return;
      }

      setAccessLoading(true);
      void fetchUserAccessCapabilities(firebaseUser)
        .then((caps) => {
          setCapabilities(caps);
        })
        .catch((err) => {
          console.error(err);
          setCapabilities(null);
        })
        .finally(() => {
          setAccessLoading(false);
        });
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || user.isAnonymous || !capabilities?.hasAccess) {
      return;
    }

    setDataError(null);
    const unsubVotes = subscribeVotes(
      (list) => setVotes(list),
      (err) => setDataError(err.message)
    );
    const unsubProblems = subscribeProblems(
      (list) => setProblems(list),
      (err) => setDataError(err.message)
    );
    const unsubReferrals = subscribeReferrals(
      (list) => setReferrals(list),
      (err) => setDataError(err.message)
    );

    let unsubTeam: () => void = () => undefined;
    if (capabilities.canManageTeam) {
      unsubTeam = subscribeTeamMembers(
        (list) => setTeamMembers(list),
        (err) => setDataError(err.message)
      );
    }

    return () => {
      unsubVotes();
      unsubProblems();
      unsubReferrals();
      unsubTeam();
    };
  }, [user, capabilities]);

  useEffect(() => {
    if (!capabilities?.canViewPrivateIps || votes.length === 0) {
      return;
    }
    const ids = votes.map((v) => v.uid);
    void fetchPrivateIpForVotes(ids).then((ipMap) => {
      setPrivateIps(ipMap);
    });
  }, [capabilities?.canViewPrivateIps, votes]);

  const votesWithIps = useMemo(
    () =>
      votes.map((v) => ({
        ...v,
        serverVerifiedIP: capabilities?.canViewPrivateIps
          ? (privateIps[v.uid] ?? null)
          : null,
      })),
    [votes, privateIps, capabilities?.canViewPrivateIps]
  );

  const summary = useMemo(
    () => computeDashboardSummary(votesWithIps, problems, referrals),
    [votesWithIps, problems, referrals]
  );

  const referralStats = useMemo(
    () => computeReferralStats(votesWithIps, problems, referrals),
    [votesWithIps, problems, referrals]
  );

  async function handleGoogleLogin() {
    setLoginError(null);
    setLoginBusy(true);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Google authentication failed.'
      );
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      await signInAdminWithEmail(emailInput, passwordInput);
      setPasswordInput('');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Email/password sign-in failed.'
      );
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleCopyUid(uid: string) {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  function handleDownloadVotes() {
    const csv = buildVoteReportCsv(votesWithIps, Boolean(capabilities?.canViewPrivateIps));
    triggerCsvDownload(`swiggy-campus-votes-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }

  function handleDownloadProblems() {
    const csv = buildProblemsReportCsv(problems);
    triggerCsvDownload(
      `swiggy-campus-problems-${new Date().toISOString().slice(0, 10)}.csv`,
      csv
    );
  }

  function handleDownloadSummary() {
    const csv = buildSummaryReportCsv(summary, referralStats);
    triggerCsvDownload(
      `swiggy-campus-summary-${new Date().toISOString().slice(0, 10)}.csv`,
      csv
    );
  }

  const isAuthenticatedNonAnon = Boolean(user && !user.isAnonymous);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111111]">
      <TopNav />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <AnimatePresence mode="wait">
          {!authReady || accessLoading ? (
            <motion.div
              key="admin-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="py-24 flex flex-col items-center justify-center text-neutral-500"
            >
              <Loader2 className="w-8 h-8 animate-spin text-[#FC8019]" aria-hidden="true" />
              <p className="mt-3 text-sm">Verifying Firebase authentication &amp; role claims...</p>
            </motion.div>
          ) : !isAuthenticatedNonAnon ? (
            <motion.div
              key="admin-signin"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-md mx-auto mt-8 bg-white border border-neutral-200 rounded-2xl p-8"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FC8019]">
                Protected Portal
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-extrabold text-[#111111] [text-wrap:balance]">
                Admin &amp; Team Sign-In
              </h1>
              <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
                Sign in with an authorized Firebase account to view live {CAMPUS_SHORT_NAME} vote
                analytics, referral attribution, and campus problem reports.
              </p>

              <div className="mt-6 flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('google');
                    setLoginError(null);
                  }}
                  className={`relative flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                    authMode === 'google'
                      ? 'text-[#111111]'
                      : 'text-neutral-600 hover:text-[#111111]'
                  }`}
                >
                  {authMode === 'google' && (
                    <motion.span
                      layoutId="admin-auth-mode-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-white rounded-md shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Google Sign-In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('email');
                    setLoginError(null);
                  }}
                  className={`relative flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                    authMode === 'email'
                      ? 'text-[#111111]'
                      : 'text-neutral-600 hover:text-[#111111]'
                  }`}
                >
                  {authMode === 'email' && (
                    <motion.span
                      layoutId="admin-auth-mode-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-white rounded-md shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Email &amp; Password</span>
                </button>
              </div>

              <AnimatePresence>
                {loginError && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    role="alert"
                    className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-900 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{loginError}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
                {authMode === 'google' ? (
                  <motion.div
                    key="auth-google"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="mt-6"
                  >
                    <motion.button
                      type="button"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      disabled={loginBusy}
                      onClick={() => void handleGoogleLogin()}
                      data-testid="admin-google-signin-btn"
                      className="w-full py-3 px-4 bg-[#111111] hover:bg-[#FC8019] disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                      {loginBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      <span>Continue with Google</span>
                    </motion.button>
                  </motion.div>
                ) : (
                  <motion.form
                    key="auth-email"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={handleEmailLogin}
                    className="mt-5 space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="admin-email"
                        className="block text-xs font-semibold text-neutral-700 mb-1.5"
                      >
                        Authorized Email
                      </label>
                      <input
                        id="admin-email"
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="name@domain.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-password"
                        className="block text-xs font-semibold text-neutral-700 mb-1.5"
                      >
                        Password
                      </label>
                      <input
                        id="admin-password"
                        type="password"
                        required
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
                      />
                    </div>
                    <motion.button
                      type="submit"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      disabled={loginBusy}
                      data-testid="admin-email-signin-btn"
                      className="w-full py-3 px-4 bg-[#FC8019] hover:bg-[#E06808] disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                      {loginBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      <span>Sign In</span>
                    </motion.button>
                  </motion.form>
                )}
              </AnimatePresence>
            </motion.div>
          ) : !capabilities?.hasAccess ? (
            <motion.div
              key="admin-unauthorized"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-lg mx-auto mt-8 bg-white border border-neutral-200 rounded-2xl p-8"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-[#FC8019] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h1 className="font-display text-xl font-bold text-[#111111]">
                    Access Not Provisioned
                  </h1>
                  <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
                    You are signed in as{' '}
                    <strong className="text-[#111111]">{user?.email || 'Firebase User'}</strong>,
                    but this account does not have active Admin or Team Member permissions.
                  </p>

                  <div className="mt-4 p-3.5 bg-neutral-50 border border-neutral-200 rounded-xl">
                    <div className="text-xs text-neutral-500">Your Firebase UID</div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <code className="font-mono text-xs text-[#111111] break-all">
                        {user?.uid}
                      </code>
                      <button
                        type="button"
                        onClick={() => user && void handleCopyUid(user.uid)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-neutral-300 rounded-md hover:border-[#111111] shrink-0"
                      >
                        {copiedUid ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy UID</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-neutral-500">
                    Share this UID with a project Admin to grant dashboard access under Team
                    Access.
                  </p>

                  <button
                    type="button"
                    onClick={() => void signOutAdmin()}
                    className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-neutral-300 rounded-lg hover:border-[#111111] transition-colors"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="admin-dashboard"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-8"
            >
              {/* Dashboard Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                    Campus Concept Analytics
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-neutral-600">
                    Signed in as <strong className="text-[#111111]">{user?.email}</strong> · Role:{' '}
                    <strong className="uppercase font-mono text-xs text-[#FC8019]">
                      {capabilities.role}
                    </strong>
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void signOutAdmin()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-neutral-300 hover:border-[#111111] text-sm font-semibold rounded-lg transition-colors self-start sm:self-auto whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </motion.button>
              </div>

              {dataError && (
                <div
                  role="alert"
                  className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-900 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{dataError}</span>
                </div>
              )}

              {/* 5 KPI Cards */}
              <section aria-label="Dashboard summary metrics">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.03 }}
                    whileHover={{ y: -2 }}
                    className="bg-white border border-neutral-200 rounded-xl p-5"
                  >
                    <div className="text-xs font-medium text-neutral-500">Total Votes</div>
                    <div className="mt-2 font-display text-3xl font-extrabold text-[#111111] tabular-nums">
                      <AnimatedNumber value={summary.totalVotes} />
                    </div>
                    <div className="mt-1 text-xs text-neutral-500 tabular-nums">
                      <AnimatedNumber value={summary.referredVotes} /> referred ·{' '}
                      <AnimatedNumber value={summary.directVotes} /> direct
                    </div>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.07 }}
                    whileHover={{ y: -2 }}
                    className="bg-white border border-neutral-200 rounded-xl p-5"
                  >
                    <div className="text-xs font-medium text-neutral-500">Agree Votes</div>
                    <div className="mt-2 font-display text-3xl font-extrabold text-[#16A34A] tabular-nums">
                      <AnimatedNumber value={summary.agreeVotes} />
                    </div>
                    <div className="mt-1 text-xs text-neutral-500 tabular-nums">
                      <AnimatedNumber value={summary.agreePercent} suffix="%" /> support
                    </div>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.11 }}
                    whileHover={{ y: -2 }}
                    className="bg-white border border-neutral-200 rounded-xl p-5"
                  >
                    <div className="text-xs font-medium text-neutral-500">Disagree Votes</div>
                    <div className="mt-2 font-display text-3xl font-extrabold text-red-600 tabular-nums">
                      <AnimatedNumber value={summary.disagreeVotes} />
                    </div>
                    <div className="mt-1 text-xs text-neutral-500 tabular-nums">
                      <AnimatedNumber value={summary.disagreePercent} suffix="%" /> opposed
                    </div>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.15 }}
                    whileHover={{ y: -2 }}
                    className="bg-white border border-neutral-200 rounded-xl p-5"
                  >
                    <div className="text-xs font-medium text-neutral-500">
                      Total Campus Problems
                    </div>
                    <div className="mt-2 font-display text-3xl font-extrabold text-[#111111] tabular-nums">
                      <AnimatedNumber value={summary.totalProblems} />
                    </div>
                    <div className="mt-1 text-xs text-neutral-500">Night ordering notes</div>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.19 }}
                    whileHover={{ y: -2 }}
                    className="bg-white border border-neutral-200 rounded-xl p-5 col-span-2 sm:col-span-1"
                  >
                    <div className="text-xs font-medium text-neutral-500">
                      Total Referral Links
                    </div>
                    <div className="mt-2 font-display text-3xl font-extrabold text-[#FC8019] tabular-nums">
                      <AnimatedNumber value={summary.totalReferrals} />
                    </div>
                    <div className="mt-1 text-xs text-neutral-500 tabular-nums">
                      <AnimatedNumber value={summary.activeReferrals} /> active
                    </div>
                  </motion.div>
                </div>
              </section>

              {/* CSV Export Toolbar & Tab Switcher */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div
                  role="tablist"
                  aria-label="Dashboard sections"
                  className="flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 rounded-xl self-start"
                >
                  {(
                    [
                      { id: 'votes', label: 'Votes' },
                      { id: 'referrals', label: 'Referral Links' },
                      { id: 'problems', label: 'Campus Problems' },
                      { id: 'team', label: 'Team Access' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        activeTab === tab.id
                          ? 'text-[#111111]'
                          : 'text-neutral-600 hover:text-[#111111]'
                      }`}
                    >
                      {activeTab === tab.id && (
                        <motion.span
                          layoutId="admin-active-tab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 bg-white rounded-lg shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleDownloadVotes}
                    data-testid="export-votes-csv"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-neutral-300 hover:border-[#111111] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Vote Report CSV</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleDownloadProblems}
                    data-testid="export-problems-csv"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-neutral-300 hover:border-[#111111] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Problems Report CSV</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleDownloadSummary}
                    data-testid="export-summary-csv"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111111] hover:bg-[#FC8019] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Overall Summary CSV</span>
                  </motion.button>
                </div>
              </div>

              {/* Active Tab Content */}
              <AnimatePresence mode="wait">
                {activeTab === 'votes' && (
                  <motion.div
                    key="tab-votes"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <VoteTrackingPanel
                      votes={votesWithIps}
                      referrals={referrals}
                      canViewPrivateIps={capabilities.canViewPrivateIps}
                    />
                  </motion.div>
                )}

                {activeTab === 'referrals' && (
                  <motion.div
                    key="tab-referrals"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ReferralManagerPanel
                      referralStats={referralStats}
                      canManageReferrals={capabilities.canManageReferrals}
                      onCreateReferral={async (code, memberName) => {
                        await createReferralLink({ referralCode: code, memberName });
                      }}
                      onToggleReferral={async (code, nextActive) => {
                        await toggleReferralActive(code, nextActive);
                      }}
                    />
                  </motion.div>
                )}

                {activeTab === 'problems' && (
                  <motion.div
                    key="tab-problems"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ProblemsPanel
                      problems={problems}
                      referrals={referrals}
                      canDeleteProblems={capabilities.canDeleteProblems}
                      onDeleteProblem={async (id) => {
                        await deleteProblemRecord(id);
                      }}
                    />
                  </motion.div>
                )}

                {activeTab === 'team' && (
                  <motion.div
                    key="tab-team"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <TeamAccessPanel
                      teamMembers={teamMembers}
                      canManageTeam={capabilities.canManageTeam}
                      currentRole={capabilities.role}
                      onAddOrUpdateMember={async (params) => {
                        await addOrUpdateTeamMember(params);
                      }}
                      onToggleMemberActive={async (uid, nextActive) => {
                        await toggleTeamMemberAccess(uid, nextActive);
                      }}
                      onChangeMemberRole={async (uid, role: TeamRole) => {
                        await updateTeamMemberRole(uid, role);
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
