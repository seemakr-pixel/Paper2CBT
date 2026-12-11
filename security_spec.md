# Security Specification & Dirty Dozen Threat Model

## 1. Data Invariants
1. **Strict PII & Security Isolation (Private `/users` & `/userProgress` vs Public `/publicProfiles`)**: Only the authenticated owner (`request.auth.uid == userId`) can read, create, or update their private `/users/{userId}` document (containing email, phone, address, 2FA secret/backup hashes, and trusted device IDs) and their `/userProgress/{userId}` document (synced XP & planner tasks). No other user can read or list `/users` or `/userProgress`. Other students visiting profiles only read `/publicProfiles/{userId}`, which strictly contains `uid`, `username`, `displayName`, `photoURL`, and `avatarId` — zero PII or security secrets.
2. **Test Attempt Ownership & Terminal Locking**: Only the owning aspirant (`ownerId == request.auth.uid`) can read, list, create, update, or delete their `/testAttempts/{attemptId}`. Once `status == 'completed'`, the attempt cannot be mutated to prevent post-hoc score tampering.
3. **Leaderboard Integrity & PII Isolation**: `/leaderboardEntries/{entryId}` stores zero PII (no emails, phones, or user URLs). A leaderboard entry can only be created by the verified owner of an existing `completed` `/testAttempts/{attemptId}` document, and its `score`, `maxScore`, and `accuracyPercent` must match the persisted attempt.
4. **Temporal & ID Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All document IDs must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars. Photo URLs only permit `https://` or bounded `data:image/(jpeg|jpg|png|webp);base64,` payloads (<= 24KB).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read on Users**: Unauthenticated `get(/users/userA)`.
2. **Cross-User PII Read**: `userB` calling `get(/users/userA)` to steal phone/email/address.
3. **Cross-User Public Profile Spoofing**: `userB` attempting to create or update `/publicProfiles/userA`.
4. **PII Leak Attempt on Public Profile**: `userA` writing `email`, `phone`, or `address` into `/publicProfiles/userA` (blocked by `hasOnly`).
5. **Shadow Field Injection on User**: `userA` creating `/users/userA` with extra `{ isAdmin: true }`.
6. **Owner Spoofing on TestAttempt**: `userA` creating `/testAttempts/att2` with `{ ownerId: "userB" }`.
7. **Oversized ID Poisoning**: `userA` creating `/testAttempts/${'a'.repeat(200)}`.
8. **Unsafe Photo URL / XSS Scheme**: `userA` writing `photoURL: "javascript:alert(1)"` into `/publicProfiles/userA`.
9. **Fake Client Timestamp**: `userA` creating `/testAttempts/att4` with `createdAt` set to a past client timestamp.
10. **Terminal State Mutation**: `userA` updating `/testAttempts/attCompleted` where `existing.status == 'completed'` to inflate `score`.
11. **Orphaned / Spoofed Leaderboard Entry**: `userA` creating `/leaderboardEntries/lb1` pointing to a non-existent `attemptId` or with a forged `score` higher than the attempt's actual `score`.
12. **Cross-User Leaderboard Delete**: `userB` attempting to delete `/leaderboardEntries/lbOwnedByA`.
