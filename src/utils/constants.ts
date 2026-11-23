export const APP_TITLE = 'SWIGGY CAMPUS SOLUTION';
export const CAMPUS_SHORT_NAME = 'SRM University-AP';
export const CAMPUS_FULL_LABEL = 'SRM University-AP, Amaravati, Andhra Pradesh, India';

export const IDEA_STATEMENT =
  'Campus Solution is a student-focused food ordering concept designed to make campus food ordering easier, more affordable and convenient, especially during late-night hours.';

export const PROJECT_FEATURES = [
  'Easy food ordering for students',
  'Late-night food ordering support',
  'Campus-friendly delivery solutions',
  'Affordable food options',
  'Simple and user-friendly experience',
] as const;

export const VOTING_QUESTION = 'Do you agree or disagree with this idea?';
export const PROBLEM_QUESTION =
  'What problems do you face on your campus while ordering food at night?';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'snehith.agentesports@gmail.com';

export const VOTING_DEADLINE_ISO = '2026-11-26T15:00:00+05:30';
export const VOTING_DEADLINE_MS = Date.parse(VOTING_DEADLINE_ISO);
export const VOTING_DEADLINE_DISPLAY = '26 November 2026, 3:00 PM IST';
export const VOTING_CLOSED_MESSAGE = 'Voting has officially closed!';

export const COLLECTIONS = {
  VOTES: 'votes',
  DEVICE_LOCKS: 'device_locks',
  PROBLEMS: 'problems',
  REFERRALS: 'referrals',
  TEAM_MEMBERS: 'team_members',
  ADMINS: 'admins',
} as const;

export const LIMITS = {
  UID_MIN: 1,
  UID_MAX: 128,
  DEVICE_LOCK_LENGTH: 64,
  REFERRAL_MIN: 2,
  REFERRAL_MAX: 32,
  PROBLEM_MIN: 5,
  PROBLEM_MAX: 2000,
  MEMBER_NAME_MIN: 2,
  MEMBER_NAME_MAX: 100,
  EMAIL_MAX: 150,
  CAMPUS_MAX: 120,
} as const;

export const PATTERNS = {
  UID: /^[a-zA-Z0-9_\-]+$/,
  DEVICE_LOCK_ID: /^[a-f0-9]{64}$/,
  REFERRAL_REQUIRED: /^[A-Z0-9_\-]+$/,
  REFERRAL_OPTIONAL: /^[A-Z0-9_\-]*$/,
} as const;
