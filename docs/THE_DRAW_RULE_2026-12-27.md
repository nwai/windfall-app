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
| `describePlayedEntryFailure(main, supp?)` | The six-number entry shape |
| `followsPlayedEntryRule(main, supp?)` | The boolean form |
| `describeEightNumbersFailure(numbers)` | The flat eight-number shape |
| `isWindfallEight(numbers)` | The boolean form |

`strictValidateDraws` in `src/lib/strictDrawValidation.ts` already applied conditions
1 to 4 to **recorded history**, with date validation on top, and still does. The new
module is the same rule for **generated candidates**, where there is no date to check.

## The three shapes

Not everything the app builds is a 6 + 2 draw, and the rule module states all three
shapes rather than forcing one onto work it does not fit.

| Shape | What it is | Checked with |
|---|---|---|
| **A draw or candidate** | 6 mains + 2 supplementaries, 8 distinct | `describeDrawRuleFailure`, `followsWindfallDrawRule` |
| **A played entry** | 6 numbers, no supplementaries claimed | `describePlayedEntryFailure`, `followsPlayedEntryRule` |
| **A draw's eight, flat** | 8 numbers, roles already set aside | `describeEightNumbersFailure`, `isWindfallEight` |

The played entry exists because Paste Weighted returns `supp: []` **on purpose**: a
player chooses six numbers, and the supplementaries are the lottery's to draw, not a
ticket's to nominate. Applying the draw rule to those rows would reject every one of
them. The flat eight exists because much of the app — audits, replays, bucket counts,
drought calibration — works with the eight numbers as one list.

## What the audit found

**A correction to this document's first version.** It listed five producers as having
no shape check, taken from a count of grep matches rather than from reading them. On
inspection only **two** of the five originate candidates at all:

| Module | What it actually is |
|---|---|
| `rwr45Candidates.ts` | a real producer — now checks every row it returns |
| `pasteWeightedCandidates.ts` | a real producer of **played entries** — now checks that shape |
| `predictorComposition.ts` | validates rows passed to it; originates nothing |
| `numberGroupGeneratorReplay.ts` | copies rows through for a replay audit |
| `nextDrawEvidenceEnsemble.ts` | its `supp: []` is the no-data fallback object |

**No breach was found in the per-row shape of anything.** The main engine, the Bates
builder, RwR45 and Paste Weighted were all exercised across seeds, counts, forced
numbers and exclusions, and every row obeys the shape it is meant to.

## The one declared exception: RwR45

RwR45 deviates from the rule across its seven rows, deliberately, and says so.

Seven rows need 7 × 6 = **42 main placements**, filled without replacement, which uses
42 of the 45 numbers. That leaves exactly **3** for all 14 supplementary placements. So
in RwR45 output, measured across four seeds and identical every time:

- 42 distinct numbers appear as mains, and **can never be a supplementary**;
- 3 distinct numbers fill all 14 supplementary slots, and **can never be a main**;
- **no number appears in both roles**;
- between them they cover all 45, which is the entire point of the mode.

Each row's supplementary pool is therefore **3, not 39**. Within a row the draw rule
holds — six mains, two supplementaries, eight distinct — and the tests confirm it. Across
the seven rows it does not, and that is the price of covering the whole field in seven
games.

**This is disclosed to the user, not hidden.** Every row carries the trace line *"six
mains were assigned from the 42-number global no-replacement partition; supplementaries
came from the leftover 3-number pool."* The compliance test pins the structure **and**
the disclosure, so neither can drift unnoticed.

Whether that trade is worth making is a product decision, not a code one. The
alternative — drawing each row's supplementaries from the 39 its own mains leave —
would obey the rule everywhere and give up full coverage of the 45 across seven games.
Nothing here changes it; it is recorded so the choice is visible.

## How it is now enforced

- **The main engine has a final guard.** `generateCandidates` checks every candidate
  against the rule immediately before returning. The check sits at the one point every
  path into the candidate list passes through — the direct push *and* the composition
  collector — and runs before the slice, so a discard costs a surplus candidate rather
  than one the user asked for. A breach is discarded, counted in `stats.drawRule`, and
  announced in the trace as a construction fault rather than a user setting.
- **RwR45 checks every row it returns**, and **Paste Weighted checks every entry**,
  each against its own shape, reporting a breach in the trace.
- **`strictValidateDraws` now reads the rule** instead of restating it. That is the
  keystone: recorded history and generated candidates are judged by one definition,
  with the date check remaining the validator's own because a candidate has no date.
- **`tests/windfallDrawRuleCompliance.test.ts`** — 24 tests covering the arithmetic
  chain, each named failure mode of all three shapes, the four producers across seeds
  and settings, the RwR45 exception and its disclosure, and a source guard that no path
  in the generator builds a supplementary pool of its own.

## The migration, and what was left

Fifteen of the twenty-seven hand-rolled copies now read the shared rule:
`strictDrawValidation`, `evidencePortfolio`, `windfallPredictor` (two sites),
`rwr45OddEven`, `rwr45SelectedTerminal`, `rwr45Candidates`, `terminalFamilyLeadership`,
`predictionJournal`, `batesCandidate`, `pasteWeightedCandidates`,
`supplementaryPolicyReplay`, `monthlyBucketOriginProfile`, `numberGroupFrequencyAudit`
and `historyPersistence`.

Twelve were left, in two groups, each for a reason rather than for want of effort.

**Count-only early returns (6):** `drawHistory`, `computeHistoricalTrendRatios`,
`generatedComposition`, `generatedCandidates`, `terminalShapeQuotas`, and one site in
`evidencePortfolio`. These do not ask "is this valid?" but "do I have six and two to
work with?", and return a neutral value when they do not. The full rule is stricter, so
migrating them would silently change which rows get a null result. The data they see has
already passed `strictValidateDraws` on every main path.

**Set-size guards where the Set is reused (6):** `droughtShortlistSourceReplay`,
`droughtHazardCalibration`, `droughtBucketMaturity`, `droughtLearningAudit`,
`latestNeighbourLearningAudit`, and one site in `evidencePortfolio`. Each builds a Set
first, checks its size, then goes on using the Set. Migrating means restructuring the
surrounding code for no change in behaviour.

One error message changed shape and one did not. `supplementaryPolicyReplay` now names
the specific failure, and keeps the words an existing test asserts, so the test stands
unaltered and the message says strictly more than before.

## Known follow-up

The twelve remaining copies above, if the two reasons for leaving them stop holding.

`predictionJournal.ts` carries one pre-existing eslint error, an empty interface
extending a `Partial` record, unrelated to any of this and present before these changes.
