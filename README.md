# SWIGGY CAMPUS SOLUTION — SRM University-AP

An independent student innovation concept web application for **SRM University-AP, Amaravati, Andhra Pradesh, India**, built with React, TypeScript, Tailwind CSS, Express, Firebase Authentication, Cloud Firestore, and Firebase Cloud Functions.

> **Disclaimer:** This is an independent student concept project, not an official Swiggy product.

---

## Architecture & Project Files

- `src/pages/VotingPage.tsx` — Public student voting page containing **Section A (Our Idea)** and **Section B (Campus Problems)**, referral attribution preservation (`?ref=TEAM01`), and Swiggy-inspired animated confirmation.
- `src/pages/AdminPage.tsx` — Protected `/admin` dashboard with live Firestore metrics, Vote Tracking table, Referral Link generator, Campus Problems management, Team Member RBAC access control, and Excel-compatible CSV exports.
- `src/lib/firebase.ts` & `firebase-applet-config.json` — Modular Firebase SDK initialization bound to project `spt-voting-db`.
- `firestore.rules` & `firebase-blueprint.json` — Hardened Firestore Security Rules enforcing one immutable vote per UID, strict schema/size checks, admin-only IP isolation (`votes/{uid}/private/network`), and team member role boundaries.
- `server.ts` — Express + Vite backend capturing trusted server-side IP signals on `/api/vote` when Admin SDK credentials are present.
- `functions/src/index.ts` — Production Firebase Cloud Functions v2 (`submitVote`, `submitProblem`, `setTeamMemberRole`).

---

## 1. Local Development Setup

```bash
npm install
cp .env.example .env
npm run dev
```

The app runs on `http://localhost:3000`.

### Run Unit Tests & Type Checking

```bash
npm test
npm run lint
npm run build
```

---

## 2. Firebase Authentication Setup (Required in Firebase Console)

Open the Firebase Console for project **`spt-voting-db`** (`Authentication → Sign-in method`):

1. **Google Sign-In**: Enabled for Admin & Team Member login (and available as fallback for students if Anonymous Auth is off).
2. **Anonymous Authentication** (for frictionless One-Session-One-Vote):
   - Go to **Authentication → Sign-in method → Add new provider → Anonymous** and click **Enable**.
3. **Email/Password** (optional, if you want admins/team members to sign in with email & password in addition to Google).

---

## 3. Admin & Custom Claims Setup

Never use a hardcoded public password. Admin access is verified through:

1. **Bootstrapped Admin Email** (`snehith.agentesports@gmail.com` with verified email) or explicit `/admins/{uid}` / `/team_members/{uid}` records enforced in `firestore.rules`.
2. **Firebase Auth Custom Claims** via `scripts/set-admin-claim.mjs` or the `setTeamMemberRole` Cloud Function:

```bash
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
node scripts/set-admin-claim.mjs your-admin@srmap.edu.in
```

After running the script, sign out and sign back in on `/admin` so the refreshed ID token includes the new custom claims.

---

## 4. Deploy Firestore Rules, Cloud Functions & Hosting

Install the Firebase CLI (`npm install -g firebase-tools`) and authenticate (`firebase login`), then run:

```bash
# 1. Select project
firebase use spt-voting-db

# 2. Deploy Firestore rules & indexes
firebase deploy --only firestore

# 3. Install & deploy Cloud Functions (for server-side IP capture & custom claims)
cd functions && npm install && npm run build && cd ..
firebase deploy --only functions

# 4. Build frontend and deploy to Firebase Hosting
npm run build
firebase deploy --only hosting
```

If you deploy Cloud Functions to a custom region/URL without Firebase Hosting rewrites, set `VITE_CLOUD_FUNCTION_BASE_URL` in `.env` before running `npm run build`.
