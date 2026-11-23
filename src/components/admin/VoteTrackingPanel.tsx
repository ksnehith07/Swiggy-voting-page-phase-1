import { useMemo, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import {
  buildIpFrequencyMap,
  filterVotes,
  type ReferralRecord,
  type VoteRecord,
} from '../../utils/analytics';
import type { VoteChoice } from '../../utils/validation';

interface VoteTrackingPanelProps {
  votes: VoteRecord[];
  referrals: ReferralRecord[];
  canViewPrivateIps: boolean;
}

export function VoteTrackingPanel({
  votes,
  referrals,
  canViewPrivateIps,
}: VoteTrackingPanelProps) {
  const [search, setSearch] = useState('');
  const [choiceFilter, setChoiceFilter] = useState<'ALL' | VoteChoice>('ALL');
  const [refFilter, setRefFilter] = useState('ALL');

  const ipFrequency = useMemo(() => buildIpFrequencyMap(votes), [votes]);

  const filtered = useMemo(
    () =>
      filterVotes(votes, {
        search,
        choice: choiceFilter,
        referralCode: refFilter,
      }),
    [votes, search, choiceFilter, refFilter]
  );

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#111111]">
            Vote Tracking Log
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">
            Showing <span className="font-mono font-semibold tabular-nums">{filtered.length}</span>{' '}
            of <span className="font-mono font-semibold tabular-nums">{votes.length}</span>{' '}
            verified submissions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UID, referral, IP..."
              aria-label="Search votes"
              className="pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none w-56"
            />
          </div>

          <select
            value={choiceFilter}
            onChange={(e) => setChoiceFilter(e.target.value as 'ALL' | VoteChoice)}
            aria-label="Filter by vote choice"
            className="px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
          >
            <option value="ALL">All Choices</option>
            <option value="Agree">Agree Only</option>
            <option value="Disagree">Disagree Only</option>
          </select>

          <select
            value={refFilter}
            onChange={(e) => setRefFilter(e.target.value)}
            aria-label="Filter by referral source"
            className="px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
          >
            <option value="ALL">All Sources</option>
            <option value="DIRECT">Direct Traffic</option>
            {referrals.map((r) => (
              <option key={r.referralCode} value={r.referralCode}>
                {r.referralCode} ({r.memberName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {!canViewPrivateIps && (
        <div className="px-5 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center gap-2 text-xs text-neutral-600">
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            Private server-captured IP signals are restricted strictly to authorized Admins.
          </span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-sm text-neutral-500">
          No vote records match the active filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                <th className="py-3 px-4">Voter Session UID</th>
                <th className="py-3 px-4">Choice</th>
                <th className="py-3 px-4">Referral Source</th>
                <th className="py-3 px-4">Campus</th>
                <th className="py-3 px-4">Submitted At</th>
                <th className="py-3 px-4 text-right">IP Signal (Admin)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-sm">
              {filtered.map((vote) => {
                const ip = vote.serverVerifiedIP;
                const ipRepeatCount = ip ? (ipFrequency.get(ip) ?? 1) : 0;
                return (
                  <tr key={vote.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-neutral-700 max-w-[180px] truncate">
                      {vote.uid}
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span
                        className={
                          vote.choice === 'Agree' ? 'text-[#16A34A]' : 'text-red-600'
                        }
                      >
                        {vote.choice}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-neutral-800">
                      {vote.referralCode || 'DIRECT'}
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-600 max-w-[220px] truncate">
                      {vote.campus}
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-600 tabular-nums whitespace-nowrap">
                      {new Date(vote.createdAtMs).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {!canViewPrivateIps ? (
                        <span className="text-neutral-400">Restricted</span>
                      ) : ip ? (
                        <span className="text-neutral-800">
                          {ip}
                          {ipRepeatCount > 1 ? ` · Shared (${ipRepeatCount}x)` : ''}
                        </span>
                      ) : (
                        <span className="text-neutral-400">Client TX</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
