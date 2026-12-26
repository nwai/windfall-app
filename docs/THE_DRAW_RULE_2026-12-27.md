# The draw rule

A standing development rule, set 27 December 2026 at Kono's request. It governs every
code path in Windfall that produces or validates a 6 + 2 draw.

## The rule

**All eight numbers come out of one pool of 45. There is no second pool and there
never was.** The supplementaries are ordinary numbers from the same 45 that simply
came out last.

```
    45   numbers in the pool
  -  6   mains, once they are chosen
  = 39   the FIRST supplementary is chosen from these
  -  1   the first supplementary, once it is chosen
  = 38   the SECOND supplementary is chosen from these
  -  1   the second supplementary, once it is chosen
  = 37   numbers left undrawn AFTER the whole draw
```

Set out step by step, because the balls come out one at a time and **the second
supplementary really is chosen from 38** — the first has gone by then. A shorter form
that takes 2 off 39 in a single step arrives at the same 37, but hides that.

**Supplementary selection begins at 39, and never at 37.** This is worth stating twice
because it is easy to land one step wrong, and the request that prompted this file had
it as 37. Thirty-seven is the remainder *after* both supplementaries have been taken. A
rule that waited for the pool to reach 37 before choosing them would be choosing from a
pool that had already had them removed, and would bar two numbers that were legitimately
available. **39 governs selection; 37 is only ever a result.**

There is deliberately no constant for the 38. The draw is without replacement, so the
second pick comes from whatever the first left as a matter of course; a 38 that exists
only midway through a single draw would be a value to keep in step rather than a fact to
rely on.

## What every candidate and every recorded draw must satisfy

1. Exactly 6 mains and exactly 2 supplementaries.
2. Every number a whole number from 1 to 45.
3. No number repeated within the mains, or within the supplementaries.
4. No supplementary equal to a main — which is what makes the eight distinct, and is
   the one condition a separate supplementary pool could silently break.

## What the rule forbids in code

- Building the supplementary pool by any route other than *the pool the mains were
  drawn from, minus the mains*.
- Choosing supplementaries before the mains are settled.
- Applying a restriction to the supplementary pool that was not applied to the mains.

A user's supplementary-only exclusion is the one deliberate narrowing Windfall offers.
It is applied by **rejecting a finished candidate**, never by withholding numbers from
a differently built pool — see the removal of `suppDrawPool` in `ff60ef2`.

Constraints over the eight as a whole — odd/even ratios, terminal shapes, bucket
minimums — are **not** narrowings of the supplementary pool and this rule does not
touch them. They describe the candidate, not the field it was drawn from.

## Where the rule lives

`src/lib/windfallDrawRule.ts` is the single statement of it:

| Export | What it is for |
|---|---|
| `WINDFALL_POOL`, `WINDFALL_MAINS`, `WINDFALL_SUPPLEMENTARIES`, `WINDFALL_DRAWN` | 45, 6, 2, 8 |
| `SUPPLEMENTARY_POOL_FROM_FULL_FIELD` | 39 — the pool to choose from |
| `UNDRAWN_AFTER_A_DRAW` | 37 — the remainder, never a pool |
| `supplementaryPoolFrom(pool, mains)` | The only sanctioned derivation |
| `describeDrawRuleFailure(main, supp)` | Why a candidate breaks the rule, or null |
| `followsWindfallDrawRule(main, supp)` | The boolean form |
| `assertWindfallDrawRule(main, supp, where)` | Throws, naming the producer |

`strictValidateDraws` in `src/lib/strictDrawValidation.ts` already applied conditions
1 to 4 to **recorded history**, with date validation on top, and still does. The new
module is the same rule for **generated candidates**, where there is no date to check.

## What the audit found

Ten candidate-producing modules were checked for whether they verify the shape of
what they hand back.

| Module | Self-checked the shape? |
|---|---|
| `generateCandidates.ts` | **no** |
| `rwr45Candidates.ts` | **no** |
| `pasteWeightedCandidates.ts` | **no** |
| `predictorComposition.ts` | **no** |
| `numberGroupGeneratorReplay.ts` | **no** |
| `nextDrawEvidenceEnsemble.ts` | **no** |
| `batesCandidate.ts` | yes, hand-rolled |
| `rwr45SelectedTerminal.ts` | yes, hand-rolled |
| `rwr45OddEven.ts` | yes, hand-rolled |
| `windfallPredictor.ts` | yes, hand-rolled |

**No actual breach was found.** The main engine and the Bates builder were exercised
across seeds, candidate counts, outright exclusions and supplementary-only exclusions,
and every candidate they produced obeys the rule. The finding is not that the app was
building draws wrongly; it is that **nothing was checking**, and the invariant had been
re-written by hand in 27 separate places across the codebase, each slightly differently
— some checking uniqueness, most not checking the 1–45 range, some throwing, some
returning null, some returning false.

## How it is now enforced

- **The main engine has a final guard.** `generateCandidates` checks every candidate
  against the rule immediately before returning. The check sits at the one point every
  path into the candidate list passes through — the direct push *and* the composition
  collector — and runs before the slice, so a discard costs a surplus candidate rather
  than one the user asked for. A breach is discarded, counted in `stats.drawRule`, and
  announced in the trace as a construction fault rather than a user setting, because
  that is what it would be.
- **`batesCandidate` and `rwr45SelectedTerminal` now read the shared rule** instead of
  their own copies.
- **`tests/windfallDrawRuleCompliance.test.ts`** exercises the generators against the
  rule, pins the 39 and the 37, pins each named failure mode, and guards that no code
  path in the generator builds a supplementary pool of its own.

## Known follow-up

The remaining hand-rolled copies of the invariant — chiefly in history and portfolio
validation rather than in generation — have not been migrated. They read recorded
draws, which `strictValidateDraws` already covers, so none of them is a live risk; but
one definition is better than twenty-seven and they should be brought across
deliberately rather than in a single sweep.

`rwr45Candidates`, `pasteWeightedCandidates`, `predictorComposition`,
`numberGroupGeneratorReplay` and `nextDrawEvidenceEnsemble` still have no shape check
of their own. They were not reached by the compliance test because each needs a
non-trivial options object to call; adding them is the next step, and until then the
rule is enforced for them only by the invariant their callers happen to apply.
