import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReferralUrl,
  buildShareVoteUrl,
  resolvePublicAppOrigin,
  resolveShareReferralCode,
  sanitizeReferralCode,
  validateMemberName,
  validateNewReferralCode,
  validateProblemText,
  validateVotePayload,
} from './validation';
import {
  buildIpFrequencyMap,
  computeDashboardSummary,
  computeReferralStats,
  filterProblems,
  filterVotes,
  type ProblemRecord,
  type ReferralRecord,
  type VoteRecord,
} from './analytics';
import {
  buildProblemsReportCsv,
  buildSummaryReportCsv,
  buildVoteReportCsv,
  escapeCsvCell,
} from './csv';
import { resolveAccessCapabilities } from './permissions';
import { summarizeVotingSession } from './session';
import {
  buildHardwareSignalString,
  extractCoarseOsFamily,
  sanitizeDeviceLockId,
  sha256HexSync,
} from './deviceLock';
import {
  computeCountdownSnapshot,
  computeRollUpSnapshot,
  computeSyncedServerTimeMs,
  isVotingClosedAt,
} from './countdown';
import {
  CAMPUS_FULL_LABEL,
  VOTING_DEADLINE_ISO,
  VOTING_DEADLINE_MS,
} from './constants';

test('validation: sanitizes and validates referral codes and URLs', () => {
  assert.equal(sanitizeReferralCode(' team01 '), 'TEAM01');
  assert.equal(sanitizeReferralCode('ref$#12!'), 'REF12');
  assert.equal(validateNewReferralCode('TEAM01').valid, true);
  assert.equal(validateNewReferralCode('A').valid, false);
  assert.equal(validateNewReferralCode('bad space').valid, false);
  assert.equal(buildReferralUrl('https://campus.example.com/', 'team01'), 'https://campus.example.com/?ref=TEAM01');
  assert.equal(
    resolvePublicAppOrigin('https://ais-dev-abc123.asia-southeast1.run.app/'),
    'https://ais-pre-abc123.asia-southeast1.run.app'
  );
  assert.equal(
    buildReferralUrl('https://ais-dev-abc123.asia-southeast1.run.app', 'link1'),
    'https://ais-pre-abc123.asia-southeast1.run.app/?ref=LINK1'
  );
  assert.equal(
    resolvePublicAppOrigin('https://ais-dev-abc123.asia-southeast1.run.app', 'https://vote.srmap.example/'),
    'https://vote.srmap.example'
  );
  assert.equal(
    buildShareVoteUrl('https://ais-dev-abc123.asia-southeast1.run.app', ''),
    'https://ais-pre-abc123.asia-southeast1.run.app/'
  );
  assert.equal(
    buildShareVoteUrl('https://ais-dev-abc123.asia-southeast1.run.app', 'team01'),
    'https://ais-pre-abc123.asia-southeast1.run.app/?ref=TEAM01'
  );
  assert.equal(
    resolveShareReferralCode({ voteReferralCode: 'TEAM01', activeReferralCode: 'TEAM02', urlReferralCode: 'TEAM03' }),
    'TEAM01'
  );
  assert.equal(
    resolveShareReferralCode({ voteReferralCode: '', activeReferralCode: 'TEAM02', urlReferralCode: 'TEAM03' }),
    'TEAM02'
  );
  assert.equal(
    resolveShareReferralCode({ voteReferralCode: '', activeReferralCode: '', urlReferralCode: 'team03' }),
    'TEAM03'
  );
});

test('validation: vote payload enforces UID, Agree/Disagree, and exact campus label', () => {
  const valid = validateVotePayload({
    uid: 'anon_user_123',
    choice: 'Agree',
    referralCode: 'team01',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.value?.campus, CAMPUS_FULL_LABEL);
  assert.equal(valid.value?.referralCode, 'TEAM01');

  const badChoice = validateVotePayload({
    uid: 'anon_user_123',
    choice: 'Neutral',
    referralCode: '',
  });
  assert.equal(badChoice.valid, false);

  const badUid = validateVotePayload({
    uid: 'bad uid!',
    choice: 'Disagree',
  });
  assert.equal(badUid.valid, false);
});

test('validation: problem text and member name enforce bounds', () => {
  assert.equal(validateProblemText('ok').valid, false);
  assert.equal(validateProblemText('No late night delivery after 11 PM at hostels').valid, true);
  assert.equal(validateProblemText('x'.repeat(2001)).valid, false);
  assert.equal(validateMemberName('A').valid, false);
  assert.equal(validateMemberName('Ravi Kumar').valid, true);
});

const sampleVotes: VoteRecord[] = [
  {
    id: 'u1',
    uid: 'u1',
    choice: 'Agree',
    campus: CAMPUS_FULL_LABEL,
    referralCode: 'TEAM01',
    createdAtMs: 1700000000000,
    serverVerifiedIP: '203.0.113.10',
  },
  {
    id: 'u2',
    uid: 'u2',
    choice: 'Agree',
    campus: CAMPUS_FULL_LABEL,
    referralCode: 'TEAM01',
    createdAtMs: 1700000005000,
    serverVerifiedIP: '203.0.113.10',
  },
  {
    id: 'u3',
    uid: 'u3',
    choice: 'Disagree',
    campus: CAMPUS_FULL_LABEL,
    referralCode: '',
    createdAtMs: 1700000010000,
    serverVerifiedIP: '198.51.100.4',
  },
];

const sampleProblems: ProblemRecord[] = [
  {
    id: 'p1',
    uid: 'u1',
    problemText: 'Food apps stop delivering to SRM AP gates after 11:30 PM.',
    campus: CAMPUS_FULL_LABEL,
    referralCode: 'TEAM01',
    createdAtMs: 1700000002000,
  },
  {
    id: 'p2',
    uid: 'u3',
    problemText: 'High delivery fees for single-person late-night orders.',
    campus: CAMPUS_FULL_LABEL,
    referralCode: '',
    createdAtMs: 1700000012000,
  },
];

const sampleReferrals: ReferralRecord[] = [
  { referralCode: 'TEAM01', memberName: 'Ananya', active: true, createdAtMs: 1699999000000 },
  { referralCode: 'TEAM02', memberName: 'Karthik', active: false, createdAtMs: 1699999100000 },
];

test('analytics: computes summary metrics, referral stats, and IP duplicate signals', () => {
  const summary = computeDashboardSummary(sampleVotes, sampleProblems, sampleReferrals);
  assert.equal(summary.totalVotes, 3);
  assert.equal(summary.agreeVotes, 2);
  assert.equal(summary.disagreeVotes, 1);
  assert.equal(summary.agreePercent, 66.7);
  assert.equal(summary.totalProblems, 2);
  assert.equal(summary.totalReferrals, 2);
  assert.equal(summary.activeReferrals, 1);
  assert.equal(summary.directVotes, 1);
  assert.equal(summary.referredVotes, 2);
  assert.equal(summary.duplicateIpGroups, 1);

  const ipMap = buildIpFrequencyMap(sampleVotes);
  assert.equal(ipMap.get('203.0.113.10'), 2);
  assert.equal(ipMap.get('198.51.100.4'), 1);

  const refStats = computeReferralStats(sampleVotes, sampleProblems, sampleReferrals);
  assert.equal(refStats[0]?.referralCode, 'TEAM01');
  assert.equal(refStats[0]?.totalVotes, 2);
  assert.equal(refStats[0]?.problemCount, 1);
});

test('analytics: search and filters isolate matching votes and problems', () => {
  assert.equal(filterVotes(sampleVotes, { choice: 'Disagree' }).length, 1);
  assert.equal(filterVotes(sampleVotes, { referralCode: 'TEAM01' }).length, 2);
  assert.equal(filterVotes(sampleVotes, { referralCode: 'DIRECT' }).length, 1);
  assert.equal(filterVotes(sampleVotes, { search: 'u2' }).length, 1);
  assert.equal(filterProblems(sampleProblems, { search: 'delivery fees' }).length, 1);
  assert.equal(filterProblems(sampleProblems, { referralCode: 'TEAM01' }).length, 1);
});

test('csv: builds BOM-prefixed Excel-safe CSV reports and strips IP for non-admins', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');

  const adminCsv = buildVoteReportCsv(sampleVotes, true);
  assert.equal(adminCsv.startsWith('\uFEFF'), true);
  assert.equal(adminCsv.includes('Server Verified IP'), true);
  assert.equal(adminCsv.includes('203.0.113.10'), true);

  const teamCsv = buildVoteReportCsv(sampleVotes, false);
  assert.equal(teamCsv.includes('Server Verified IP'), false);
  assert.equal(teamCsv.includes('203.0.113.10'), false);

  const probCsv = buildProblemsReportCsv(sampleProblems);
  assert.equal(probCsv.includes('High delivery fees'), true);

  const summary = computeDashboardSummary(sampleVotes, sampleProblems, sampleReferrals);
  const refStats = computeReferralStats(sampleVotes, sampleProblems, sampleReferrals);
  const summaryCsv = buildSummaryReportCsv(summary, refStats);
  assert.equal(summaryCsv.includes('Total Votes,3'), true);
  assert.equal(summaryCsv.includes('TEAM01,Ananya,Active,2,2,0,1'), true);
});

test('permissions: enforces strict separation between admin, team member, disabled member, and unverified spoof', () => {
  const spoofedAdmin = resolveAccessCapabilities({
    email: 'snehith.agentesports@gmail.com',
    emailVerified: false,
    isExplicitAdminDoc: false,
    teamMember: null,
  });
  assert.equal(spoofedAdmin.hasAccess, false);
  assert.equal(spoofedAdmin.isAdmin, false);

  const verifiedBootstrappedAdmin = resolveAccessCapabilities({
    email: 'snehith.agentesports@gmail.com',
    emailVerified: true,
    isExplicitAdminDoc: false,
    teamMember: null,
  });
  assert.equal(verifiedBootstrappedAdmin.isAdmin, true);
  assert.equal(verifiedBootstrappedAdmin.canViewPrivateIps, true);
  assert.equal(verifiedBootstrappedAdmin.canManageTeam, true);
  assert.equal(verifiedBootstrappedAdmin.canModifyVotes, false);

  const coordinator = resolveAccessCapabilities({
    email: 'member@srmap.edu.in',
    emailVerified: true,
    isExplicitAdminDoc: false,
    teamMember: {
      uid: 'tm1',
      name: 'Member',
      role: 'coordinator',
      active: true,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  });
  assert.equal(coordinator.hasAccess, true);
  assert.equal(coordinator.isAdmin, false);
  assert.equal(coordinator.canViewPrivateIps, false);
  assert.equal(coordinator.canManageTeam, false);
  assert.equal(coordinator.canManageReferrals, false);
  assert.equal(coordinator.canModifyVotes, false);

  const disabledMember = resolveAccessCapabilities({
    email: 'member@srmap.edu.in',
    emailVerified: true,
    isExplicitAdminDoc: false,
    teamMember: {
      uid: 'tm1',
      name: 'Member',
      role: 'admin',
      active: false,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  });
  assert.equal(disabledMember.hasAccess, false);
  assert.equal(disabledMember.isAdmin, false);
});

test('session: distinguishes anonymous device sessions from shared Google accounts', () => {
  const unauthenticated = summarizeVotingSession({});
  assert.equal(unauthenticated.isAuthenticated, false);
  assert.equal(unauthenticated.canSwitchToAnonymous, false);

  const anonSession = summarizeVotingSession({
    uid: 'anon-device-1',
    isAnonymous: true,
    email: null,
  });
  assert.equal(anonSession.isAuthenticated, true);
  assert.equal(anonSession.isAnonymous, true);
  assert.equal(anonSession.canSwitchToAnonymous, false);
  assert.equal(anonSession.label, 'Anonymous Device Session');

  const googleSession = summarizeVotingSession({
    uid: 'google-uid-1',
    isAnonymous: false,
    email: 'student@srmap.edu.in',
  });
  assert.equal(googleSession.isAuthenticated, true);
  assert.equal(googleSession.isAnonymous, false);
  assert.equal(googleSession.canSwitchToAnonymous, true);
  assert.equal(googleSession.label, 'Google Account (student@srmap.edu.in)');
});

test('deviceLock: hashes match across same-device browsers while differentiating distinct devices', () => {
  assert.equal(
    sha256HexSync('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(sanitizeDeviceLockId('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sanitizeDeviceLockId('invalid-short'), '');

  assert.equal(extractCoarseOsFamily('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0'), 'Android');
  assert.equal(extractCoarseOsFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iOS');
  assert.equal(extractCoarseOsFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0'), 'Windows');

  const chromeOnLaptop = buildHardwareSignalString({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
    platform: 'Win32',
    screenWidth: 1536,
    screenHeight: 864,
    colorDepth: 24,
    devicePixelRatio: 1.25,
    hardwareConcurrency: 8,
    maxTouchPoints: 0,
    timeZone: 'Asia/Calcutta',
    webglRenderer: 'Google Inc. (Intel):ANGLE (Intel UHD Graphics)',
  });

  const edgeOnSameLaptop = buildHardwareSignalString({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0',
    platform: 'Win32',
    screenWidth: 1536,
    screenHeight: 864,
    colorDepth: 24,
    devicePixelRatio: 1.25,
    hardwareConcurrency: 8,
    maxTouchPoints: 0,
    timeZone: 'Asia/Calcutta',
    webglRenderer: 'Google Inc. (Intel):ANGLE (Intel UHD Graphics)',
  });

  const phoneOnSameWifi = buildHardwareSignalString({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile',
    platform: 'Linux armv8l',
    screenWidth: 412,
    screenHeight: 915,
    colorDepth: 24,
    devicePixelRatio: 2.625,
    hardwareConcurrency: 8,
    maxTouchPoints: 5,
    timeZone: 'Asia/Calcutta',
    webglRenderer: 'ARM:Mali-G715',
  });

  assert.equal(sha256HexSync(chromeOnLaptop), sha256HexSync(edgeOnSameLaptop));
  assert.notEqual(sha256HexSync(chromeOnLaptop), sha256HexSync(phoneOnSameWifi));
});

test('countdown: enforces fixed 26 Nov 2026 3:00 PM IST deadline and tamper-proof server clock sync', () => {
  assert.equal(VOTING_DEADLINE_ISO, '2026-11-26T15:00:00+05:30');
  assert.equal(VOTING_DEADLINE_MS, Date.parse('2026-11-26T09:30:00.000Z'));

  // 1 day, 2 hours, 3 minutes, 4 seconds before deadline
  const beforeMs = VOTING_DEADLINE_MS - ((1 * 86400 + 2 * 3600 + 3 * 60 + 4) * 1000);
  const openSnap = computeCountdownSnapshot(beforeMs);
  assert.equal(openSnap.isClosed, false);
  assert.equal(openSnap.days, '01');
  assert.equal(openSnap.hours, '02');
  assert.equal(openSnap.minutes, '03');
  assert.equal(openSnap.seconds, '04');
  assert.equal(openSnap.formatted, '01 : 02 : 03 : 04');

  // 1 second before deadline
  const oneSecBefore = computeCountdownSnapshot(VOTING_DEADLINE_MS - 1000);
  assert.equal(oneSecBefore.isClosed, false);
  assert.equal(oneSecBefore.formatted, '00 : 00 : 00 : 01');

  // At exact deadline and after deadline
  assert.equal(isVotingClosedAt(VOTING_DEADLINE_MS - 1), false);
  assert.equal(isVotingClosedAt(VOTING_DEADLINE_MS), true);
  assert.equal(isVotingClosedAt(VOTING_DEADLINE_MS + 5000), true);

  const exactSnap = computeCountdownSnapshot(VOTING_DEADLINE_MS);
  assert.equal(exactSnap.isClosed, true);
  assert.equal(exactSnap.remainingMs, 0);
  assert.equal(exactSnap.formatted, '00 : 00 : 00 : 00');

  const afterSnap = computeCountdownSnapshot(VOTING_DEADLINE_MS + 120_000);
  assert.equal(afterSnap.isClosed, true);
  assert.equal(afterSnap.remainingMs, 0);
  assert.equal(afterSnap.formatted, '00 : 00 : 00 : 00');

  // Monotonic performance.now() offset ignores device Date.now() changes
  const syncedMs = computeSyncedServerTimeMs(
    { anchorServerMs: VOTING_DEADLINE_MS - 10_000, anchorPerfMs: 1000 },
    4000
  );
  assert.equal(syncedMs, VOTING_DEADLINE_MS - 7000);

  // Hero number roll-up interpolation
  const rollStart = computeRollUpSnapshot(openSnap, 0);
  assert.equal(rollStart.formatted, '00 : 00 : 00 : 00');
  assert.equal(rollStart.isClosed, false);

  const rollMid = computeRollUpSnapshot(openSnap, 0.5);
  assert.equal(Number(rollMid.days) >= 0 && Number(rollMid.days) <= 1, true);
  assert.equal(Number(rollMid.hours) > 0 && Number(rollMid.hours) <= 2, true);

  const rollEnd = computeRollUpSnapshot(openSnap, 1);
  assert.equal(rollEnd.formatted, openSnap.formatted);

  const rollClosed = computeRollUpSnapshot(exactSnap, 0.25);
  assert.equal(rollClosed.formatted, '00 : 00 : 00 : 00');
  assert.equal(rollClosed.isClosed, true);
});

