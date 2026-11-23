# Security Specification — Swiggy Campus Solution

## 1. Data Invariants

1. **One Vote Per Authenticated UID & Device Lock**: Every document in `/votes/{voteId}` must have `voteId == request.auth.uid` and `data.uid == request.auth.uid`, and `/device_locks/{lockId}` atomically pairs a 64-char SHA-256 device lock hash with `/votes/{uid}` via `existsAfter()`. Updates and deletes on both `/votes/{voteId}` and `/device_locks/{lockId}` are unconditionally denied (`false`), ensuring votes and their attributed `referralCode` are immutable after submission.
2. **Strict Schema & No Ghost Fields**: Every collection enforces `data.keys().hasAll([...]) && data.keys().hasOnly([...])` with explicit string length bounds and regex guards on IDs (`^[a-zA-Z0-9_\-]+$`).
3. **Server Timestamp Enforcement**: Client writes must assert `data.createdAt == request.time` (and `updatedAt == request.time` on updates) so clients cannot backdate or forge timestamps.
4. **Server-Verified IP Isolation**: Client writes to `/votes/{voteId}` are forbidden from supplying `serverVerifiedIP`. Private network metadata lives in `/votes/{voteId}/private/network`, which is writable only by Admin SDK (Cloud Functions) and readable only by verified Admins (`isAdmin()`), never by students or non-admin team members.
5. **Privilege Separation (Admin vs Team Member vs Student)**:
   - Students can create their own single `/votes/{uid}` doc, read only their own `/votes/{uid}` doc, and create `/problems/{problemId}` docs. They cannot list votes, list problems, list referrals, or manage team access.
   - Active Team Members (`coordinator` / `viewer`) can list `/votes`, `/problems`, and `/referrals` for dashboard reporting, but cannot modify/delete votes, cannot read `/votes/{voteId}/private/*` (IP data), and cannot write to `/referrals`, `/team_members`, or `/admins`.
   - Verified Admins (`isAdmin()`) have full read access (including private IP records), can manage `/referrals` and `/team_members`, and can export reports. Email-based bootstrapped admin checks strictly require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Duplicate Vote Replay**: Authenticated student (`uid: "stu_1"`) tries to `set` or `update` `/votes/stu_1` when `/votes/stu_1` already exists -> `PERMISSION_DENIED`.
2. **UID Spoofing on Vote**: Student (`uid: "stu_1"`) tries to write `/votes/stu_2` or set `uid: "stu_2"` inside `/votes/stu_1` -> `PERMISSION_DENIED`.
3. **Client-Spoofed IP Field (Shadow Field)**: Student (`uid: "stu_1"`) submits `/votes/stu_1` with extra `serverVerifiedIP: "1.2.3.4"` -> `PERMISSION_DENIED`.
4. **Post-Vote Referral Tampering**: Student (`uid: "stu_1"`) tries to `update` `/votes/stu_1` to change `referralCode` from `""` to `"TEAM01"` -> `PERMISSION_DENIED`.
5. **Invalid Choice Value**: Student submits `/votes/stu_1` with `choice: "Maybe"` instead of `"Agree"` or `"Disagree"` -> `PERMISSION_DENIED`.
6. **Backdated Timestamp Forgery**: Student submits `/votes/stu_1` with `createdAt` set to a past `Timestamp` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Unauthorized Vote List Scraping**: Student (`uid: "stu_1"`) calls `getDocs(collection(db, "votes"))` -> `PERMISSION_DENIED`.
8. **Team Member Reading Private IP Subcollection**: Active non-admin team member (`role: "coordinator"`) attempts `getDoc(doc(db, "votes/stu_1/private/network"))` -> `PERMISSION_DENIED`.
9. **Team Member Escalating Own Role**: Active non-admin team member (`uid: "tm_1"`) attempts `update` on `/team_members/tm_1` changing `role` to `"admin"` -> `PERMISSION_DENIED`.
10. **Disabled Team Member Dashboard Access**: Disabled team member (`active: false`) attempts to `list` `/votes` or `/problems` -> `PERMISSION_DENIED`.
11. **Unverified Admin Email Spoof**: User with `email: "snehith.agentesports@gmail.com"` and `email_verified: false` attempts to `list` `/votes` -> `PERMISSION_DENIED`.
12. **Resource Exhaustion / ID Poisoning**: Student tries to create `/problems/<2KB string>` or submit a 50KB `problemText` -> `PERMISSION_DENIED`.
