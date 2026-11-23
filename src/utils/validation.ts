import { CAMPUS_FULL_LABEL, LIMITS, PATTERNS } from './constants';

export type VoteChoice = 'Agree' | 'Disagree';

export interface ValidationResult<T> {
  valid: boolean;
  value?: T;
  error?: string;
}

export function sanitizeReferralCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, LIMITS.REFERRAL_MAX);
}

export function validateNewReferralCode(raw: string): ValidationResult<string> {
  const normalized = raw.trim().toUpperCase();
  if (normalized.length < LIMITS.REFERRAL_MIN) {
    return { valid: false, error: `Referral code must be at least ${LIMITS.REFERRAL_MIN} characters.` };
  }
  if (normalized.length > LIMITS.REFERRAL_MAX) {
    return { valid: false, error: `Referral code cannot exceed ${LIMITS.REFERRAL_MAX} characters.` };
  }
  if (!PATTERNS.REFERRAL_REQUIRED.test(normalized)) {
    return {
      valid: false,
      error: 'Referral code can only contain uppercase letters, numbers, hyphens, and underscores.',
    };
  }
  return { valid: true, value: normalized };
}

export function validateMemberName(raw: string): ValidationResult<string> {
  const trimmed = raw.trim();
  if (trimmed.length < LIMITS.MEMBER_NAME_MIN) {
    return { valid: false, error: `Name must be at least ${LIMITS.MEMBER_NAME_MIN} characters.` };
  }
  if (trimmed.length > LIMITS.MEMBER_NAME_MAX) {
    return { valid: false, error: `Name cannot exceed ${LIMITS.MEMBER_NAME_MAX} characters.` };
  }
  return { valid: true, value: trimmed };
}

export function validateProblemText(raw: string): ValidationResult<string> {
  const trimmed = raw.trim();
  if (trimmed.length < LIMITS.PROBLEM_MIN) {
    return {
      valid: false,
      error: `Please describe the problem in at least ${LIMITS.PROBLEM_MIN} characters.`,
    };
  }
  if (trimmed.length > LIMITS.PROBLEM_MAX) {
    return {
      valid: false,
      error: `Response cannot exceed ${LIMITS.PROBLEM_MAX} characters.`,
    };
  }
  return { valid: true, value: trimmed };
}

export function validateUid(raw: string): ValidationResult<string> {
  const trimmed = raw.trim();
  if (trimmed.length < LIMITS.UID_MIN || trimmed.length > LIMITS.UID_MAX) {
    return { valid: false, error: 'Invalid Firebase User UID length.' };
  }
  if (!PATTERNS.UID.test(trimmed)) {
    return { valid: false, error: 'UID contains unsupported characters.' };
  }
  return { valid: true, value: trimmed };
}

export function validateVotePayload(input: {
  uid: string;
  choice: string;
  referralCode?: string;
}): ValidationResult<{
  uid: string;
  choice: VoteChoice;
  campus: string;
  referralCode: string;
}> {
  const uidCheck = validateUid(input.uid);
  if (!uidCheck.valid || !uidCheck.value) {
    return { valid: false, error: uidCheck.error };
  }
  if (input.choice !== 'Agree' && input.choice !== 'Disagree') {
    return { valid: false, error: 'Vote choice must be Agree or Disagree.' };
  }
  const ref = sanitizeReferralCode(input.referralCode);
  if (!PATTERNS.REFERRAL_OPTIONAL.test(ref)) {
    return { valid: false, error: 'Invalid referral code format.' };
  }
  return {
    valid: true,
    value: {
      uid: uidCheck.value,
      choice: input.choice,
      campus: CAMPUS_FULL_LABEL,
      referralCode: ref,
    },
  };
}

export function resolvePublicAppOrigin(
  origin: string,
  configuredLiveUrl?: string
): string {
  const configured = configuredLiveUrl?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  if (!cleanOrigin) return '';
  return cleanOrigin.replace(/^(https?:\/\/)ais-dev-/i, '$1ais-pre-');
}

export function buildReferralUrl(origin: string, referralCode: string): string {
  const cleanOrigin = resolvePublicAppOrigin(origin);
  const cleanCode = encodeURIComponent(referralCode.trim().toUpperCase());
  return `${cleanOrigin}/?ref=${cleanCode}`;
}

export function buildShareVoteUrl(
  origin: string,
  referralCode?: string,
  configuredLiveUrl?: string
): string {
  const cleanOrigin = resolvePublicAppOrigin(origin, configuredLiveUrl);
  const cleanCode = sanitizeReferralCode(referralCode);
  if (!cleanOrigin) {
    return cleanCode ? `/?ref=${encodeURIComponent(cleanCode)}` : '/';
  }
  return cleanCode ? `${cleanOrigin}/?ref=${encodeURIComponent(cleanCode)}` : `${cleanOrigin}/`;
}

export function resolveShareReferralCode(input: {
  voteReferralCode?: string | null;
  activeReferralCode?: string | null;
  urlReferralCode?: string | null;
}): string {
  return (
    sanitizeReferralCode(input.voteReferralCode) ||
    sanitizeReferralCode(input.activeReferralCode) ||
    sanitizeReferralCode(input.urlReferralCode) ||
    ''
  );
}
