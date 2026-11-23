import type { TeamMemberRecord, TeamRole } from './analytics';
import { BOOTSTRAPPED_ADMIN_EMAIL } from './constants';

export interface AccessCapabilities {
  hasAccess: boolean;
  isAdmin: boolean;
  role: TeamRole | 'none';
  canViewDashboard: boolean;
  canViewPrivateIps: boolean;
  canManageReferrals: boolean;
  canManageTeam: boolean;
  canDeleteProblems: boolean;
  canModifyVotes: boolean;
}

export function resolveAccessCapabilities(params: {
  email?: string | null;
  emailVerified?: boolean;
  isExplicitAdminDoc: boolean;
  teamMember?: TeamMemberRecord | null;
}): AccessCapabilities {
  const isBootstrapped =
    Boolean(params.email) &&
    params.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
    params.emailVerified === true;

  const isTeamAdmin =
    Boolean(params.teamMember) &&
    params.teamMember?.active === true &&
    params.teamMember?.role === 'admin';

  const isAdmin = isBootstrapped || params.isExplicitAdminDoc || isTeamAdmin;

  const isActiveTeamMember =
    Boolean(params.teamMember) && params.teamMember?.active === true;

  if (isAdmin) {
    return {
      hasAccess: true,
      isAdmin: true,
      role: 'admin',
      canViewDashboard: true,
      canViewPrivateIps: true,
      canManageReferrals: true,
      canManageTeam: true,
      canDeleteProblems: true,
      canModifyVotes: false,
    };
  }

  if (isActiveTeamMember && params.teamMember) {
    return {
      hasAccess: true,
      isAdmin: false,
      role: params.teamMember.role,
      canViewDashboard: true,
      canViewPrivateIps: false,
      canManageReferrals: false,
      canManageTeam: false,
      canDeleteProblems: false,
      canModifyVotes: false,
    };
  }

  return {
    hasAccess: false,
    isAdmin: false,
    role: 'none',
    canViewDashboard: false,
    canViewPrivateIps: false,
    canManageReferrals: false,
    canManageTeam: false,
    canDeleteProblems: false,
    canModifyVotes: false,
  };
}
