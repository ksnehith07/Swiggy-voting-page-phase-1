import crypto from 'crypto';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const app = initializeApp();

const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-a65e61f2-45cf-4790-a9aa-10a268a74170';
const CAMPUS_LABEL = 'SRM University-AP, Amaravati, Andhra Pradesh, India';
const BOOTSTRAPPED_ADMIN_EMAIL = 'snehith.agentesports@gmail.com';
const DEVICE_LOCK_SALT = process.env.DEVICE_LOCK_SALT || 'swiggy-campus-solution-srm-ap-v1';
const VOTING_DEADLINE_ISO = '2026-11-26T15:00:00+05:30';
const VOTING_DEADLINE_MS = Date.parse(VOTING_DEADLINE_ISO);
const VOTING_CLOSED_MESSAGE = 'Voting has officially closed!';

function extractServerIp(
  headers: Record<string, string | string[] | undefined>,
  fallback?: string
): string {
  const xff = headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0]).split(',')[0].trim().slice(0, 64);
  }
  return (fallback || 'unknown').slice(0, 64);
}

function sanitizeReferral(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '').slice(0, 32);
}

function sanitizeHardwareSignature(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(clean) ? clean : '';
}

export const getVotingStatus = onRequest({ cors: true }, (_req, res) => {
  const serverNowMs = Date.now();
  const isClosed = serverNowMs >= VOTING_DEADLINE_MS;
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    ok: true,
    serverNowMs,
    deadlineIso: VOTING_DEADLINE_ISO,
    deadlineMs: VOTING_DEADLINE_MS,
    isClosed,
    remainingMs: Math.max(0, VOTING_DEADLINE_MS - serverNowMs),
    closedMessage: VOTING_CLOSED_MESSAGE,
  });
});

export const submitVote = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const serverNowMs = Date.now();
  if (serverNowMs >= VOTING_DEADLINE_MS) {
    res.status(403).json({
      ok: false,
      code: 'VOTING_CLOSED',
      isClosed: true,
      serverNowMs,
      deadlineMs: VOTING_DEADLINE_MS,
      error: VOTING_CLOSED_MESSAGE,
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await getAuth(app).verifyIdToken(authHeader.slice(7).trim());
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  const { choice, referralCode, hardwareSignature } = (req.body || {}) as {
    choice?: string;
    referralCode?: string;
    hardwareSignature?: string;
  };
  if (choice !== 'Agree' && choice !== 'Disagree') {
    res.status(400).json({ error: 'Choice must be Agree or Disagree' });
    return;
  }

  const db = getFirestore(app, DATABASE_ID);
  const serverVerifiedIP = extractServerIp(req.headers, req.ip);
  const cleanRef = sanitizeReferral(referralCode);
  const cleanHw = sanitizeHardwareSignature(hardwareSignature);
  const deviceLockId = cleanHw
    ? crypto
        .createHash('sha256')
        .update(`${serverVerifiedIP}::${cleanHw}::${DEVICE_LOCK_SALT}`)
        .digest('hex')
    : '';

  let activeReferral = '';
  if (cleanRef) {
    const refDoc = await db.collection('referrals').doc(cleanRef).get();
    if (refDoc.exists && refDoc.data()?.active === true) {
      activeReferral = cleanRef;
    }
  }

  const voteRef = db.collection('votes').doc(decoded.uid);
  const privateIpRef = voteRef.collection('private').doc('network');
  const lockRef = deviceLockId ? db.collection('device_locks').doc(deviceLockId) : null;

  try {
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(voteRef);
      if (existing.exists) {
        throw new Error('ALREADY_VOTED');
      }
      if (lockRef) {
        const existingLock = await tx.get(lockRef);
        if (existingLock.exists) {
          throw new Error('ALREADY_VOTED');
        }
      }
      const now = FieldValue.serverTimestamp();
      tx.set(voteRef, {
        uid: decoded.uid,
        choice,
        campus: CAMPUS_LABEL,
        referralCode: activeReferral,
        createdAt: now,
      });
      if (lockRef) {
        tx.set(lockRef, {
          lockId: deviceLockId,
          uid: decoded.uid,
          choice,
          campus: CAMPUS_LABEL,
          referralCode: activeReferral,
          createdAt: now,
        });
      }
      tx.set(privateIpRef, {
        uid: decoded.uid,
        serverVerifiedIP,
        createdAt: now,
      });
    });

    res.status(201).json({
      ok: true,
      serverIpCaptured: true,
      vote: {
        uid: decoded.uid,
        choice,
        campus: CAMPUS_LABEL,
        referralCode: activeReferral,
        createdAtMs: Date.now(),
      },
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'ALREADY_VOTED') {
      res.status(409).json({
        code: 'ALREADY_VOTED',
        alreadyVoted: true,
        error: 'You have already submitted your vote. Thank you!',
      });
      return;
    }
    console.error('submitVote transaction failed:', err);
    res.status(500).json({ error: 'Failed to submit vote' });
  }
});

export const submitProblem = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await getAuth(app).verifyIdToken(authHeader.slice(7).trim());
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  const { problemText, referralCode } = (req.body || {}) as {
    problemText?: string;
    referralCode?: string;
  };
  const trimmed = typeof problemText === 'string' ? problemText.trim() : '';
  if (trimmed.length < 5 || trimmed.length > 2000) {
    res.status(400).json({ error: 'Problem description must be 5 to 2000 characters' });
    return;
  }

  const db = getFirestore(app, DATABASE_ID);
  const cleanRef = sanitizeReferral(referralCode);
  let activeReferral = '';
  if (cleanRef) {
    const refDoc = await db.collection('referrals').doc(cleanRef).get();
    if (refDoc.exists && refDoc.data()?.active === true) {
      activeReferral = cleanRef;
    }
  }

  const docRef = await db.collection('problems').add({
    uid: decoded.uid,
    problemText: trimmed,
    campus: CAMPUS_LABEL,
    referralCode: activeReferral,
    createdAt: FieldValue.serverTimestamp(),
  });

  res.status(201).json({ ok: true, id: docRef.id });
});

export const setTeamMemberRole = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const db = getFirestore(app, DATABASE_ID);
  const callerEmail = request.auth.token.email;
  const callerVerified = request.auth.token.email_verified === true;
  const isClaimAdmin = request.auth.token.admin === true;
  const isBootstrapped =
    callerVerified &&
    typeof callerEmail === 'string' &&
    callerEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  let isDbAdmin = false;
  if (!isClaimAdmin && !isBootstrapped) {
    const adminDoc = await db.collection('admins').doc(request.auth.uid).get();
    const tmDoc = await db.collection('team_members').doc(request.auth.uid).get();
    isDbAdmin =
      adminDoc.exists ||
      (tmDoc.exists && tmDoc.data()?.active === true && tmDoc.data()?.role === 'admin');
  }

  if (!isClaimAdmin && !isBootstrapped && !isDbAdmin) {
    throw new HttpsError('permission-denied', 'Only verified admins can manage team roles.');
  }

  const { uid, name, email, role, active } = (request.data || {}) as {
    uid?: string;
    name?: string;
    email?: string;
    role?: 'admin' | 'coordinator' | 'viewer';
    active?: boolean;
  };

  if (!uid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
    throw new HttpsError('invalid-argument', 'Valid target UID is required.');
  }
  if (!name || name.trim().length < 2 || name.trim().length > 100) {
    throw new HttpsError('invalid-argument', 'Name must be 2-100 characters.');
  }
  if (role !== 'admin' && role !== 'coordinator' && role !== 'viewer') {
    throw new HttpsError('invalid-argument', 'Invalid role.');
  }

  const isActive = typeof active === 'boolean' ? active : true;

  await getAuth(app).setCustomUserClaims(uid, {
    admin: isActive && role === 'admin',
    role,
    active: isActive,
  });

  await db.collection('team_members').doc(uid).set(
    {
      uid,
      name: name.trim(),
      email: typeof email === 'string' ? email.trim().slice(0, 150) : '',
      role,
      active: isActive,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  if (isActive && role === 'admin') {
    await db.collection('admins').doc(uid).set(
      {
        uid,
        email: typeof email === 'string' ? email.trim().slice(0, 150) : '',
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } else {
    await db.collection('admins').doc(uid).delete().catch(() => undefined);
  }

  return { ok: true, uid, role, active: isActive };
});
