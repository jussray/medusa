# Medusa & Athena | Cybersecurity Control Assurance

**Evidence-based security control scrutiny and constructive resilience assurance.**

Medusa is the security claim-validation layer of the Juss & Co. cybersecurity portfolio. Its offline CLI examines supplied claims and cited evidence, classifies them as CONFIRMED, CONTRADICTED or UNVERIFIABLE, and produces non-authorizing receipts. Athena is its constructive assurance counterpart: it documents which controls hold and what remains unproven.

| Security function | Current scope |
|---|---|
| Claim validation | Structured claims, assessment matrix and evidence scrutiny |
| Control assurance | Athena's offline control and resilience ledger checkers |
| Evidence traceability | Commit-bound assessment and receipt output |
| Archive provenance | Tracked ZIP identity and inventory checks; not execution verification |

**Who it serves:** security assurance teams, technical auditors and engineering control owners.

**Security boundary:** the tool evaluates supplied evidence; it does not independently certify a live environment, grant authorization, or conduct active security operations. Any online activity requires separate scope and approval.

---

Standalone offline/online decision scrutiny. See [the preserved v1.1 skill](medusa-v1_1-SKILL.md), [version registry](registry/medusa.json), and [manual handoff](docs/security-skill-handoff.md). Existing ZIP artifacts are preserved; their contents and execution have not been verified. This registry does not authorize operations or certify runtime behavior.

## Customer installation

Customer installation materials and software distribution are intended for authenticated accounts with a verified product entitlement. JussPay is the designated billing authority. Customer download availability has not yet been verified. This public overview is not an installation or access grant. Existing security policies and evidence requirements remain in force.

The repository currently remains public. The intended customer entitlement boundary does not restrict access to public Git source or establish a live paid download. A server-side entitlement check, protected artifact delivery, and negative access tests are required before claiming paid distribution is enforced. No live checkout or fulfillment is asserted.

## Developer installation (public source; not customer fulfillment)

The scrutiny engine under `src/` is installable as a Node CLI. Requires
Node.js >= 20. Zero runtime dependencies. Installing or running it does
not authorize operations — its receipts are evidence, never approval.

```sh
git clone https://github.com/jussray/medusa.git
cd medusa
npm install
npm link            # puts the `medusa` CLI on your PATH
medusa --help
medusa --claims claims.json --matrix matrix.json \
  --commit <medusa head SHA> --out-scrutiny out.json --out-receipts receipts.json
npm run install:smoke    # clean-room proof: pack, install into a
                         # scratch consumer dir, run the installed CLI
npm test                 # scrutiny engine tests
```

## Archive integrity

The registry lists every tracked ZIP by its Git blob identity. CI checks exact byte identity and complete inventory coverage without opening or executing archive contents. This is preservation evidence only, not validation of any archived implementation.

## Athena (assurance twin)

[`skills/athena`](skills/athena/SKILL.md) is the constructive counterpart to Medusa. Medusa finds how a control can fail; Athena shows, with checkable evidence at an exact head, which controls hold and which are only declared. Athena never overrides a standing Medusa finding and, like Medusa, authorizes nothing. Its offline checkers are `skills/athena/scripts/assurance_check.py` (control ledger) and `skills/athena/scripts/resilience_check.py` (strengths and recovery ledger).
