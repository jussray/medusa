# Offline Medusa v1.1 Parts A and B

Standalone Python 3 assessment and defense recorders. The Node scrutiny engine and existing web runtime are unchanged. No networking, external actions, or exploit execution. Run from a private local directory with absolute script paths; do not commit assessment records. Concurrent writers are not supported. Evidence, pass completion and control verification are user-attested.

Part A commands: new, set, add, adversary, stone, rebut, cut, complete, status, verdict, report, demo. Complete passes explicitly in order, e.g. python3 medusa.py complete NAME pass1. Routine only requires pass1; consequential and irreversible require all five, evidence for a verified stone, and recorded rebuttals and cuts.

Part B commands: audit, protect, defend, verify, guard, brief, status. Protect creates a new redacted copy and manifest with the redacted artifact hash; it deliberately omits secret-value hashes. Detection is heuristic. Guard exit 0 is advisory only, not authorization. Exit 1 is deny, exit 2 invalid input, audit exit 4 potential secret, exit 5 potential PII. --require-defense requires recorded verification, not merely a plan. --allow-unredacted never bypasses secret checks.

Run synthetic regression tests: python3 -m unittest discover -s tests -p test_medusa_offline_cli.py.
