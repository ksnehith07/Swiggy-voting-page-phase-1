import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from './firebase-applet-config.json';
import {
  CAMPUS_FULL_LABEL,
  COLLECTIONS,
  PATTERNS,
  VOTING_CLOSED_MESSAGE,
  VOTING_DEADLINE_ISO,
  VOTING_DEADLINE_MS,
} from './src/utils/constants';
import { isVotingClosedAt } from './src/utils/countdown';
import { sanitizeReferralCode, validateVotePayload, type VoteChoice } from './src/utils/validation';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function initFirebaseAdmin(): App {
  const existing = getApps();
  if (existing.length > 0 && existing[0]) {
    return existing[0];
  }
  const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawCreds && rawCreds.trim().startsWith('{')) {
    const parsed = JSON.parse(rawCreds) as ServiceAccount;
    return initializeApp({
      credential: cert(parsed),
      projectId: firebaseConfig.projectId,
    });
  }
  if (rawCreds && fs.existsSync(rawCreds)) {
    const parsed = JSON.parse(fs.readFileSync(rawCreds, 'utf8')) as ServiceAccount;
    return initializeApp({
      credential: cert(parsed),
      projectId: firebaseConfig.projectId,
    });
  }
  return initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const adminApp = initFirebaseAdmin();

function extractTrustedClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0]).split(',')[0].trim().slice(0, 64);
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

interface CachedDeviceVote {
  uid: string;
  choice: VoteChoice;
  campus: string;
  referralCode: string;
  createdAtMs: number;
}

const DEVICE_LOCK_SALT = process.env.DEVICE_LOCK_SALT || 'swiggy-campus-solution-srm-ap-v1';
const votedDeviceLockIds = new Map<string, CachedDeviceVote>();
const votedBrowserTokens = new Map<string, CachedDeviceVote>();

function sanitizeHardwareSignature(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase();
  return PATTERNS.DEVICE_LOCK_ID.test(clean) ? clean : '';
}

function sanitizeBrowserToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '').slice(0, 64);
  return clean.length >= 8 ? clean : '';
}

function computeServerDeviceLockId(serverIp: string, hardwareSignature: string): string {
  if (!hardwareSignature) return '';
  return crypto
    .createHash('sha256')
    .update(`${serverIp}::${hardwareSignature}::${DEVICE_LOCK_SALT}`)
    .digest('hex');
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const serverNowMs = Date.now();
    res.json({
      ok: true,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      serverNowMs,
      deadlineMs: VOTING_DEADLINE_MS,
      isClosed: isVotingClosedAt(serverNowMs, VOTING_DEADLINE_MS),
    });
  });

  app.get('/api/voting-status', (_req: Request, res: Response) => {
    const serverNowMs = Date.now();
    const isClosed = isVotingClosedAt(serverNowMs, VOTING_DEADLINE_MS);
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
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

  app.post('/api/vote-guard', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    let decoded: DecodedIdToken;
    try {
      decoded = await getAuth(adminApp).verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
      return;
    }

    const body = (req.body ?? {}) as {
      hardwareSignature?: string;
      browserToken?: string;
      action?: string;
      vote?: Partial<CachedDeviceVote>;
    };

    const hardwareSignature = sanitizeHardwareSignature(body.hardwareSignature);
    const browserToken = sanitizeBrowserToken(body.browserToken);
    const serverIp = extractTrustedClientIp(req);
    const deviceLockId = computeServerDeviceLockId(serverIp, hardwareSignature);

    const serverNowMs = Date.now();
    const isClosed = isVotingClosedAt(serverNowMs, VOTING_DEADLINE_MS);

    if (body.action === 'mark' && body.vote && !isClosed) {
      const record: CachedDeviceVote = {
        uid: decoded.uid,
        choice: body.vote.choice === 'Disagree' ? 'Disagree' : 'Agree',
        campus: CAMPUS_FULL_LABEL,
        referralCode: sanitizeReferralCode(body.vote.referralCode),
        createdAtMs:
          typeof body.vote.createdAtMs === 'number' ? body.vote.createdAtMs : serverNowMs,
      };
      if (deviceLockId && !votedDeviceLockIds.has(deviceLockId)) {
        votedDeviceLockIds.set(deviceLockId, record);
      }
      if (browserToken && !votedBrowserTokens.has(browserToken)) {
        votedBrowserTokens.set(browserToken, record);
      }
    }

    const existingVote =
      (deviceLockId ? votedDeviceLockIds.get(deviceLockId) : undefined) ||
      (browserToken ? votedBrowserTokens.get(browserToken) : undefined) ||
      null;

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      deviceLockId,
      serverAlreadyVoted: Boolean(existingVote),
      existingVote,
      serverNowMs,
      deadlineMs: VOTING_DEADLINE_MS,
      isClosed,
    });
  });

  app.post('/api/vote', async (req: Request, res: Response) => {
    const serverNowMs = Date.now();
    if (isVotingClosedAt(serverNowMs, VOTING_DEADLINE_MS)) {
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
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    let decoded: DecodedIdToken;
    try {
      decoded = await getAuth(adminApp).verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
      return;
    }

    const body = (req.body ?? {}) as {
      choice?: string;
      referralCode?: string;
      hardwareSignature?: string;
      browserToken?: string;
    };
    const validated = validateVotePayload({
      uid: decoded.uid,
      choice: String(body.choice ?? ''),
      referralCode: sanitizeReferralCode(body.referralCode),
    });

    if (!validated.valid || !validated.value) {
      res.status(400).json({ error: validated.error ?? 'Invalid vote request.' });
      return;
    }

    const serverIp = extractTrustedClientIp(req);
    const hardwareSignature = sanitizeHardwareSignature(body.hardwareSignature);
    const browserToken = sanitizeBrowserToken(body.browserToken);
    const deviceLockId = computeServerDeviceLockId(serverIp, hardwareSignature);

    const cachedDuplicate =
      (deviceLockId ? votedDeviceLockIds.get(deviceLockId) : undefined) ||
      (browserToken ? votedBrowserTokens.get(browserToken) : undefined);

    if (cachedDuplicate) {
      res.status(409).json({
        code: 'ALREADY_VOTED',
        alreadyVoted: true,
        deviceLockId,
        existingVote: cachedDuplicate,
        error: 'You have already submitted your vote. Thank you!',
      });
      return;
    }

    const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

    try {
      const voteRef = db.collection(COLLECTIONS.VOTES).doc(decoded.uid);
      const privateIpRef = voteRef.collection('private').doc('network');
      const lockRef = deviceLockId
        ? db.collection(COLLECTIONS.DEVICE_LOCKS).doc(deviceLockId)
        : null;

      let activeReferral = '';
      if (validated.value.referralCode) {
        const refSnap = await db
          .collection(COLLECTIONS.REFERRALS)
          .doc(validated.value.referralCode)
          .get();
        if (refSnap.exists && refSnap.data()?.active === true) {
          activeReferral = validated.value.referralCode;
        }
      }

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
          choice: validated.value!.choice,
          campus: CAMPUS_FULL_LABEL,
          referralCode: activeReferral,
          createdAt: now,
        });
        if (lockRef) {
          tx.set(lockRef, {
            lockId: deviceLockId,
            uid: decoded.uid,
            choice: validated.value!.choice,
            campus: CAMPUS_FULL_LABEL,
            referralCode: activeReferral,
            createdAt: now,
          });
        }
        tx.set(privateIpRef, {
          uid: decoded.uid,
          serverVerifiedIP: serverIp,
          createdAt: now,
        });
      });

      const recorded: CachedDeviceVote = {
        uid: decoded.uid,
        choice: validated.value.choice,
        campus: CAMPUS_FULL_LABEL,
        referralCode: activeReferral,
        createdAtMs: Date.now(),
      };
      if (deviceLockId) votedDeviceLockIds.set(deviceLockId, recorded);
      if (browserToken) votedBrowserTokens.set(browserToken, recorded);

      res.status(201).json({
        ok: true,
        serverIpCaptured: true,
        deviceLockId,
        vote: recorded,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'ALREADY_VOTED') {
        res.status(409).json({
          code: 'ALREADY_VOTED',
          alreadyVoted: true,
          deviceLockId,
          error: 'You have already submitted your vote. Thank you!',
        });
        return;
      }

      const msg = error instanceof Error ? error.message : String(error);
      if (
        msg.includes('Could not load the default credentials') ||
        msg.includes('UNAUTHENTICATED') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('default credentials')
      ) {
        res.status(200).json({
          ok: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          deviceLockId,
          error: 'Server Admin SDK credentials are not configured in this environment.',
        });
        return;
      }

      console.error('Error recording vote:', error);
      res.status(500).json({ error: 'Unable to record vote on server.' });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // When HMR/WebSocket is disabled in middleware mode, keep Vite's style/HMR exports
    // intact while skipping the dead WebSocket transport.connect() call.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */'
        );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SWIGGY CAMPUS SOLUTION server listening on http://localhost:${PORT}`);
  });
}

void startServer();
