import {
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  CAMPUS_FULL_LABEL,
  COLLECTIONS,
  VOTING_CLOSED_MESSAGE,
  VOTING_DEADLINE_MS,
} from '../utils/constants';
import {
  computeClientHardwareSignature,
  getOrCreateBrowserToken,
  persistLocalVoteReceipt,
  readLocalVoteReceipt,
  sanitizeDeviceLockId,
  sha256HexSync,
} from '../utils/deviceLock';
import {
  sanitizeReferralCode,
  validateProblemText,
  validateVotePayload,
  type VoteChoice,
} from '../utils/validation';

const REFERRAL_STORAGE_KEY = 'swiggy_campus_pending_ref';

export interface ExistingVoteState {
  uid: string;
  choice: VoteChoice;
  campus: string;
  referralCode: string;
  createdAtMs: number;
}

export interface StudentSessionResult {
  user: User | null;
  anonymousDisabled: boolean;
  errorMessage?: string;
}

export function getReferralFromUrl(search: string): string {
  const params = new URLSearchParams(search);
  return sanitizeReferralCode(params.get('ref'));
}

export function readStoredPendingReferral(): string {
  try {
    return sanitizeReferralCode(sessionStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function persistPendingReferral(code: string): void {
  const clean = sanitizeReferralCode(code);
  try {
    if (clean) {
      sessionStorage.setItem(REFERRAL_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export async function verifyActiveReferralCode(code: string): Promise<{
  code: string;
  valid: boolean;
  memberName?: string;
}> {
  const clean = sanitizeReferralCode(code);
  if (!clean) return { code: '', valid: false };
  const path = `${COLLECTIONS.REFERRALS}/${clean}`;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.REFERRALS, clean));
    if (!snap.exists()) {
      return { code: clean, valid: false };
    }
    const data = snap.data();
    const isActive = Boolean(data.active);
    return {
      code: clean,
      valid: isActive,
      memberName: typeof data.memberName === 'string' ? data.memberName : undefined,
    };
  } catch (error) {
    // If rules deny invalid format ID, treat safely as inactive
    console.warn('Referral verification skipped:', path, error);
    return { code: clean, valid: false };
  }
}

export function subscribeToAuthUser(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

let inFlightSessionPromise: Promise<StudentSessionResult> | null = null;

async function signInAnonymouslyWithFallback(): Promise<User> {
  try {
    const cred = await signInAnonymously(auth);
    return cred.user;
  } catch (firstErr: unknown) {
    const code =
      typeof firstErr === 'object' && firstErr !== null && 'code' in firstErr
        ? String((firstErr as { code: unknown }).code)
        : '';
    // Do not retry if anonymous auth itself is disabled on the Firebase project
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation'
    ) {
      throw firstErr;
    }
    // Fallback to in-memory persistence if IndexedDB / localStorage is blocked (e.g. private/in-app browser)
    await setPersistence(auth, inMemoryPersistence).catch(() => undefined);
    const cred = await signInAnonymously(auth);
    return cred.user;
  }
}

export async function ensureStudentSession(): Promise<StudentSessionResult> {
  if (auth.currentUser) {
    return { user: auth.currentUser, anonymousDisabled: false };
  }
  if (inFlightSessionPromise) {
    return inFlightSessionPromise;
  }

  inFlightSessionPromise = (async () => {
    try {
      const user = await signInAnonymouslyWithFallback();
      return { user, anonymousDisabled: false };
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/admin-restricted-operation'
      ) {
        return {
          user: null,
          anonymousDisabled: true,
          errorMessage:
            'Firebase Anonymous Authentication is currently disabled on this project. Enable Anonymous sign-in in Firebase Console, or sign in with Google below to submit a verified vote.',
        };
      }
      return {
        user: null,
        anonymousDisabled: false,
        errorMessage:
          error instanceof Error ? error.message : 'Unable to start a voting session.',
      };
    } finally {
      inFlightSessionPromise = null;
    }
  })();

  return inFlightSessionPromise;
}

export async function switchToAnonymousStudentSession(): Promise<StudentSessionResult> {
  // Never switch if this browser/device already has a recorded vote receipt
  const localReceipt = await readLocalVoteReceipt();
  if (localReceipt) {
    throw new AlreadyVotedError(localReceipt);
  }
  // Only allow switching out of a non-anonymous Google/admin account; never reset an existing anonymous session.
  if (auth.currentUser && auth.currentUser.isAnonymous) {
    return { user: auth.currentUser, anonymousDisabled: false };
  }
  if (auth.currentUser) {
    const deviceLock = await resolveVoteGuardContext(auth.currentUser);
    if (deviceLock.serverAlreadyVoted && deviceLock.existingVote) {
      await persistLocalVoteReceipt(deviceLock.existingVote);
      throw new AlreadyVotedError(deviceLock.existingVote);
    }
    if (deviceLock.deviceLockId) {
      const lockSnap = await getDoc(
        doc(db, COLLECTIONS.DEVICE_LOCKS, deviceLock.deviceLockId)
      ).catch(() => null);
      if (lockSnap && lockSnap.exists()) {
        const d = lockSnap.data();
        const ts = d.createdAt as Timestamp | undefined;
        const vote: ExistingVoteState = {
          uid: String(d.uid ?? auth.currentUser.uid),
          choice: d.choice === 'Disagree' ? 'Disagree' : 'Agree',
          campus: String(d.campus ?? CAMPUS_FULL_LABEL),
          referralCode: String(d.referralCode ?? ''),
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
        };
        await persistLocalVoteReceipt(vote);
        throw new AlreadyVotedError(vote);
      }
    }
    if (!auth.currentUser.isAnonymous) {
      await signOut(auth);
    }
  }
  return ensureStudentSession();
}

export async function signInStudentWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function fetchExistingVote(uid: string): Promise<ExistingVoteState | null> {
  const path = `${COLLECTIONS.VOTES}/${uid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.VOTES, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const ts = data.createdAt as Timestamp | undefined;
    return {
      uid: String(data.uid ?? uid),
      choice: data.choice === 'Disagree' ? 'Disagree' : 'Agree',
      campus: String(data.campus ?? CAMPUS_FULL_LABEL),
      referralCode: String(data.referralCode ?? ''),
      createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

interface VoteGuardResponse {
  deviceLockId: string;
  hardwareSignature: string;
  browserToken: string;
  serverAlreadyVoted: boolean;
  existingVote: ExistingVoteState | null;
}

async function resolveVoteGuardContext(
  user: User,
  markVote?: ExistingVoteState
): Promise<VoteGuardResponse> {
  const hardwareSignature = computeClientHardwareSignature();
  const browserToken = getOrCreateBrowserToken();
  const fallbackLockId = sha256HexSync(`${hardwareSignature}::fallback-v1`);

  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/vote-guard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        hardwareSignature,
        browserToken,
        action: markVote ? 'mark' : 'check',
        vote: markVote,
      }),
    });
    if (resp.ok) {
      const json = (await resp.json()) as {
        deviceLockId?: string;
        serverAlreadyVoted?: boolean;
        existingVote?: ExistingVoteState | null;
      };
      const cleanId = sanitizeDeviceLockId(json.deviceLockId) || fallbackLockId;
      return {
        deviceLockId: cleanId,
        hardwareSignature,
        browserToken,
        serverAlreadyVoted: Boolean(json.serverAlreadyVoted),
        existingVote: json.existingVote ?? null,
      };
    }
  } catch {
    // Fallback cleanly to deterministic hardware signature hash
  }

  return {
    deviceLockId: fallbackLockId,
    hardwareSignature,
    browserToken,
    serverAlreadyVoted: false,
    existingVote: null,
  };
}

export async function checkDeviceAndVoteLock(user: User): Promise<{
  existingVote: ExistingVoteState | null;
  lockedByDevice: boolean;
}> {
  const localReceipt = await readLocalVoteReceipt();
  if (localReceipt) {
    return { existingVote: localReceipt, lockedByDevice: true };
  }

  const [uidVote, guard] = await Promise.all([
    fetchExistingVote(user.uid),
    resolveVoteGuardContext(user),
  ]);

  let lockDocVote: ExistingVoteState | null = null;
  if (guard.deviceLockId) {
    try {
      const lockSnap = await getDoc(doc(db, COLLECTIONS.DEVICE_LOCKS, guard.deviceLockId));
      if (lockSnap.exists()) {
        const d = lockSnap.data();
        const ts = d.createdAt as Timestamp | undefined;
        lockDocVote = {
          uid: String(d.uid ?? user.uid),
          choice: d.choice === 'Disagree' ? 'Disagree' : 'Agree',
          campus: String(d.campus ?? CAMPUS_FULL_LABEL),
          referralCode: String(d.referralCode ?? ''),
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
        };
      }
    } catch {
      lockDocVote = null;
    }
  }

  const matchedDeviceVote =
    lockDocVote || (guard.serverAlreadyVoted ? guard.existingVote : null);

  if (matchedDeviceVote) {
    await persistLocalVoteReceipt({
      ...matchedDeviceVote,
      deviceLockId: guard.deviceLockId,
    });
    return { existingVote: matchedDeviceVote, lockedByDevice: true };
  }

  if (uidVote) {
    if (user.isAnonymous) {
      await persistLocalVoteReceipt({
        ...uidVote,
        deviceLockId: guard.deviceLockId,
      });
      return { existingVote: uidVote, lockedByDevice: true };
    }
    // Non-anonymous Google account voted elsewhere, not yet locked on this physical device
    return { existingVote: uidVote, lockedByDevice: false };
  }

  return { existingVote: null, lockedByDevice: false };
}

export async function submitStudentVote(params: {
  user: User;
  choice: VoteChoice;
  referralCode: string;
}): Promise<{ vote: ExistingVoteState; serverIpCaptured: boolean }> {
  const checked = validateVotePayload({
    uid: params.user.uid,
    choice: params.choice,
    referralCode: params.referralCode,
  });
  if (!checked.valid || !checked.value) {
    throw new Error(checked.error ?? 'Invalid vote payload.');
  }

  const localReceipt = await readLocalVoteReceipt();
  if (localReceipt) {
    throw new AlreadyVotedError(localReceipt);
  }

  const guard = await resolveVoteGuardContext(params.user);
  if (guard.serverAlreadyVoted && guard.existingVote) {
    await persistLocalVoteReceipt({
      ...guard.existingVote,
      deviceLockId: guard.deviceLockId,
    });
    throw new AlreadyVotedError(guard.existingVote);
  }

  // Verify referral is active before attributing so invalid URL ?ref= doesn't break rules
  let activeRef = '';
  if (checked.value.referralCode) {
    const refCheck = await verifyActiveReferralCode(checked.value.referralCode);
    if (refCheck.valid) {
      activeRef = refCheck.code;
    }
  }

  // 1. Try trusted backend / Cloud Function first for server-side IP capture
  const cloudBase = resolveCloudFunctionBaseUrl();
  const endpoint = cloudBase ? `${cloudBase}/submitVote` : '/api/vote';

  try {
    const idToken = await params.user.getIdToken();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        choice: checked.value.choice,
        referralCode: activeRef,
        hardwareSignature: guard.hardwareSignature,
        browserToken: guard.browserToken,
      }),
    });

    const rawText = await resp.text();
    let payload: {
      ok?: boolean;
      code?: string;
      error?: string;
      isClosed?: boolean;
      alreadyVoted?: boolean;
      serverIpCaptured?: boolean;
      deviceLockId?: string;
      existingVote?: ExistingVoteState;
      vote?: ExistingVoteState;
    } = {};
    if (rawText) {
      try {
        payload = JSON.parse(rawText) as typeof payload;
      } catch {
        payload = {};
      }
    }

    if (payload.code === 'VOTING_CLOSED' || payload.isClosed) {
      throw new VotingClosedError(payload.error || VOTING_CLOSED_MESSAGE);
    }

    if (resp.ok) {
      if (payload.alreadyVoted) {
        const existing =
          payload.existingVote ?? (await fetchExistingVote(params.user.uid));
        if (existing) {
          await persistLocalVoteReceipt({
            ...existing,
            deviceLockId: guard.deviceLockId,
          });
          throw new AlreadyVotedError(existing);
        }
        throw new Error('You have already submitted your vote. Thank you!');
      }
      if (payload.code !== 'ADMIN_SDK_UNAVAILABLE' && payload.ok !== false) {
        const recorded = payload.vote ?? {
          uid: params.user.uid,
          choice: checked.value.choice,
          campus: CAMPUS_FULL_LABEL,
          referralCode: activeRef,
          createdAtMs: Date.now(),
        };
        await persistLocalVoteReceipt({
          ...recorded,
          deviceLockId: sanitizeDeviceLockId(payload.deviceLockId) || guard.deviceLockId,
        });
        return {
          vote: recorded,
          serverIpCaptured: Boolean(payload.serverIpCaptured),
        };
      }
    }

    if (payload.code === 'ALREADY_VOTED') {
      const existing =
        payload.existingVote ?? (await fetchExistingVote(params.user.uid));
      if (existing) {
        await persistLocalVoteReceipt({
          ...existing,
          deviceLockId: guard.deviceLockId,
        });
        throw new AlreadyVotedError(existing);
      }
      throw new Error('You have already submitted your vote. Thank you!');
    }

    if (
      payload.code !== 'ADMIN_SDK_UNAVAILABLE' &&
      (resp.status === 400 || resp.status === 401 || resp.status === 403 || resp.status === 409)
    ) {
      throw new Error(payload.error || 'Failed to record vote.');
    }
  } catch (err) {
    if (err instanceof AlreadyVotedError || err instanceof VotingClosedError) throw err;
    if (
      err instanceof Error &&
      !err.message.includes('Failed to fetch') &&
      !err.message.includes('NetworkError') &&
      !err.message.includes('ADMIN_SDK_UNAVAILABLE')
    ) {
      throw err;
    }
  }

  // 2. Atomic Firestore transaction (enforces 1 vote per UID + 1 vote per device_locks/{deviceLockId})
  const votePath = `${COLLECTIONS.VOTES}/${params.user.uid}`;
  const voteRef = doc(db, COLLECTIONS.VOTES, params.user.uid);
  const lockRef = guard.deviceLockId
    ? doc(db, COLLECTIONS.DEVICE_LOCKS, guard.deviceLockId)
    : null;

  let conflictVote: ExistingVoteState | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(voteRef);
      if (existingSnap.exists()) {
        const d = existingSnap.data();
        const ts = d.createdAt as Timestamp | undefined;
        conflictVote = {
          uid: String(d.uid ?? params.user.uid),
          choice: d.choice === 'Disagree' ? 'Disagree' : 'Agree',
          campus: String(d.campus ?? CAMPUS_FULL_LABEL),
          referralCode: String(d.referralCode ?? ''),
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
        };
        throw new Error('ALREADY_VOTED');
      }
      if (lockRef) {
        const existingLockSnap = await tx.get(lockRef);
        if (existingLockSnap.exists()) {
          const d = existingLockSnap.data();
          const ts = d.createdAt as Timestamp | undefined;
          conflictVote = {
            uid: String(d.uid ?? params.user.uid),
            choice: d.choice === 'Disagree' ? 'Disagree' : 'Agree',
            campus: String(d.campus ?? CAMPUS_FULL_LABEL),
            referralCode: String(d.referralCode ?? ''),
            createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
          throw new Error('ALREADY_VOTED');
        }
      }

      tx.set(voteRef, {
        uid: params.user.uid,
        choice: checked.value!.choice,
        campus: CAMPUS_FULL_LABEL,
        referralCode: activeRef,
        createdAt: serverTimestamp(),
      });
      if (lockRef && guard.deviceLockId) {
        tx.set(lockRef, {
          lockId: guard.deviceLockId,
          uid: params.user.uid,
          choice: checked.value!.choice,
          campus: CAMPUS_FULL_LABEL,
          referralCode: activeRef,
          createdAt: serverTimestamp(),
        });
      }
    });

    const recordedVote: ExistingVoteState = {
      uid: params.user.uid,
      choice: checked.value.choice,
      campus: CAMPUS_FULL_LABEL,
      referralCode: activeRef,
      createdAtMs: Date.now(),
    };
    await persistLocalVoteReceipt({
      ...recordedVote,
      deviceLockId: guard.deviceLockId,
    });
    void resolveVoteGuardContext(params.user, recordedVote);

    return {
      vote: recordedVote,
      serverIpCaptured: false,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'ALREADY_VOTED') {
      const existing = conflictVote ?? (await fetchExistingVote(params.user.uid));
      if (existing) {
        await persistLocalVoteReceipt({
          ...existing,
          deviceLockId: guard.deviceLockId,
        });
        throw new AlreadyVotedError(existing);
      }
      throw new Error('You have already submitted your vote. Thank you!');
    }
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      const status = await fetchServerVotingStatus().catch(() => null);
      if (status?.isClosed) {
        throw new VotingClosedError(VOTING_CLOSED_MESSAGE);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, votePath);
  }
}

function resolveCloudFunctionBaseUrl(): string | null {
  const raw = (import.meta.env.VITE_CLOUD_FUNCTION_BASE_URL as string | undefined)?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return raw.replace(/\/+$/, '');
}

export interface ServerVotingStatus {
  serverNowMs: number;
  deadlineMs: number;
  isClosed: boolean;
  fromServer: boolean;
}

export async function fetchServerVotingStatus(): Promise<ServerVotingStatus> {
  const cloudBase = resolveCloudFunctionBaseUrl();
  const endpoints = cloudBase
    ? [`${cloudBase}/getVotingStatus`, '/api/voting-status']
    : ['/api/voting-status'];

  let fallbackHeaderMs: number | null = null;

  for (const endpoint of endpoints) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    try {
      const resp = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
      const halfRtt = Math.max(0, Math.round((t1 - t0) / 2));

      const dateHeader = resp.headers.get('Date');
      if (dateHeader) {
        const parsedHeaderMs = Date.parse(dateHeader);
        if (!Number.isNaN(parsedHeaderMs)) {
          fallbackHeaderMs = parsedHeaderMs + halfRtt;
        }
      }

      if (resp.ok) {
        interface VotingStatusPayload {
          serverNowMs?: number;
          deadlineMs?: number;
          isClosed?: boolean;
        }
        let json: VotingStatusPayload | null = null;
        try {
          json = (await resp.json()) as VotingStatusPayload;
        } catch {
          json = null;
        }
        if (json && typeof json.serverNowMs === 'number') {
          const syncedMs = json.serverNowMs + halfRtt;
          const deadlineMs =
            typeof json.deadlineMs === 'number' ? json.deadlineMs : VOTING_DEADLINE_MS;
          return {
            serverNowMs: syncedMs,
            deadlineMs,
            isClosed: Boolean(json.isClosed) || syncedMs >= deadlineMs,
            fromServer: true,
          };
        }
      }
    } catch {
      // Try next endpoint
    }
  }

  if (fallbackHeaderMs !== null) {
    return {
      serverNowMs: fallbackHeaderMs,
      deadlineMs: VOTING_DEADLINE_MS,
      isClosed: fallbackHeaderMs >= VOTING_DEADLINE_MS,
      fromServer: true,
    };
  }

  const nowMs = Date.now();
  return {
    serverNowMs: nowMs,
    deadlineMs: VOTING_DEADLINE_MS,
    isClosed: nowMs >= VOTING_DEADLINE_MS,
    fromServer: false,
  };
}

export async function submitCampusProblem(params: {
  user: User;
  problemText: string;
  referralCode: string;
}): Promise<string> {
  const checked = validateProblemText(params.problemText);
  if (!checked.valid || !checked.value) {
    throw new Error(checked.error ?? 'Invalid problem description.');
  }

  let activeRef = '';
  const cleanRef = sanitizeReferralCode(params.referralCode);
  if (cleanRef) {
    const refCheck = await verifyActiveReferralCode(cleanRef);
    if (refCheck.valid) activeRef = refCheck.code;
  }

  const path = COLLECTIONS.PROBLEMS;
  try {
    const docRef = await addDoc(collection(db, COLLECTIONS.PROBLEMS), {
      uid: params.user.uid,
      problemText: checked.value,
      campus: CAMPUS_FULL_LABEL,
      referralCode: activeRef,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export class AlreadyVotedError extends Error {
  existingVote: ExistingVoteState;
  constructor(existingVote: ExistingVoteState) {
    super('You have already submitted your vote. Thank you!');
    this.name = 'AlreadyVotedError';
    this.existingVote = existingVote;
  }
}

export class VotingClosedError extends Error {
  constructor(message: string = VOTING_CLOSED_MESSAGE) {
    super(message);
    this.name = 'VotingClosedError';
  }
}
