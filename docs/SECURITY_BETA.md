# Beta security verification
- npm audit on isolated dependency patch returned zero known vulnerabilities (Capacitor 8.7.1, tar override 8.1.9, unused zod/resolvers/typography removed).
- All 25 public hosted tables observed had RLS enabled, with no anonymous table SELECT privileges. Public accountability links intentionally expose a limited token-gated snapshot.
- Hosted rollback-only three-user test passed: private profiles, shared-league profiles, invitation, denial of fabricated activity and direct score writes.
- Server-owned derived records now have no browser DML grants, in addition to row policies.
- Website headers restrict executable scripts and network origins, framing, referrers and insecure requests; verify on the deployed domain.
- Existing sessions remain persistent. New/reset passwords require at least seven characters with upper/lowercase, a number and a symbol in app UI and local auth config. This owner-requested minimum trades some resistance to guessing for convenience; longer unique passwords remain recommended. Hosted Auth minimum password length, compromised password protection (if plan supports it), CAPTCHA/rate limits, and access-token lifetime must be reviewed in dashboard; client-side requirements are not server enforcement.
- Device imports and manual check-ins are self-reported/client-supplied. Do not describe them as tamper-proof without server-side attestation. Review permission checks on exposed authorized RPCs, privacy/retention, account deletion and backup/restore before public launch.
- Re-run all frontend, database, browser, native compile and security checks on this commit. Do not waive failed tests or promote to production until verified.
