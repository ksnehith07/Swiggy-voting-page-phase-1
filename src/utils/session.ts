export interface SessionIdentitySummary {
  isAuthenticated: boolean;
  isAnonymous: boolean;
  canSwitchToAnonymous: boolean;
  label: string;
}

export function summarizeVotingSession(params: {
  uid?: string | null;
  isAnonymous?: boolean | null;
  email?: string | null;
}): SessionIdentitySummary {
  if (!params.uid) {
    return {
      isAuthenticated: false,
      isAnonymous: false,
      canSwitchToAnonymous: false,
      label: 'No active voting session',
    };
  }

  if (params.isAnonymous) {
    return {
      isAuthenticated: true,
      isAnonymous: true,
      canSwitchToAnonymous: false,
      label: 'Anonymous Device Session',
    };
  }

  const email = typeof params.email === 'string' && params.email.trim() ? params.email.trim() : null;
  return {
    isAuthenticated: true,
    isAnonymous: false,
    canSwitchToAnonymous: true,
    label: email ? `Google Account (${email})` : 'Signed-In Google Account',
  };
}
