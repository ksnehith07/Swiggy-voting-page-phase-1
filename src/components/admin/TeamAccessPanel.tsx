import { useState, type FormEvent } from 'react';
import { Loader2, Shield, UserPlus } from 'lucide-react';
import type { TeamMemberRecord, TeamRole } from '../../utils/analytics';

interface TeamAccessPanelProps {
  teamMembers: TeamMemberRecord[];
  canManageTeam: boolean;
  currentRole: string;
  onAddOrUpdateMember: (params: {
    uid: string;
    name: string;
    email?: string;
    role: TeamRole;
  }) => Promise<void>;
  onToggleMemberActive: (uid: string, nextActive: boolean) => Promise<void>;
  onChangeMemberRole: (uid: string, role: TeamRole) => Promise<void>;
}

export function TeamAccessPanel({
  teamMembers,
  canManageTeam,
  currentRole,
  onAddOrUpdateMember,
  onToggleMemberActive,
  onChangeMemberRole,
}: TeamAccessPanelProps) {
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('coordinator');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  if (!canManageTeam) {
    return (
      <div className="bg-white border border-neutral-200 rounded-2xl p-8">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#FC8019] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-bold text-[#111111]">
              Team Access Boundaries
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
              You are signed in with the <strong className="text-[#111111]">{currentRole}</strong>{' '}
              team role. Team members can inspect dashboard totals, vote counts, referrals, and
              campus problems, but cannot modify votes, access private IP records, or manage
              team permissions.
            </p>
          </div>
        </div>
      </div>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onAddOrUpdateMember({ uid, name, email, role });
      setUid('');
      setName('');
      setEmail('');
      setRole('coordinator');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team member.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(member: TeamMemberRecord) {
    setBusyUid(member.uid);
    setError(null);
    try {
      await onToggleMemberActive(member.uid, !member.active);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update access status.');
    } finally {
      setBusyUid(null);
    }
  }

  async function handleRoleChange(memberUid: string, nextRole: TeamRole) {
    setBusyUid(memberUid);
    setError(null);
    try {
      await onChangeMemberRole(memberUid, nextRole);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusyUid(null);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-neutral-200 rounded-2xl p-6"
      >
        <h2 className="font-display text-lg font-bold text-[#111111]">
          Add Team Member &amp; Grant Dashboard Access
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-neutral-500">
          Team members sign in via Firebase Authentication on <span className="font-mono">/admin</span>{' '}
          to obtain their Firebase UID, which you authorize here. Team members cannot edit votes,
          view private IPs, or elevate roles.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label
              htmlFor="tm-uid"
              className="block text-xs font-semibold text-neutral-700 mb-1.5"
            >
              Firebase User UID
            </label>
            <input
              id="tm-uid"
              type="text"
              required
              value={uid}
              onChange={(e) => setUid(e.target.value)}
              placeholder="Paste Firebase UID"
              className="w-full px-3 py-2.5 text-sm font-mono border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="tm-name"
              className="block text-xs font-semibold text-neutral-700 mb-1.5"
            >
              Full Name
            </label>
            <input
              id="tm-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Team Coordinator"
              className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="tm-email"
              className="block text-xs font-semibold text-neutral-700 mb-1.5"
            >
              Email (optional)
            </label>
            <input
              id="tm-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.com"
              className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-1.5">
            <label
              htmlFor="tm-role"
              className="block text-xs font-semibold text-neutral-700 mb-1.5"
            >
              Role
            </label>
            <select
              id="tm-role"
              value={role}
              onChange={(e) => setRole(e.target.value as TeamRole)}
              className="w-full px-2.5 py-2.5 text-sm border border-neutral-300 rounded-lg bg-[#FAFAFA] focus:bg-white focus:border-[#FC8019] focus:outline-none"
            >
              <option value="coordinator">Coordinator</option>
              <option value="viewer">Viewer</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="lg:col-span-1.5">
            <button
              type="submit"
              disabled={submitting}
              data-testid="add-team-member-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#111111] hover:bg-[#FC8019] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Grant</span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs sm:text-sm text-red-600">
            {error}
          </p>
        )}
      </form>

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-neutral-200">
          <h2 className="font-display text-lg font-bold text-[#111111]">
            Authorized Team Members
          </h2>
        </div>

        {teamMembers.length === 0 ? (
          <div className="p-10 text-center text-sm text-neutral-500">
            No additional team members have been added yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Firebase UID</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Access</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-sm">
                {teamMembers.map((member) => (
                  <tr key={member.uid} className="hover:bg-neutral-50/80">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#111111]">{member.name}</div>
                      {member.email && (
                        <div className="text-xs text-neutral-500">{member.email}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-neutral-600 max-w-[200px] truncate">
                      {member.uid}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={member.role}
                        disabled={busyUid === member.uid}
                        aria-label={`Role for ${member.name}`}
                        onChange={(e) =>
                          void handleRoleChange(member.uid, e.target.value as TeamRole)
                        }
                        className="px-2.5 py-1.5 text-xs font-medium border border-neutral-300 rounded-md bg-white focus:border-[#FC8019] focus:outline-none"
                      >
                        <option value="coordinator">Coordinator</option>
                        <option value="viewer">Viewer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          member.active ? 'text-[#16A34A]' : 'text-red-600'
                        }
                      >
                        {member.active ? 'Enabled' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyUid === member.uid}
                        onClick={() => void handleToggle(member)}
                        className="px-3 py-1.5 text-xs font-medium border border-neutral-300 rounded-md hover:border-[#111111] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {member.active ? 'Disable Access' : 'Re-enable Access'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
