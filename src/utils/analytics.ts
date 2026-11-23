import type { VoteChoice } from './validation';

export type TeamRole = 'admin' | 'coordinator' | 'viewer';

export interface VoteRecord {
  id: string;
  uid: string;
  choice: VoteChoice;
  campus: string;
  referralCode: string;
  createdAtMs: number;
  serverVerifiedIP?: string | null;
}

export interface ProblemRecord {
  id: string;
  uid: string;
  problemText: string;
  campus: string;
  referralCode: string;
  createdAtMs: number;
}

export interface ReferralRecord {
  referralCode: string;
  memberName: string;
  active: boolean;
  createdAtMs: number;
}

export interface TeamMemberRecord {
  uid: string;
  name: string;
  email?: string;
  role: TeamRole;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReferralStats {
  referralCode: string;
  memberName: string;
  active: boolean;
  totalVotes: number;
  agreeVotes: number;
  disagreeVotes: number;
  problemCount: number;
}

export interface DashboardSummary {
  totalVotes: number;
  agreeVotes: number;
  disagreeVotes: number;
  agreePercent: number;
  disagreePercent: number;
  totalProblems: number;
  totalReferrals: number;
  activeReferrals: number;
  directVotes: number;
  referredVotes: number;
  duplicateIpGroups: number;
}

export function computeDashboardSummary(
  votes: VoteRecord[],
  problems: ProblemRecord[],
  referrals: ReferralRecord[]
): DashboardSummary {
  const totalVotes = votes.length;
  let agreeVotes = 0;
  let disagreeVotes = 0;
  let directVotes = 0;
  let referredVotes = 0;
  const ipCounts = new Map<string, number>();

  for (const vote of votes) {
    if (vote.choice === 'Agree') agreeVotes++;
    else if (vote.choice === 'Disagree') disagreeVotes++;

    if (vote.referralCode && vote.referralCode.trim() !== '') {
      referredVotes++;
    } else {
      directVotes++;
    }

    if (vote.serverVerifiedIP) {
      ipCounts.set(vote.serverVerifiedIP, (ipCounts.get(vote.serverVerifiedIP) ?? 0) + 1);
    }
  }

  let duplicateIpGroups = 0;
  for (const count of ipCounts.values()) {
    if (count > 1) duplicateIpGroups++;
  }

  const agreePercent = totalVotes === 0 ? 0 : Math.round((agreeVotes / totalVotes) * 1000) / 10;
  const disagreePercent =
    totalVotes === 0 ? 0 : Math.round((disagreeVotes / totalVotes) * 1000) / 10;

  return {
    totalVotes,
    agreeVotes,
    disagreeVotes,
    agreePercent,
    disagreePercent,
    totalProblems: problems.length,
    totalReferrals: referrals.length,
    activeReferrals: referrals.filter((r) => r.active).length,
    directVotes,
    referredVotes,
    duplicateIpGroups,
  };
}

export function computeReferralStats(
  votes: VoteRecord[],
  problems: ProblemRecord[],
  referrals: ReferralRecord[]
): ReferralStats[] {
  const map = new Map<string, ReferralStats>();

  for (const ref of referrals) {
    map.set(ref.referralCode, {
      referralCode: ref.referralCode,
      memberName: ref.memberName,
      active: ref.active,
      totalVotes: 0,
      agreeVotes: 0,
      disagreeVotes: 0,
      problemCount: 0,
    });
  }

  for (const vote of votes) {
    const code = vote.referralCode || 'DIRECT';
    const existing = map.get(code) ?? {
      referralCode: code,
      memberName: code === 'DIRECT' ? 'Direct Campus Traffic' : 'Unlisted Code',
      active: true,
      totalVotes: 0,
      agreeVotes: 0,
      disagreeVotes: 0,
      problemCount: 0,
    };
    existing.totalVotes++;
    if (vote.choice === 'Agree') existing.agreeVotes++;
    else existing.disagreeVotes++;
    map.set(code, existing);
  }

  for (const prob of problems) {
    const code = prob.referralCode || 'DIRECT';
    const existing = map.get(code);
    if (existing) {
      existing.problemCount++;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalVotes - a.totalVotes);
}

export function buildIpFrequencyMap(votes: VoteRecord[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const vote of votes) {
    if (vote.serverVerifiedIP) {
      counts.set(vote.serverVerifiedIP, (counts.get(vote.serverVerifiedIP) ?? 0) + 1);
    }
  }
  return counts;
}

export function filterVotes(
  votes: VoteRecord[],
  options: {
    search?: string;
    choice?: 'ALL' | VoteChoice;
    referralCode?: string;
  }
): VoteRecord[] {
  const q = (options.search ?? '').trim().toLowerCase();
  const choiceFilter = options.choice ?? 'ALL';
  const refFilter = (options.referralCode ?? 'ALL').trim();

  return votes.filter((vote) => {
    if (choiceFilter !== 'ALL' && vote.choice !== choiceFilter) return false;
    if (refFilter === 'DIRECT' && vote.referralCode !== '') return false;
    if (refFilter !== 'ALL' && refFilter !== 'DIRECT' && vote.referralCode !== refFilter) {
      return false;
    }
    if (q) {
      const hay = [
        vote.uid,
        vote.choice,
        vote.referralCode || 'direct',
        vote.campus,
        vote.serverVerifiedIP ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterProblems(
  problems: ProblemRecord[],
  options: {
    search?: string;
    referralCode?: string;
  }
): ProblemRecord[] {
  const q = (options.search ?? '').trim().toLowerCase();
  const refFilter = (options.referralCode ?? 'ALL').trim();

  return problems.filter((prob) => {
    if (refFilter === 'DIRECT' && prob.referralCode !== '') return false;
    if (refFilter !== 'ALL' && refFilter !== 'DIRECT' && prob.referralCode !== refFilter) {
      return false;
    }
    if (q) {
      const hay = [prob.problemText, prob.referralCode || 'direct', prob.campus, prob.uid]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
