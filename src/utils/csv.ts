import type { DashboardSummary, ProblemRecord, ReferralStats, VoteRecord } from './analytics';

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate spreadsheet formula injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatIsoTimestamp(ms: number): string {
  if (!ms || Number.isNaN(ms)) return '';
  return new Date(ms).toISOString();
}

export function buildVoteReportCsv(votes: VoteRecord[], includeIp: boolean): string {
  const headers = includeIp
    ? ['Vote UID', 'Choice', 'Referral Source', 'Campus', 'Submitted At (ISO)', 'Server Verified IP']
    : ['Vote UID', 'Choice', 'Referral Source', 'Campus', 'Submitted At (ISO)'];

  const rows = votes.map((vote) => {
    const base = [
      escapeCsvCell(vote.uid),
      escapeCsvCell(vote.choice),
      escapeCsvCell(vote.referralCode || 'DIRECT'),
      escapeCsvCell(vote.campus),
      escapeCsvCell(formatIsoTimestamp(vote.createdAtMs)),
    ];
    if (includeIp) {
      base.push(escapeCsvCell(vote.serverVerifiedIP || 'Not captured'));
    }
    return base.join(',');
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function buildProblemsReportCsv(problems: ProblemRecord[]): string {
  const headers = ['Problem ID', 'Submission UID', 'Problem Description', 'Referral Source', 'Campus', 'Submitted At (ISO)'];
  const rows = problems.map((p) =>
    [
      escapeCsvCell(p.id),
      escapeCsvCell(p.uid),
      escapeCsvCell(p.problemText),
      escapeCsvCell(p.referralCode || 'DIRECT'),
      escapeCsvCell(p.campus),
      escapeCsvCell(formatIsoTimestamp(p.createdAtMs)),
    ].join(',')
  );

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function buildSummaryReportCsv(
  summary: DashboardSummary,
  referralStats: ReferralStats[]
): string {
  const summaryLines = [
    ['Metric', 'Value'].map(escapeCsvCell).join(','),
    ['Total Votes', summary.totalVotes].map(escapeCsvCell).join(','),
    ['Agree Votes', summary.agreeVotes].map(escapeCsvCell).join(','),
    ['Disagree Votes', summary.disagreeVotes].map(escapeCsvCell).join(','),
    ['Agree Percentage', `${summary.agreePercent}%`].map(escapeCsvCell).join(','),
    ['Disagree Percentage', `${summary.disagreePercent}%`].map(escapeCsvCell).join(','),
    ['Total Campus Problems', summary.totalProblems].map(escapeCsvCell).join(','),
    ['Total Referral Links', summary.totalReferrals].map(escapeCsvCell).join(','),
    ['Active Referral Links', summary.activeReferrals].map(escapeCsvCell).join(','),
    ['Direct Votes', summary.directVotes].map(escapeCsvCell).join(','),
    ['Referred Votes', summary.referredVotes].map(escapeCsvCell).join(','),
    '',
    ['Referral Code', 'Team Member', 'Status', 'Total Votes', 'Agree', 'Disagree', 'Problems']
      .map(escapeCsvCell)
      .join(','),
    ...referralStats.map((r) =>
      [
        r.referralCode,
        r.memberName,
        r.active ? 'Active' : 'Inactive',
        r.totalVotes,
        r.agreeVotes,
        r.disagreeVotes,
        r.problemCount,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return '\uFEFF' + summaryLines.join('\r\n');
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
