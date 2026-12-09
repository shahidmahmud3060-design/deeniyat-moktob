# Security Specification — দ্বীনিয়াত মক্তব সাতক্ষীরা (Firestore Rules)

## 1. Data Invariants
1. **Default Deny**: No document in Firestore is readable or writable unless explicitly matched and authorized.
2. **Verified Users & Bootstrapped Admin**: All writes and private reads require `request.auth != null && request.auth.token.email_verified == true`. Admin privilege is granted to the bootstrapped admin (`nafiz007khira@gmail.com` with `email_verified == true`) or UIDs listed in `/admins/{uid}`.
3. **Master Gate Isolation**: Every subcollection under `/centres/{branchId}/...` (`students`, `feePayments`, `expenses`, `deposits`, `otherIncomes`, `bookSales`, `teacherWithdrawals`, `attendanceRecords`, `books`) verifies that `/centres/{branchId}` exists and that the caller is either Admin or an authorized member in `/centres/{branchId}/members/{request.auth.uid}`.
4. **Strict Key Allowlists & Size Bounds**: Every `create` verifies exact `hasAll` + `hasOnly` keys; every `update` wraps `isValid[Entity](incoming())` and enforces `affectedKeys().hasOnly(...)` with immutable `id`, `branchId`, `createdAt`, and server-enforced `request.time` timestamps.
5. **PII Isolation**: `/teachers/{teacherId}` and `/teachers/{teacherId}/private/credentials` are readable/writable ONLY by `isAdmin()`. `/centreClaims/{claimHash}` contains zero PII (`phone`, `address`, `email`, `password`) and forbids `list` for non-admins.
6. **Atomic Claim Membership**: Claiming a centre writes `/centres/{branchId}/members/{uid}` and `/users/{uid}/memberships/{branchId}` atomically (`existsAfter`).
7. **Zero-Lookup List Rules**: All `allow list` rules evaluate only `request.auth.token` and `resource.data` (no `get()`/`exists()` inside `allow list`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Student Read**: Anonymous request reading `/centres/branch_1/students/s1`.
2. **Email Spoofing Admin**: Token with `email: "nafiz007khira@gmail.com"` and `email_verified: false` attempting to create `/centres/branch_1`.
3. **Blanket List Scraping**: Non-admin authenticated user executing `list` on `/teachers` or `/centreClaims`.
4. **Shadow Update Ghost Field**: Verified teacher updating `/centres/branch_1/students/s1` with extra field `isAdmin: true`.
5. **Cross-Centre Write Poisoning**: Teacher member of `branch_1` attempting to create a student under `/centres/branch_2/students/s99`.
6. **BranchId Mismatch**: Creating `/centres/branch_1/feePayments/p1` with `branchId: "branch_2"`.
7. **Client Timestamp Tampering**: Creating `/centres/branch_1/expenses/e1` with `createdAt` set to a forged past date instead of `request.time`.
8. **Immutable Field Mutation**: Updating `/centres/branch_1/students/s1` to alter `createdAt` or `branchId`.
9. **Oversized Document ID Poisoning**: Creating `/centres/branch_1/students/<1500-char-string>` or invalid characters (`../hack`).
10. **PII Blanket Exposure**: Non-admin user reading `/teachers/t1` or `/teachers/t1/private/credentials`.
11. **Unbounded Array Exhaustion**: Creating a student with `allowedUids` array of length 10 or non-string element `[123]`.
12. **Orphan Membership Claim**: User creating `/centres/branch_1/members/{uid}` without an active matching `/centreClaims/{claimHash}` or without atomic `/users/{uid}/memberships/branch_1`.
