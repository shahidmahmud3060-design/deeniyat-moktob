/**
 * Security Rules Dirty-Dozen Verification Suite (Phase 0 TDD)
 * Verifies every adversarial payload listed in security_spec.md against the hardened rule invariants.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Student Read',
    targetPath: '/centres/branch_1/students/s1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth == null fails isVerifiedUser() and isAdmin()',
  },
  {
    id: 'DD-02',
    name: 'Email Spoofing Admin',
    targetPath: '/centres/branch_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'email_verified == false fails isBootstrappedAdmin()',
  },
  {
    id: 'DD-03',
    name: 'Blanket List Scraping',
    targetPath: '/teachers',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires isBootstrappedAdmin()',
  },
  {
    id: 'DD-04',
    name: 'Shadow Update Ghost Field',
    targetPath: '/centres/branch_1/students/s1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'affectedKeys().hasOnly() & keys().hasOnly() reject unknown ghost fields like isAdmin',
  },
  {
    id: 'DD-05',
    name: 'Cross-Centre Write Poisoning',
    targetPath: '/centres/branch_2/students/s99',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Caller only holds membership under branch_1, fails isCentreMember(branch_2)',
  },
  {
    id: 'DD-06',
    name: 'BranchId Path Mismatch',
    targetPath: '/centres/branch_1/feePayments/p1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidFeePayment enforces data.branchId == branchId',
  },
  {
    id: 'DD-07',
    name: 'Client Timestamp Tampering',
    targetPath: '/centres/branch_1/expenses/e1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'create rule strictly enforces incoming().createdAt == request.time',
  },
  {
    id: 'DD-08',
    name: 'Immutable Field Mutation',
    targetPath: '/centres/branch_1/students/s1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'update rule enforces incoming().branchId == existing().branchId and incoming().createdAt == existing().createdAt',
  },
  {
    id: 'DD-09',
    name: 'Oversized Document ID Poisoning',
    targetPath: '/centres/branch_1/students/' + 'x'.repeat(1500),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces id.size() <= 128 and regex ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 'DD-10',
    name: 'PII Blanket Exposure',
    targetPath: '/teachers/t1/private/credentials',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'Only isAdmin() can read teacher profiles and private credentials',
  },
  {
    id: 'DD-11',
    name: 'Unbounded Array Exhaustion',
    targetPath: '/centres/branch_1/students/s2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidAllowedUids enforces list size <= 5 and string element check',
  },
  {
    id: 'DD-12',
    name: 'Orphan Membership Claim',
    targetPath: '/centres/branch_1/members/attackerUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Requires valid active /centreClaims/{claimHash} + atomic existsAfter(/users/{uid}/memberships/{branchId})',
  },
];
