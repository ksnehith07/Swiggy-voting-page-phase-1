import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import {
  filterProblems,
  type ProblemRecord,
  type ReferralRecord,
} from '../../utils/analytics';

interface ProblemsPanelProps {
  problems: ProblemRecord[];
  referrals: ReferralRecord[];
  canDeleteProblems: boolean;
  onDeleteProblem: (problemId: string) => Promise<void>;
}

export function ProblemsPanel({
  problems,
  referrals,
  canDeleteProblems,
  onDeleteProblem,
}: ProblemsPanelProps) {
  const [search, setSearch] = useState('');
  const [refFilter, setRefFilter] = useState('ALL');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      filterProblems(problems, {
        search,
        referralCode: refFilter,
      }),
    [problems, search, refFilter]
  );

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await onDeleteProblem(id);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#111111]">
            Campus Problems Management
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">
            <span className="font-mono font-semibold tabular-nums">{filtered.length}</span>{' '}
            of <span className="font-mono font-semibold tabular-nums">{problems.length}</span>{' '}
            student feedback entries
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
              placeholder="Search problem descriptions..."
              aria-label="Search campus problems"
              className="pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none w-60"
            />
          </div>

          <select
            value={refFilter}
            onChange={(e) => setRefFilter(e.target.value)}
            aria-label="Filter problems by referral source"
            className="px-3 py-2 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
          >
            <option value="ALL">All Sources</option>
            <option value="DIRECT">Direct Traffic</option>
            {referrals.map((r) => (
              <option key={r.referralCode} value={r.referralCode}>
                {r.referralCode}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-sm text-neutral-500">
          No campus problem submissions match your filters.
        </div>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {filtered.map((problem) => (
            <li key={problem.id} className="p-5 sm:p-6 hover:bg-neutral-50/60">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
                    <span className="font-mono font-semibold text-[#111111]">
                      {problem.referralCode || 'DIRECT'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(problem.createdAtMs).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{problem.campus}</span>
                  </div>
                  <p className="mt-2 text-sm sm:text-base text-[#111111] leading-relaxed whitespace-pre-wrap">
                    {problem.problemText}
                  </p>
                </div>

                {canDeleteProblems && (
                  <button
                    type="button"
                    disabled={deletingId === problem.id}
                    onClick={() => void handleDelete(problem.id)}
                    aria-label={`Remove problem entry ${problem.id}`}
                    className="p-2 text-neutral-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
