# Stage 5: separate-file ledger — synthetic experiment only

Run: `python3 research/stage5/independent-ledger/experiment.py`

Work Cloud / Python 3.12.16, 2026-12-12 05:48 JST. This prototype creates separate primary, ledger and recovery files in one temporary local directory. It performs atomic file replacement, file and directory fsync as calls to the OS. It does not establish physical-media durability or genuine actor, filesystem, media, authority or disaster independence. No real user data.

An externally supplied expected generation and hash must be available: a missing or mismatching anchor stops as UNKNOWN. This is an input to the experiment, not an independently provisioned trust anchor. Simulated interruption is created by writing only one file, not by killing a process or cutting power. Tests are self-checks by the implementer, not independent review.

Observed normal and completed readback accepted; primary-only, ledger-only, old expectation, absent anchor, mismatched external anchor, corrupted ledger and revoked entry stop. Demonstration: if primary, ledger and anchor all roll back together, the old state is accepted; detection is impossible without an independently protected observation. Recovery-file readback is not an end-to-end restoration test. Duplicate write, concurrency, real process termination, physical medium and separate authority are NOT_TESTED. This is not suitable for production.

## Independence levels — research hypotheses

| Level | Separation | Shared failure or operational concern |
|---|---|---|
| IL-0 | Same DB | Shared rollback, corruption, operator, rights |
| IL-1 | Separate DB/file | Same process, permissions, filesystem, medium; two-file update is not atomic |
| IL-2 | Separate actor/permissions | Need verifiable identity, authorization and independently protected freshness; may share medium |
| IL-3 | Separate physical medium | Shared power, operator, software, deletion policy; restore must be tested |
| IL-4 | Separate facility/failure domain | Sync delay, credentials, cost and recovery procedures still matter |

Levels describe distinct axes and are not automatically cumulative. Costs and operational burden depend on implementation and are not measured. Latestness requires a trustworthy independent observation and cannot be inferred from a content hash alone. Compare SQLite transaction atomicity within one DB with cross-file updates that require an explicit protocol and crash recovery. Model security, authority, synchronization, retention and recovery before any adoption. PR #10's same-DB SQLite experiment remains IL-0, not an independent ledger.
