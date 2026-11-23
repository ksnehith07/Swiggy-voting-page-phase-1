/**
 * Admin Bootstrap Script — Sets Firebase Auth Custom Claims (`admin: true`)
 * and registers the user in `admins/{uid}` in Firestore.
 *
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   node scripts/set-admin-claim.mjs snehith.agentesports@gmail.com
 */

import admin from 'firebase-admin';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import fs from 'node:fs';
import path from 'node:path';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const targetEmail = process.argv[2];
if (!targetEmail) {
  console.error('Usage: node scripts/set-admin-claim.mjs <admin-email>');
  process.exit(1);
}

admin.initializeApp({
  projectId: firebaseConfig.projectId,
});

const user = await admin.auth().getUserByEmail(targetEmail);
await admin.auth().setCustomUserClaims(user.uid, {
  admin: true,
  role: 'admin',
  active: true,
});

const db = getFirestore(admin.app(), firebaseConfig.firestoreDatabaseId);
await db.collection('admins').doc(user.uid).set(
  {
    uid: user.uid,
    email: user.email || targetEmail,
    createdAt: FieldValue.serverTimestamp(),
  },
  { merge: true }
);

console.log(`Granted admin custom claim and Firestore registry access to ${targetEmail} (UID: ${user.uid}).`);
