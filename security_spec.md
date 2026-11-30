# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Identity Integrity**: A user can only create or read their own `users/{userId}` document (`userId == request.auth.uid`), unless the caller is verified admin (`hrdscb2@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`).
2. **No Self-Assigned Privilege Escalation**: Regular users cannot set `role: "admin"` on create or modify `role` or `status` on update.
3. **Time-Lock Integrity (Kunci Waktu Perangkat)**: On `attendance/{recordId}` creation, `recordId` must strictly equal `${request.auth.uid}_${dateKey}` and `hasCheckedOut` must be `false`. Once created, regular users cannot modify `checkInDeviceIso`, `checkInDeviceLocal`, `checkInDeviceMs`, `checkInLat`, `checkInLng`, `createdAt`, or `userId`.
4. **Terminal State Locking**: Once `hasCheckedOut == true`, regular users cannot update `attendance/{recordId}` again. Only `isAdmin()` can perform administrative corrections.
5. **PII Isolation**: `users/{userId}` and `attendance/{recordId}` contain email/GPS coordinates and are never readable via blanket `isSignedIn()` queries. `list` rules explicitly enforce `resource.data.userId == request.auth.uid || isAdmin()`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are strictly validated against `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Privilege Escalation on User Create**: Creating `/users/attackerUid` with `{ role: "admin", ... }`.
2. **Role Mutation on User Update**: Updating `/users/attackerUid` to change `role` from `"user"` to `"admin"`.
3. **Shadow Field Injection on User Create**: Creating `/users/attackerUid` with extra ghost field `{ isVerifiedAdmin: true }`.
4. **PII Blanket Read**: Calling `getDoc('/users/victimUid')` or `getDocs('/users')` as non-admin user.
5. **Email Spoofing Attack**: Request with `request.auth.token.email == 'hrdscb2@gmail.com'` when `request.auth.token.email_verified == false`.
6. **Attendance Identity Spoofing**: Creating `/attendance/victimUid_2026-11-29` as `attackerUid` with `userId: "victimUid"`.
7. **Pre-Completed Check-Out Bypass**: Creating `/attendance/attackerUid_2026-11-29` with `hasCheckedOut: true`.
8. **Check-In Time Tampering on Update**: Updating `/attendance/attackerUid_2026-11-29` during Check-Out to alter `checkInDeviceLocal` from `"09:45:00"` to `"07:55:00"`.
9. **Terminal State Re-Edit**: Updating `/attendance/attackerUid_2026-11-29` after `hasCheckedOut == true` to modify `checkOutDeviceLocal`.
10. **ID Poisoning / Oversized String**: Writing a 2000-char string into `recordId` or `checkInNote` (> 200 chars).
11. **Timestamp Forgery**: Creating `/attendance/attackerUid_2026-11-29` with `createdAt` set to a client-chosen past date instead of `request.time`.
12. **Unauthorized Settings Mutation**: Regular user attempting to update `/settings/attendance` (`defaultWorkStart`).
