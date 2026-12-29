# Security Specification — BantuPR.id Firestore Rules

## 1. Data Invariants
1. Every `/users/{userId}` document is strictly owned by `request.auth.uid == userId` (or an admin in `/admins/{uid}`).
2. No PII (`email`, `phone`, `address`) is stored in `/users/{userId}`; only `uid`, `bantuprId`, `displayName`, `educationStage`, `educationGrade`, `coins`, `isVip`, `createdAt`, and `updatedAt`.
3. Every `/transfers/{transferId}` document must have `senderUid == request.auth.uid`, `amount >= 1 && amount <= 10000`, `status == 'completed'`, and `createdAt == request.time`. Transfers are immutable once created.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Profile Creation**: `auth = null`, creating `/users/user_1` -> `PERMISSION_DENIED`.
2. **Identity Spoofing on User Create**: `auth.uid = 'user_1'`, creating `/users/user_2` or setting `uid: 'user_2'` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on User Create**: Adding `role: 'superadmin'` or `isVerified: true` to `/users/user_1` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: `auth.token.email_verified = false` attempting to create `/users/user_1` -> `PERMISSION_DENIED`.
5. **Oversized String Resource Poisoning**: `displayName` with 5,000 characters (> 100 limit) -> `PERMISSION_DENIED`.
6. **Invalid ID Poisoning**: Document ID containing special characters or > 128 chars -> `PERMISSION_DENIED`.
7. **Immortal Field Mutation (`createdAt` / `uid` / `bantuprId`)**: Updating `createdAt` or `uid` on `/users/user_1` -> `PERMISSION_DENIED`.
8. **Client-Side Timestamp Forgery**: Creating `/users/user_1` with a past/future `createdAt != request.time` -> `PERMISSION_DENIED`.
9. **Unauthorized Profile Read by Non-Owner**: `auth.uid = 'user_2'` attempting `get` on `/users/user_1` -> `PERMISSION_DENIED`.
10. **Transfer Impersonation**: `auth.uid = 'user_1'` creating `/transfers/tx_1` with `senderUid: 'user_2'` -> `PERMISSION_DENIED`.
11. **Negative or Zero Coin Transfer**: Creating `/transfers/tx_1` with `amount: -50` -> `PERMISSION_DENIED`.
12. **Terminal State Mutation on Transfer**: Attempting to `update` or `delete` an existing `/transfers/tx_1` document -> `PERMISSION_DENIED`.
