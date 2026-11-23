import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { COLLECTIONS } from '../utils/constants';
import { resolveAccessCapabilities, type AccessCapabilities } from '../utils/permissions';
import type {
  ProblemRecord,
  ReferralRecord,
  TeamMemberRecord,
  TeamRole,
  VoteRecord,
} from '../utils/analytics';
import {
  validateMemberName,
  validateNewReferralCode,
  validateUid,
} from '../utils/validation';

function toMillis(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function signInAdminWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInAdminWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export async function registerEmailAccountForAccess(
  email: string,
  password: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function fetchUserAccessCapabilities(user: User): Promise<AccessCapabilities> {
  let isExplicitAdminDoc = false;
  let teamMember: TeamMemberRecord | null = null;

  try {
    const adminSnap = await getDoc(doc(db, COLLECTIONS.ADMINS, user.uid));
    isExplicitAdminDoc = adminSnap.exists();
  } catch {
    isExplicitAdminDoc = false;
  }

  try {
    const tmSnap = await getDoc(doc(db, COLLECTIONS.TEAM_MEMBERS, user.uid));
    if (tmSnap.exists()) {
      const d = tmSnap.data();
      teamMember = {
        uid: String(d.uid ?? user.uid),
        name: String(d.name ?? ''),
        email: typeof d.email === 'string' ? d.email : undefined,
        role: (d.role === 'admin' || d.role === 'coordinator' || d.role === 'viewer'
          ? d.role
          : 'viewer') as TeamRole,
        active: Boolean(d.active),
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      };
    }
  } catch {
    teamMember = null;
  }

  return resolveAccessCapabilities({
    email: user.email,
    emailVerified: user.emailVerified,
    isExplicitAdminDoc,
    teamMember,
  });
}

export function subscribeVotes(
  onData: (votes: VoteRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = COLLECTIONS.VOTES;
  const q = query(collection(db, COLLECTIONS.VOTES), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: VoteRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          uid: String(d.uid ?? docSnap.id),
          choice: d.choice === 'Disagree' ? 'Disagree' : 'Agree',
          campus: String(d.campus ?? ''),
          referralCode: String(d.referralCode ?? ''),
          createdAtMs: toMillis(d.createdAt),
          serverVerifiedIP: null,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchPrivateIpForVotes(
  voteIds: string[]
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  await Promise.all(
    voteIds.map(async (voteId) => {
      try {
        const snap = await getDoc(
          doc(db, COLLECTIONS.VOTES, voteId, 'private', 'network')
        );
        if (snap.exists()) {
          const ip = snap.data().serverVerifiedIP;
          if (typeof ip === 'string' && ip.length > 0) {
            result[voteId] = ip;
          }
        }
      } catch {
        // Non-admins or votes without private IP record are safely ignored
      }
    })
  );
  return result;
}

export function subscribeProblems(
  onData: (problems: ProblemRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = COLLECTIONS.PROBLEMS;
  const q = query(collection(db, COLLECTIONS.PROBLEMS), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ProblemRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          uid: String(d.uid ?? ''),
          problemText: String(d.problemText ?? ''),
          campus: String(d.campus ?? ''),
          referralCode: String(d.referralCode ?? ''),
          createdAtMs: toMillis(d.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeReferrals(
  onData: (referrals: ReferralRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = COLLECTIONS.REFERRALS;
  const q = query(collection(db, COLLECTIONS.REFERRALS), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ReferralRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          referralCode: String(d.referralCode ?? docSnap.id),
          memberName: String(d.memberName ?? ''),
          active: Boolean(d.active),
          createdAtMs: toMillis(d.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeTeamMembers(
  onData: (members: TeamMemberRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = COLLECTIONS.TEAM_MEMBERS;
  const q = query(collection(db, COLLECTIONS.TEAM_MEMBERS), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: TeamMemberRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid ?? docSnap.id),
          name: String(d.name ?? ''),
          email: typeof d.email === 'string' ? d.email : undefined,
          role: (d.role === 'admin' || d.role === 'coordinator' || d.role === 'viewer'
            ? d.role
            : 'viewer') as TeamRole,
          active: Boolean(d.active),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createReferralLink(params: {
  referralCode: string;
  memberName: string;
}): Promise<void> {
  const codeCheck = validateNewReferralCode(params.referralCode);
  if (!codeCheck.valid || !codeCheck.value) {
    throw new Error(codeCheck.error ?? 'Invalid referral code.');
  }
  const nameCheck = validateMemberName(params.memberName);
  if (!nameCheck.valid || !nameCheck.value) {
    throw new Error(nameCheck.error ?? 'Invalid team member name.');
  }

  const code = codeCheck.value;
  const path = `${COLLECTIONS.REFERRALS}/${code}`;
  const docRef = doc(db, COLLECTIONS.REFERRALS, code);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      throw new Error(`Referral code "${code}" already exists.`);
    }
    await setDoc(docRef, {
      referralCode: code,
      memberName: nameCheck.value,
      active: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleReferralActive(
  referralCode: string,
  active: boolean
): Promise<void> {
  const path = `${COLLECTIONS.REFERRALS}/${referralCode}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.REFERRALS, referralCode), {
      active,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addOrUpdateTeamMember(params: {
  uid: string;
  name: string;
  email?: string;
  role: TeamRole;
  isNew?: boolean;
}): Promise<void> {
  const uidCheck = validateUid(params.uid);
  if (!uidCheck.valid || !uidCheck.value) {
    throw new Error(uidCheck.error ?? 'Invalid UID.');
  }
  const nameCheck = validateMemberName(params.name);
  if (!nameCheck.valid || !nameCheck.value) {
    throw new Error(nameCheck.error ?? 'Invalid name.');
  }

  const uid = uidCheck.value;
  const path = `${COLLECTIONS.TEAM_MEMBERS}/${uid}`;
  const docRef = doc(db, COLLECTIONS.TEAM_MEMBERS, uid);
  const emailTrimmed = (params.email ?? '').trim().slice(0, 150);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, {
        name: nameCheck.value,
        email: emailTrimmed,
        role: params.role,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        uid,
        name: nameCheck.value,
        email: emailTrimmed,
        role: params.role,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleTeamMemberAccess(uid: string, active: boolean): Promise<void> {
  const path = `${COLLECTIONS.TEAM_MEMBERS}/${uid}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.TEAM_MEMBERS, uid), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTeamMemberRole(uid: string, role: TeamRole): Promise<void> {
  const path = `${COLLECTIONS.TEAM_MEMBERS}/${uid}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.TEAM_MEMBERS, uid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProblemRecord(problemId: string): Promise<void> {
  const path = `${COLLECTIONS.PROBLEMS}/${problemId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.PROBLEMS, problemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
