import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Loader2, Plus } from 'lucide-react';
import type { ReferralStats } from '../../utils/analytics';
import { buildReferralUrl, resolvePublicAppOrigin } from '../../utils/validation';

interface ReferralManagerPanelProps {
  referralStats: ReferralStats[];
  canManageReferrals: boolean;
  onCreateReferral: (code: string, memberName: string) => Promise<void>;
  onToggleReferral: (code: string, nextActive: boolean) => Promise<void>;
}

export function ReferralManagerPanel({
  referralStats,
  canManageReferrals,
  onCreateReferral,
  onToggleReferral,
}: ReferralManagerPanelProps) {
  const [codeInput, setCodeInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const liveOrigin = resolvePublicAppOrigin(
    rawOrigin,
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreateReferral(codeInput, nameInput);
      setCodeInput('');
      setNameInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create referral link.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopy(code: string) {
    const url = buildReferralUrl(liveOrigin, code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setError(`Copy manually: ${url}`);
    }
  }

  async function handleToggle(code: string, currentActive: boolean) {
    setTogglingCode(code);
    setError(null);
    try {
      await onToggleReferral(code, !currentActive);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update referral status.');
    } finally {
      setTogglingCode(null);
    }
  }

  return (
    <div className="space-y-6">
      {canManageReferrals && (
        <motion.form
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          onSubmit={handleSubmit}
          className="bg-white border border-neutral-200 rounded-2xl p-6"
        >
          <h2 className="font-display text-lg font-bold text-[#111111]">
            Generate Team Referral Link
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-neutral-500">
            Create unique uppercase referral codes (3–24 alphanumeric characters). Only submitted
            votes count toward referral totals—page visits are never counted.
          </p>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label
                htmlFor="ref-code-input"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Referral Code
              </label>
              <input
                id="ref-code-input"
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter referral code"
                className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label
                htmlFor="ref-member-input"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Team Member Name
              </label>
              <input
                id="ref-member-input"
                type="text"
                required
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Team member full name"
                className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={submitting}
                data-testid="create-referral-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FC8019] hover:bg-[#E06808] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Create Link</span>
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-xs sm:text-sm text-red-600">
              {error}
            </p>
          )}
        </motion.form>
      )}

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#111111]">
              Referral-Wise Vote Attribution
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">
              Live vote and campus problem totals attributed per referral code.
            </p>
          </div>
          {liveOrigin && (
            <p className="text-[11px] font-mono text-neutral-500 truncate max-w-full sm:max-w-xs" title={liveOrigin}>
              Live base: {liveOrigin}
            </p>
          )}
        </div>

        {referralStats.length === 0 ? (
          <div className="p-10 text-center text-sm text-neutral-500">
            No referral links or attributed votes recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Team Member</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total Votes</th>
                  <th className="py-3 px-4 text-right">Agree</th>
                  <th className="py-3 px-4 text-right">Disagree</th>
                  <th className="py-3 px-4 text-right">Problems</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-sm">
                {referralStats.map((item) => {
                  const isManagedCode =
                    item.referralCode !== 'DIRECT' && item.memberName !== 'Unlisted Code';
                  const fullLiveUrl =
                    item.referralCode !== 'DIRECT' && liveOrigin
                      ? buildReferralUrl(liveOrigin, item.referralCode)
                      : null;
                  return (
                    <tr key={item.referralCode} className="hover:bg-neutral-50/80">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111111]">
                        <div>{item.referralCode}</div>
                        {fullLiveUrl && (
                          <div className="mt-0.5 text-[11px] font-normal text-neutral-500 truncate max-w-[220px]" title={fullLiveUrl}>
                            {fullLiveUrl}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-neutral-800">{item.memberName}</td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span
                          className={
                            item.active ? 'text-[#16A34A]' : 'text-neutral-500'
                          }
                        >
                          {item.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {item.totalVotes}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#16A34A] tabular-nums">
                        {item.agreeVotes}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-red-600 tabular-nums">
                        {item.disagreeVotes}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-neutral-700 tabular-nums">
                        {item.problemCount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {item.referralCode !== 'DIRECT' && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(item.referralCode)}
                              aria-label={`Copy referral link for ${item.referralCode}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-neutral-300 rounded-md hover:border-[#111111] transition-colors whitespace-nowrap"
                            >
                              {copiedCode === item.referralCode ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>
                          )}
                          {canManageReferrals && isManagedCode && (
                            <button
                              type="button"
                              disabled={togglingCode === item.referralCode}
                              onClick={() =>
                                void handleToggle(item.referralCode, item.active)
                              }
                              className="px-2.5 py-1.5 text-xs font-medium border border-neutral-300 rounded-md hover:bg-neutral-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              {item.active ? 'Disable' : 'Enable'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
