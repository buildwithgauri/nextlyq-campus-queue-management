# Turnly Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Role Separation**: Public sign-ups can ONLY create `users/{uid}` with `role == 'student'`. A student can never create or update `staffMembers/{uid}`, `staffInvites/{inviteKey}`, or `services/{serviceId}`.
2. **PII Isolation**: Student email is stored ONLY in `users/{uid}` (readable by owner and Super-Admin only). Staff Admins read `tokens/{tokenId}` (which stores only `studentName`, `studentRollNo`, `tokenNumber`) and ONLY for services in their `serviceIds`.
3. **Anonymous Queue Visibility**: `services/{serviceId}/slots/{slotId}` contains zero PII and zero UIDs, allowing students to compute live positions and wait times without reading other students' `tokens/{tokenId}`.
4. **Atomic Token Creation & Limits**: Creating a token must atomically update `serviceCounters/{serviceId}.nextSeq` by `+1`, create `services/{serviceId}/slots/{tokenId}`, and append `serviceId` to `studentLimits/{uid}.activeServiceIds` (enforcing max 3 active tokens, max 1 per service, and rate limiting).
5. **Server-Verified Counter Conflict**: Claiming "I'm at another counter" requires `conflictVerifiedTokenId` pointing to a distinct token owned by the same student whose server-side status is currently `'Called'`.
6. **Correction & Return Guard**: Only assigned Staff or Super-Admin can transition a token to `'On hold'` with `sendBackCount <= 2`. Students can only move their own `'On hold'` token to `'Returning'` before `correctionDeadline`.
7. **Immutable Audit Log**: `auditLogs/{logId}` is strictly append-only (`allow update, delete: if false`) and writable only by Staff or Super-Admin with `actorUid == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: Student creates `users/{uid}` with `{ role: 'super_admin' }` -> DENIED (`role == 'student'` enforced).
2. **Self-Promoting Staff Record**: Student creates `staffMembers/{uid}` with `{ role: 'staff', serviceIds: ['assignment'] }` without a matching active `staffInvites` doc -> DENIED.
3. **Cross-Student Token Read**: Student A calls `get(tokens/{studentBTokenId})` or `list(tokens)` without `where('studentUid', '==', uid)` -> DENIED.
4. **Cross-Student PII Read**: Staff Admin calls `get(users/{studentUid})` to read student email -> DENIED.
5. **Cross-Service Staff Access**: Library Staff Admin attempts `update(tokens/{assignmentTokenId})` or `update(services/assignment)` -> DENIED.
6. **Student Service Tampering**: Student attempts `update(services/assignment, { status: 'closed' })` -> DENIED.
7. **Bypassing 3-Token Cap**: Student with 3 active `activeServiceIds` attempts to create a 4th token -> DENIED.
8. **Duplicate Service Token**: Student already holding an active token in `assignment` attempts to join `assignment` again -> DENIED.
9. **Fake Conflict Carry-Over**: Student updates their `'Called'` token to `'Carried-over'` citing a non-Called or someone else's `conflictVerifiedTokenId` -> DENIED.
10. **Student Self-Granting On Hold / Returning Priority**: Student creates or updates a token directly to `status: 'Returning'` or `status: 'On hold'` from `'Waiting'` -> DENIED.
11. **Shadow / Ghost Field Injection**: User includes an undocumented `isBypassed: true` field on `tokens/{tokenId}` or `users/{uid}` -> DENIED (`hasOnly` check).
12. **Audit Log Tampering**: Staff Admin attempts to `delete` or `update` an `auditLogs/{logId}` document -> DENIED.
