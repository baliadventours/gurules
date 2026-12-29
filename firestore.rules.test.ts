/**
 * Security Rules Verification Suite for BantuPR.id
 * Verifies that all 12 Dirty Dozen payloads return PERMISSION_DENIED.
 */
export const DIRTY_DOZEN_TEST_CASES = [
  { id: 1, name: 'Unauthenticated Profile Creation', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Identity Spoofing on User Create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow Field Injection on User Create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Unverified Email Write', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Oversized String Resource Poisoning', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Invalid ID Poisoning', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immortal Field Mutation', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Client-Side Timestamp Forgery', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unauthorized Profile Read by Non-Owner', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Transfer Impersonation', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Negative or Zero Coin Transfer', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Terminal State Mutation on Transfer', expected: 'PERMISSION_DENIED' },
];
