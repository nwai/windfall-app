# Mains + Supps Prize Model Audit — 2026-11-26

Audit only. No code was changed. Every claim below is marked **[verified]** (proven by
running code) or **[read]** (established by reading the source).

## Summary

The app runs two incompatible models of what a candidate is, and the wrong one is wired
into the places that report results to the user.

A standard Weekday Windfall entry is **6 numbers**. The 2 supplementary numbers are drawn
by the operator and cannot be chosen. They decide Divisions 2, 5 and 6 by being compared
against the player's 6 chosen numbers.

`computeWeekdayWindfallPrizeHits` merges the player's mains and supps into one selection
set before counting hits, so where a candidate's own 2 supp numbers are passed in, the
entry is given **8 chances to match instead of 6**.

**[verified]** Measured over the real 394-draw bundled history with 2,000 uniform random
lines per draw (788,000 trials), this overstates the any-prize rate by **3.03x**, and
reports a better division than a real ticket would have won on **2.49%** of lines.

## The defect

`src/lib/prizeDivisions.ts:23-33`

```ts
const selectedNumbers = Array.from(new Set([...playerMain, ...playerSupp]));
const mainHits = selectedNumbers.filter((n) => drawnMain.has(n)).length;
const suppHits = selectedNumbers.filter((n) => drawnSupp.has(n)).length;
```

The division ladder itself is correct and matches the published rules. The fault is the
input model: the optional `playerSupp` parameter. With `playerSupp = []` the function is
right. With a candidate's 2 supps it inflates.

## Measured impact  [verified]

394 draws x 2,000 random lines = 788,000 trials, using the app's own prize function.

| Division | 8-number model (as the app scores candidates) | 6-number entry (real) | Official |
|---|---|---|---|
| Div 1 | 1 in 394,000 | none in 788,000 | 1 in 8,145,060 |
| Div 2 | 1 in 23,879 | 1 in 394,000 | 1 in 678,755 |
| Div 3 | 1 in 4,776 | 1 in 37,524 | 1 in 36,690 |
| Div 4 | 1 in 171 | 1 in 734 | 1 in 733 |
| Div 5 | 1 in 78 | 1 in 298 | 1 in 298 |
| Div 6 | 1 in 60 | 1 in 142 | 1 in 144 |
| any prize | 1 in 28 | 1 in 85 | — |

The right-hand column is the independent check: with `playerSupp = []` the app's own
function reproduces the official published odds to within sampling noise (Div 4 and Div 5
land exactly). The 8-number column matches nothing. This is the strongest single piece of
evidence that 6 numbers is the correct entry model and that the current behaviour is not a
defensible alternative reading of the rules.

## Inventory A — prize evaluation call sites

### A1. Inflating: a candidate's own supps are counted as entry numbers

| Site | What is scored | Consequence |
|---|---|---|
| `src/components/PredictionJournalPanel.tsx:1551,1554` | journal prediction, `predicted.slice(0,6)` + `slice(6,8)`, vs a real draw | **Highest stakes.** The permanent record of how predictions performed claims divisions a real ticket would not have won. |
| `src/App.tsx:4793` (`recomputeCompositeRanking`) | candidate mains + supps vs the manual simulated draw | Inflates the prize label **and distorts candidate ranking**, so the wrong candidates sort to the top. |
| `src/components/candidates/GeneratedCandidatesPanel.tsx:1749,1756` | candidate mains + supps vs manual draw | Division label and prize sort score shown in the table. The code comment documents the intent: "Div4 (4 main + 2 supp) = 462". |
| `src/lib/generatedCandidates.ts:87` | an 8-number manual selection vs every historical draw | The "how would my numbers have done" feature reports a better history than reality. |
| `src/lib/settingsSensitivityReplay.ts:291,292,293` | 8-number selection vs target draw | Settings comparisons are ranked on inflated prize outcomes. |
| `src/lib/predictionCapture.ts:517,526` | `forecast.main` + `forecast.supp` | Inflated. Note line 513 in the same file passes `[]` and is correct, so one file holds both models. |

11 call sites across 6 files.  **[read]**

### A2. Correct: entry treated as 6 numbers

`src/lib/supplementaryPolicyReplay.ts:105`, `src/lib/historicalPrizeCollision.ts:83`,
`src/lib/predictionCapture.ts:513`, `src/lib/windfallPredictor.ts:369`,
`src/lib/numberGroupGeneratorReplay.ts:96`, `src/lib/predictionGameHistory.ts:62`,
`src/lib/evidencePortfolio.ts:454` (3-arg, defaults to `[]`).  **[read]**

Worth noting: the modules built as honest evidence and replay audits already use the
correct model. The modules that display results to the user use the inflated one.

### A3. Ambiguous

`src/lib/evidencePortfolio.ts:455` computes a `uniqueHits` metric over
`[...row.main, ...row.supp]` alongside the correct division. It is a descriptive count
rather than a prize claim, but it is 8-number based and sits next to 6-number figures.
Decide whether to keep it and relabel, or drop it.

## Inventory B — candidate constraints applied over 8 numbers

These do not fabricate prize results; they shape what gets generated. If an entry is 6
numbers, each of these is constraining 2 numbers the player never buys, so the line that
is actually purchased does not have the property the rule claims to enforce.  **[read]**

| Site | Rule |
|---|---|
| `src/lib/oddEvenRatios.ts:73,154` | odd/even ratio of a candidate |
| `src/lib/terminalShapeQuotas.ts:166,194` | terminal repetition shape |
| `src/lib/terminalRunQuotas.ts:24,112,119` | terminal run rule |
| `src/lib/previousNeighbourShapeGuard.ts:218` | neighbour shape guard (already has a `scope` option; `"mains"` exists) |
| `src/lib/windowPatternMatching.ts:30` | window pattern |
| `src/lib/predictorComposition.ts:199` | composition rows |
| `src/App.tsx` `meetsMonthlyConstraints`, `meetsAcceptanceNeeds` | monthly bucket minimums |

Two visible symptoms of this, both already noticed in use:

1. **Odd/even means two different things.** The main generator computes the ratio over 8
   numbers; the Paste-Weighted generator computes it over 6 mains. Same label, different
   quantity. This is the cause of the "Odd/even mains" naming confusion.
2. **An 8-number bucket mix cannot be used as an entry constraint.** Acceptance Needs
   totals 8 after Apply, and the Paste-Weighted panel correctly refuses it because a
   six-main candidate can never satisfy 8 minimums. The Explorer's mixes model a *draw*
   shape (6+2), not an entry.

## Inventory C — draw-side 8-number use: correct, no action

Merging `draw.main` with `draw.supp` when analysing real history is right: a draw genuinely
has 8 numbers, and bucket counts, droughts, frequencies and shape statistics should use all
of them. Verified examples: `terminalShapeQuotas.ts:65`, `previousNeighbourShapeGuard.ts:99`,
`backtest.ts:61,141`, `predictorComposition.ts:45`, `monthlyBucketReach.ts:75-76`.  **[read]**

Around 60 files contain a main+supp merge. I classified the files listed in this document
individually; I did **not** line-by-line classify all of them. The discriminator is the
subject of the merge: `draw` / `history[t]` / `actual` is draw-side and fine, `candidate` /
`row` / `forecast` / `game` is entry-side and needs review.

## Tests

**[verified]** Of the 9 assertions in `src/lib/prizeDivisions.test.ts`, only 2 depend on the
inflated model, both inside the test named *"counts the player's supplementary slots as part
of the selected 8-number candidate"*:

| Case | Asserted | 6-number result |
|---|---|---|
| mains `[10,11,12,13,30,31]`, supps `[14,40]` | Div3 | **Div4** |
| mains `[10,11,12,30,31,32]`, supps `[20,21]` | Div5 | **no prize** |

The other 7 assertions hold under either model. The test name shows the 8-number model was
a deliberate decision, not an accident — which is why this is a decision to confirm rather
than a bug to silently reverse.

## Recommended fix, staged

Each stage is independently shippable and testable.

**Stage 1 — DONE 2026-11-26. Entry model made explicit.**
`prizeDivisions.ts` now takes the player's six numbers only; there is no parameter for player
supplementary numbers, and anything past the sixth distinct number is ignored rather than
counted, so the inflated model cannot be reintroduced by a careless caller. All 18 call sites
updated. Verified: over 788,000 trials on the real history the shipped model now reproduces the
official odds (Div4 1 in 734 vs 1 in 733; Div5 1 in 298 vs 1 in 298; Div6 1 in 142 vs 1 in 144),
and appending unplayed numbers to an entry never changes its division. Also corrected: the
generated-candidates table drew its main/supp hit dots from all eight numbers, which would have
shown five hit dots beside a Div4 label; they now come from the six played numbers.
Selection ceiling added: Acceptance Needs accepts at most 8 numbers across all buckets.

Original plan, for the record:
Remove the `playerSupp` parameter from `prizeDivisions.ts` so an entry is 6 numbers by
construction and the inflated model becomes unrepresentable. Update the 6 call sites in A1
to pass only the player's 6 numbers. Replace the 2 test assertions. Expect every prize
figure in the journal, the candidate table and the replay panels to fall, by roughly 3x on
any-prize rate. That drop is the correction, not a regression.

**Stage 2 — separate "entry" from "simulated draw" in the type system.**
`CandidateSet` is doing both jobs, which is the root cause. Introduce a distinct shape for a
hypothetical draw (6+2, used by `setSimulatedDraw`) and keep candidates as 6-number entries.
This is the larger change and prevents the two models from drifting back together.

**Stage 3 — scope candidate constraints to the 6 played numbers.**
Add an explicit mains-only scope to the Inventory B rules, following the pattern
`previousNeighbourShapeGuard` already uses. Rename "Odd/even mains" once the two panels
agree on the quantity.

**Stage 4 — reconcile the bucket mix with entries.**
Resolved: read bucket counts as caps on a 6-number entry. See Decisions taken, item 2.

## Decisions taken — 2026-11-26

**1. Standard games only.** Confirmed by Kono. An entry is 6 numbers; the 8-number scoring
model has no justification and Stage 1 proceeds.

**2. Bucket mixes: read the counts as caps, not floors.**

Kono's point: a user reading the Monthly Draws Summary sees buckets built from draws, every
draw has 8 numbers, so a user will naturally click 8 numbers in Acceptance Needs and expect
generation to honour those counts.

**[verified]** Supplementary numbers carry no distinct bucket signature. Over the 394-draw
history, comparing each drawn number's "times already seen this calendar month":

| bucket | mains | supps |
|---|---|---|
| undrawn | 41.5% | 40.2% |
| 1x | 29.4% | 31.2% |
| 2x | 17.7% | 17.3% |
| 3x | 7.7% | 8.8% |
| 4x | 2.9% | 1.8% |
| 5x and above | 0.7% | 0.7% |

chi-square = 4.80 on 5 df; the two distributions are indistinguishable (5% threshold 11.07).
Supps are the last 2 balls from the same barrel, so this is the expected result.

Consequences for the design:

- There is no "supplementary bucket". Nothing in the bucket data identifies which 2 of the
  8 drawn numbers will be supps, so the app must not designate two buckets as the
  supplementary side — that would be invention.
- An 8-count selection is therefore a hypothesis about the **whole draw**, not about an entry.
- The entry constraint that follows is a **cap**: each candidate's 6 numbers must satisfy
  `count[bucket] <= selected count[bucket]`, with a total of 6. Every generated line is then
  a valid subset of the hypothesised draw.
- Read as minimums, 8 counts over 6 numbers is arithmetically impossible. Read as caps, all
  8 clicks are honoured and the constraint is satisfiable. The user's workflow does not change.
- Optional minimums can coexist inside the caps: any floor that does not exceed the selected
  count for its bucket and sums to 6 or fewer.

This supersedes Stage 4 as previously written and replaces the "needs a decision" note there.
It also fixes the Paste-Weighted block: that panel refuses an 8-count requirement because it
reads the counts as floors. Under the cap reading it can accept them.

As with every weighting feature in this app, this shapes the character of the lines produced;
it does not improve the chance of winning. The Evidence Portfolio audit of 2026-10-08 found
no advantage over uniform controls, and independent draws admit none.

**3. Candidate supps.** Kept only for draw simulation (`setSimulatedDraw`), excluded from
every entry-side rule and every prize evaluation. Still to confirm whether the generator
should stop producing them for candidates altogether.

**5. Candidates stay 8 numbers.** Confirmed by Kono 2026-11-27: a candidate is stored and shown
as 8 numbers, first six the played line, last two the supplementary slots. This is compatible
with the corrected prize model, which uses the DRAWN supplementaries (that is what makes
Divisions 2, 5 and 6 reachable) and never the candidate's own supp slots.

**4. Caps only, with an 8-number click ceiling.** Confirmed by Kono. Clicked bucket counts are
ceilings on a six-number entry, floors are opt-in, and the panel prevents selecting a ninth
number because a draw supplies only eight.

## Follow-ups surfaced by Stage 1

- ~~Journal entries recorded as 8 numbers are now scored on the first 6, but the journal does
  not record which six were played.~~ **Resolved 2026-11-27.** Kono confirmed the convention:
  a row is always 8 numbers, the first six are the mains (the line played) and the last two are
  the supplementary slots. No new field is needed. The convention now has one definition,
  `splitWeekdayWindfallRow` in `prizeDivisions.ts`, used by the journal, settings-sensitivity
  replay, the historical prize backtest and the manual simulated draw, so it cannot drift.
- **8-number descriptive metrics remain**, clearly separate from prize claims:
  `settingsSensitivityReplay.totalHits` (8-vs-8 overlap) and `evidencePortfolio.uniqueHits`.
  Neither is a division; decide whether to keep and relabel.
- **Odd/even and terminal shape still use 8 numbers** in the generated-candidates row and in the
  generator's quotas (Inventory B). Until Stage 3 a row can show an 8-number odd/even split
  beside a 6-number prize label.
- **The journal still displays saved lines as "M ... · S ..."**, presenting two numbers that are
  not played. Legitimate as a record of what was written down; worth relabelling.

## Method and limits

- Prize measurements used the app's own `prizeDivisions.ts` against the real bundled history
  (`src/windfall_history_lottolyzer.csv`, 394 valid rows), with a seeded generator;
  rerunnable.
- Official odds came from the published Weekday Windfall prize ladder (ozlotteries.com).
- Call sites were found by searching for the three prize functions and for main+supp merges,
  then reading each site. Inventories A and the tests section are exhaustive for those
  searches; Inventory B lists the candidate-side sites I confirmed and is not guaranteed
  complete across all ~60 files containing a merge.
- No behaviour was measured for Inventory B: the claim there is about meaning, not output.

## Stage 3 scope finding — 2026-11-27

The odd/even unit cannot be changed on its own. Odd/even ratios, terminal repetition shapes,
terminal run rules and the generation feasibility pre-check are one coupled system, all keyed
to the eight-number row:

- `terminalShapeQuotas.compositionFeasibleCount` enumerates eight-number digit vectors
  (`visit(0, 8)`) and derives its ratio key as `` `${odd}:${8 - odd}` ``. It is the gate used by
  `generationPreflight` and by `generateCandidates` itself, so a six-based ratio quota against an
  eight-based feasibility network would find no feasible cells and block generation outright.
- `applyCompositionQuotas` pairs ratio against shape in one matrix, so the two axes have to move
  together or the pairing is half-migrated.
- The RwR45 mode (`rwr45OddEven.ts`, `rwr45SelectedTerminal.ts`, `generatedComposition.ts`) builds
  whole eight-number rows by allocating odd and even across them, and validates ratios with
  `parsed.total !== 8`. Its allocator needs its own rework; it does not simply inherit the change.
- Around 32 test files assert eight-number ratios or shapes.

Done in this stage so far, non-breaking:

- `computeOddEvenRatioOptions(history, scope)` in `oddEvenRatios.ts` measures a window at either
  scope, with `oddEvenNumbersForScope` as the single definition of which numbers each scope covers.
- Draw Composition Quotas now shows the active window measured over the six drawn mains beside the
  eight-number source the quotas use, and names both units instead of leaving them implied.
- Quota behaviour is unchanged: still the eight-number measure.

Measured on the 394-draw history, for reference:

| all 8 drawn | | 6 drawn mains | |
|---|---|---|---|
| 4:4 | 28.7% | 3:3 | 35.8% |
| 3:5 | 23.9% | 2:4 | 24.6% |
| 5:3 | 21.8% | 4:2 | 22.1% |
| 6:2 | 11.7% | 5:1 | 10.2% |
| 2:6 | 8.9% | 1:5 | 5.8% |
| 7:1 | 3.3% | 6:0 | 1.3% |

The two supplementaries split one odd and one even in only 206 of 394 draws (52.3%), so in the
other half they shift the balance: a 4:4 draw leaves mains of 3:3, 4:2 or 2:4.

Also belongs to Stage 3, found 2026-11-27 while investigating how candidate supplementaries are
formed: four quota mechanisms spill into the supplementary slots when their requirement will not
fit in six mains — monthly bucket fill, strict drought quota, empirical drought quota and
digit-width — using the pattern
`if (main.length < 6) main.push(n); else if (supp.length < 2) supp.push(n);` in
`generateCandidates.ts`. A quota satisfied by spilling into a supp slot is satisfied on paper
only: the six numbers actually played do not carry the property the quota claims to enforce. This
is also why an eight-count bucket mix appears to be met. Fix alongside the quota scope change.

For the record, the supplementary slots themselves need no work. Measured over the 394-draw
history (788,000 trials), a candidate's two supp slots match at least one drawn supplementary
8.82% of the time against an exact chance of 8.79%, and both 0.10% against 0.10%: the sampler is
already at the ceiling, and the supps carry no bucket signature (chi-square 4.80 on 5 df). By
contrast the six played numbers catch at least one drawn supplementary 25.2% of the time, which
is what actually unlocks Divisions 2, 5 and 6.

Remaining for Stage 3, as one coherent change rather than four:
switch the feasibility enumerator to six numbers with free supplementary slots, move the odd/even
and terminal shape and run quotas to the played six together, rework the RwR45 allocator or scope
it explicitly to eight, re-baseline the affected tests, and rename "Odd/even mains" to
"Odd/even ratios" once both panels agree on the unit.

## Stage 3 dependency map — 2026-11-27

Mapping the remaining work in detail before cutting. Dependency order, with the blockers named.

**1. Terminal shape alphabet (blocks the feasibility enumerator).**
`TERMINAL_REPETITION_SHAPES = partitions(8, 5)` and `terminalRepetitionShape` guards on
`numbers.length === 8`. Shapes are partitions of 8 ("2+2+2+1+1"); over six played numbers the
alphabet becomes partitions of 6 ("2+2+1+1"). Good news: the shape function itself
(`terminalRepetitionShapeForSelection`) is length-agnostic and the alphabet is generated, so this
is tractable. But it invalidates every stored shape selection and the observed-shape evidence the
user reads, and `buildSelectedTerminalRule` plus its status text ("Active across all 8 candidate
numbers") assume 8 selected numbers.

**2. Feasibility enumerator (blocks odd/even and shapes both).**
`compositionFeasibleCount` enumerates eight-number digit vectors (`visit(0, 8)`) and derives the
ratio key as `` `${odd}:${8 - odd}` ``. It cannot compute a mains-only ratio from an eight-number
digit vector, because it does not know which numbers are mains. So odd/even and shapes must move
together, or neither moves: a six-based ratio axis against an eight-based network finds no
feasible cells and blocks generation. With supplementaries free, shape feasibility also becomes
nearly unconstrained, which changes what the pre-flight can usefully tell the user.

**3. RwR45 (independent model, 1,108 lines across three files).**
`rwr45OddEven.ts` allocates odd and even across whole eight-number rows
(`totalSlots = 7 * mainSlots`) and rejects any ratio where `parsed.total !== 8`.
`generatedComposition.ts` reports its rows at eight. It shares `selectedRatios` and `ratioOptions`
with the main generator, so once those become six-based, RwR45 breaks unless it is migrated in the
same change or given its own eight-based sources.

**4. Monthly caps (blocks removing the supp-slot overflow).**
Removing the spill without caps makes an eight-count Acceptance Needs selection unsatisfiable by
six mains, so every candidate would be rejected. Caps must land first. One semantic question is
open, below.

**5. Tests.** Around 32 files assert eight-number ratios or shapes. Some change meaning rather
than value, so they need reading, not find-and-replace.

### Open question: unclicked buckets under caps

Caps are "mains per bucket <= clicked count". That leaves buckets the user did not click at all:

- Treat unclicked buckets as unconstrained, and a four-number selection stays usable, but a line
  could take mains from a bucket the user never clicked, which defeats the eight-click intent.
- Forbid unclicked buckets, and the eight-click case behaves exactly as intended, but any
  selection totalling under six becomes unsatisfiable.
- Hybrid: caps apply to clicked buckets, and once the clicked total reaches six or more, mains may
  only come from clicked buckets. Serves both, at the cost of a rule with two modes.

This is a semantics decision for Kono, not a detail to infer.

### Done in this stage, non-breaking

- Dual-scope odd/even measurement and the side-by-side display (2026-11-27, above).
- The generated-candidates table's odd/even column is now headed "Odd/Even (8)" with a tooltip
  stating that the quotas use all eight numbers while a standard entry plays only the six mains.
  This removes the silent ambiguity without moving any behaviour.

### Not done, and why

"Odd/even mains" in the Paste-Weighted panel is NOT renamed yet. That label is currently accurate:
that panel really does measure six mains. Renaming it to "Odd/even ratios" before the main
generator agrees would remove the one correct label in the app. The rename belongs at the end of
the migration, not the start.

## Caps and supp-slot overflow — DONE 2026-11-27

Acceptance Needs now reads as ceilings on the six played numbers, and the quota mechanisms no
longer spill into the supplementary slots. Decided rule: caps on clicked buckets, and once the
clicked total reaches six, mains come only from clicked buckets. Below six the unclicked buckets
stay open. `src/lib/monthlyEntryCaps.ts` holds the rule; nothing else re-implements it.

What changed:

- **Construction.** The monthly fill works on six slots instead of eight and never pushes into
  `supp`. Same for the strict and empirical drought quotas.
- **Cap-aware drawing.** The remaining mains are drawn one at a time, skipping numbers whose
  bucket is at its ceiling. This matters more than it looks: drawing the whole remainder from an
  unrestricted pool and rejecting afterwards wastes nearly every attempt once the caps bite, so a
  working constraint would have looked like a broken generator.
- **Varying which bucket loses numbers.** When the selection totals more than six, the bucket fill
  order is shuffled per attempt, so an 8-number selection yields a spread of valid 6-number shapes
  instead of always dropping the same buckets. The shuffle is skipped at six or below, where every
  clicked bucket can be satisfied in full and the coverage planner relies on determinism.
- **Post-filters.** `meetsMonthlyConstraints` and `meetsAcceptanceNeeds` apply the cap rule to
  `candidate.main`, replacing the eight-number minimum checks.
- **Paste-Weighted.** Counts are caps there too, the generation pool is restricted to the selected
  buckets under a strict selection (same rejection-sampling trap as above), and an eight-count
  selection no longer blocks the Generate button. Labels now read "ceilings" and `0x≤2` rather
  than "literal minimums" and `0x≥2`. This closes the dead end Kono hit on 2026-11-26.
- **Monthly Origin keeps draw scope.** It replays a whole historical eight-number mix, which is a
  draw-shaped question, so `monthlyBucketOptions.fillScope` is `"draw"` for it and `"entry"`
  everywhere else. Without that distinction the six-slot fill silently broke the feature.

Verified by execution, not just by types: `tests/generateCandidates.monthlyEntryCaps.test.ts`
drives the real generator and checks that an eight-number selection produces candidates, that
every played six sits inside the caps across several seeds, that the supplementary slots are never
used to satisfy the selection, that the dropped buckets vary, and that unclicked buckets close at
six and stay open below it. Full suite: 2,004 tests across 363 files, typecheck clean, no new lint.

Four tests encoded the old behaviour and were rewritten rather than deleted: two asserted the
bucket fill landing in `supp`, and two forced six mains so the fill had nothing to do once the
spill was gone. The rewrites assert the same intents against the mains.

### Still outstanding in Stage 3

Unchanged from the dependency map above: the odd/even, terminal shape and terminal run quotas are
still measured over eight numbers, the feasibility enumerator still enumerates eight-number digit
vectors, RwR45 still allocates across whole eight-number rows, and "Odd/even mains" in the
Paste-Weighted panel keeps its name until the main generator agrees on the unit.

## Stage 3 migration attempted and reverted — 2026-11-28

I carried the eight-to-six migration through the composition machinery — shape alphabet,
feasibility enumerator, odd/even, terminal runs, the selected-terminal template and the RwR45
allocator — reaching a state that typechecked clean. It left **74 failing tests**, and reading
them showed the migration as specified destroys things that are not merely numbered differently.

### Why finishing it as specified is the wrong move

**The shape vocabulary ceases to exist.** Shapes are partitions of the measured numbers.
`3+3+1+1`, `4+4`, `5+3`, `2+2+2+1+1` all sum to 8 and have no six-number counterpart. Every saved
shape selection, every stored preset and every observed-shape figure in the panel silently
becomes meaningless. Dropping stale selections with a trace, which was the plan, still means the
user's configured constraints quietly stop applying.

**Some features become inexpressible, not just renumbered.** One test covers the
"eight-distinct-ending structural request". Six numbers can carry at most six distinct endings, so
that request cannot be stated at all under an entry basis. That is a capability loss, not a
relabelling.

**Re-baselining 74 assertions means recomputing combinatorics by hand** — feasibility counts,
digit bounds, substitute shapes, pool sizes. That is precisely the situation where a test gets
made green by weakening it, which is the failure mode this project exists to avoid. I was not
willing to hand back 74 rewritten assertions I could not stand behind.

The attempt is kept at `work/stage3-attempt/` outside the repo. The working tree was returned to
the previous green state: typecheck clean, 2,004 tests across 363 files.

### The design that does not destroy anything

Make the composition basis an explicit, labelled **scope** rather than replacing one basis with
the other:

- Both alphabets exist: partitions of 6 for the played six, partitions of 8 for a whole draw.
- One setting chooses which basis the quotas use, defaulting to the played six, which is the
  honest unit for an entry.
- The historical source, the candidate measurement, the feasibility enumerator and the panel
  labels all follow the chosen scope, so the two can never drift apart. That drift was the
  original fault, and an explicit scope fixes it without deleting anything.
- Saved eight-based selections keep working under the draw scope. Nothing silently stops applying.
- The existing 74 tests stay meaningful as the draw-scope cases, and the entry scope gets its own
  tests rather than inheriting rewritten ones.

The enumerator already takes a size and the alphabets are generated, so this is threading a scope
parameter plus one control, not a rewrite. It is more code than the replacement, and it is the
version that can be shipped without a silent capability loss.

---

## Addendum 2026-11-28 — latest-draw ±1/±2 neighbour rules

Raised by the user as a feature idea: make a ±1/±2 neighbour requirement a default-on rule,
since draws with no ±1/±2 neighbour of the previous draw are rare. Measured first, then built
what the measurement actually supported.

### The rarity is arithmetic, not signal

The ±1/±2 cloud of the previous draw's eight numbers averages **24.4 of the 45 numbers**. Over
394 real transitions, on the played six:

| | observed | expected if draws were random |
|---|---|---|
| mean neighbour hits | 3.109 | 3.256 |
| zero-neighbour draws | 3 of 394 (0.76%) | 2.8 (0.71%) |

Zero-neighbour draws occur at the chance rate. A "must have ≥1 neighbour" rule would reject
**0.71%** of random six-number candidates. Defaulting it on would narrow nothing while
presenting itself as exploiting an observation, so it was not done.

### The one deviation does not survive its own definition choices

Observed hits sit below chance at z = −2.55, p = 0.011 (played six, cloud including the previous
draw's own numbers). Across four equally defensible definitions:

| counted basis | cloud | z | p |
|---|---|---|---|
| played six | includes previous numbers | −2.55 | 0.011 |
| played six | excludes them | −1.76 | 0.079 |
| all eight | includes them | −1.93 | 0.053 |
| all eight | excludes them | −1.30 | 0.195 |

Split-half: z = −2.23 older, −1.37 newer. Direct repeat rate is at chance (p = 0.52), so there is
no mechanism. Treated as noise. No rule was built on it, and note that it would argue for
*fewer* neighbours, not at least one.

### Defect: the rule counted all eight numbers (same class as the prize model)

`generateCandidates` evaluated the neighbour rule on `nums8`. On six-number entries that is the
wrong alphabet, and the gap is large: **the joint (±1, ±2) profile of all eight differs from the
profile of the played six in 314 of 394 draws (79.7%)**. Neighbours landing in the two unplayed
slots were doing the work. Rules a few lines away already carried an explicit scope
(`digitWidthTargets.scope`, `repeatedTerminalDigitFamilyRule.scope`, `sumCfg.includeSupp`), so
this was an omission rather than a decision.

Fixed: `LatestNeighbourSupportOptions.countScope` (`"mains" | "all8"`), defaulting to `"mains"`.
The exact-count mode keeps its deliberate eight-slot *construction* and is still checked on that
basis; the minimum-one mode and the new profile mode count at the chosen scope.

### Dead code found

`previousNeighbourShapeGuard.ts` already contained `buildPreviousNeighbourShapeDistribution`,
`allocatePreviousNeighbourShapeQuotas`, `buildPreviousNeighbourShapeQuotaPlan` and
`applyPreviousNeighbourShapeQuotas` — a full distribution-to-quota pipeline, tested, and never
called outside its own tests. It keys on *total* hits rather than the joint (±1, ±2) split, and
its single `scope` parameter conflates two different things: which of the previous draw's numbers
seed the cloud, and which of the candidate's numbers are counted. Those must not be one knob. The
cloud is always sourced from all eight previous numbers, because all eight were really drawn.

### Built: observed joint profile distribution as candidate quotas

`src/lib/latestNeighbourProfileQuotas.ts`, mirroring the odd/even ratio allocator so the two
behave alike. Measures the joint (±1, ±2) profile of each real transition at the chosen scope,
allocates the requested candidates across observed profiles by largest remainder, and constructs
to the allocated profile rather than sampling and hoping.

Honesty properties, each covered by a test:
- real counts only; an unobserved profile gets no share rather than a smoothed estimate
- a profile the current pool cannot build is dropped and **named**, not silently skipped
- shortfalls are reported, never back-filled from a profile the history did not produce
- draw pairs without a full set of valid numbers are skipped and counted; simulated draws excluded
- the panel and the generator build from the same history and the same available pool, so the
  table the user reads is the target the generator aims at
- exact counts take precedence over the distribution, with the skip traced. Before this, both
  modes active meant the eight-slot construction built rows the profile filter then rejected,
  yielding 1 of 4 requested candidates with nothing saying why.

Measured end to end on the real 394-draw history: 60 of 60 requested produced at both scopes,
allocation honoured exactly, zero rejections. Rejection sampling alone gave 39 of 60, which is
what motivated the constructive path.

The two scopes give materially different allocations (28 observed profiles on the played six
versus 40 on all eight), which is the practical confirmation of the 79.7% divergence.

### Still true after this work

An observed share is how often a profile has occurred, not the chance it occurs next. Matching
the distribution is a construction choice and improves no prize division's odds. The panel says
so, the trace says so, and a test asserts the wording is present.

### Verification

`tsc --noEmit` clean. 2033 tests across 366 files passing. eslint: 51 problems on the two large
touched files, identical to HEAD (39 errors, 12 warnings, all pre-existing classes).

### Follow-up same day — the observe-only neighbour columns

`annotateCandidateWithPreviousNeighbourShape` was called with `"mains-plus-supps"` at all three
App sites, so `Prev±2`, `Dup±2` and `Dir±2` were counted over eight numbers. Measured on the real
history, that overstated the played-six count in **314 of 394 draws (79.7%)**, by 1 to 4 hits
(mean 4.216 over eight versus 3.109 over the played six).

The parameter could not simply be flipped to `"mains"`: it fed `numbersForScope(previousDraw,
scope)` as well, so `"mains"` would also have built the neighbour cloud from only the previous
draw's six mains, discarding two numbers that really were drawn. One switch was doing two
unrelated jobs.

Fixed by separating them. The third parameter is now `countScope` and governs the candidate only;
the cloud is always sourced from all eight previous numbers. `"mains-plus-supps"` therefore
behaves exactly as before (verified by a test asserting the default is unchanged), while
`"mains"` now does the right thing. The three App sites pass `"mains"`.

Because the displayed number drops, the basis is now visible rather than implied: the column
reads **Prev±2 of 6**, the CSV header matches, and the header and cell tooltips for all three
columns state that the cloud comes from all eight drawn numbers while the count covers the six
played. `previousNeighbourTargetCount` (cloud size) is unaffected, as it never depended on the
candidate.

No filter or threshold reads these fields — they are sort, display and CSV only — so nothing that
previously passed a rule now fails one.

The history-analysis libraries (`previousNeighbourCountShapeAtlas`, `previousNeighbourDirectionalPatterns`,
`previousNeighbourAtlasEvidence`, `previousNeighbourBacktest`) keep their existing single scope.
There it means "which numbers of a draw are being studied", and mains-to-mains is a coherent
question, so they were deliberately left alone.

Verification: `tsc --noEmit` clean, 2035 tests across 366 files passing, eslint unchanged from
HEAD on every touched file.

---

## Addendum 2026-11-29 — the boost question, answered and closed

The user asked what effect a ±1/±2 neighbour boost would have had historically, and how much
boost is needed "to push candidates in the right direction". Measured rather than argued.

### Expected captured mains is a constant that no weighting can move

For any selection scheme whatsoever:

    E[drawn mains captured] = sum over n of P(n in my line) x P(n drawn)
                            = (6/45) x (number of slots held)

because the inclusion probabilities always sum to the slots held, and every number's draw
probability is identically 6/45. The weights cancel. Six slots gives 36/45 = 0.8 exactly; eight
slots gives 48/45 = 1.0667 exactly.

Backtest, 158,000 generated lines per boost level across all 395 transitions, sampled with the
app's own Efraimidis–Spirakis weighting:

| boost | mean mains / 6-line | se | any-prize | mains in an 8-shortlist | se |
|---|---|---|---|---|---|
| 1.0 | 0.8008 | 0.0020 | 0.0116 | 1.0692 | 0.0024 |
| 2.0 | 0.7881 | 0.0048 | 0.0118 | 1.0522 | 0.0062 |
| 3.0 | 0.7812 | 0.0069 | 0.0112 | 1.0438 | 0.0090 |
| 5.0 | 0.7734 | 0.0088 | 0.0113 | 1.0334 | 0.0116 |
| 10.0 | 0.7708 | 0.0109 | 0.0114 | 1.0261 | 0.0145 |

Both no-boost figures land on the predicted constants. The downward drift is the historical
sample's −0.15 deficit (drawn mains in cloud 3.1063 against a chance 3.2560) showing through; it
would be exactly flat if that deficit were zero, and that deficit is the same fragile one that
ranges p = 0.011 to p = 0.195 across definitions. Conclusion: no boost value helps, and the size
of the small cost is not reliably known.

### What the boost does move is variance

Standard error rises 0.0020 → 0.0109 as boost goes 1 → 10, five times the spread. Boosted lines
share more numbers, so a portfolio stops being independent bets. Expectation unchanged, spread
up. That is the only thing number selection controls.

### The 8 → 6 step is where the leverage actually is

Scoring all 28 buyable 6-number entries inside each 8-number shortlist:

| | mains captured | any-prize |
|---|---|---|
| unluckiest 6 of the 8 | 0.066 | — |
| a random 6 of the 8 | 0.802 | 1.17% |
| luckiest 6 of the 8 | 1.069 | 3.56% |

The 8→6 choice spans 1.00 mains and 3× the prize rate — far larger than any generation setting.
It is hindsight and unreachable in advance, but it can be bought: all 28 lines guarantees the
luckiest 6, at 3.03× the hit rate for 28× the spend, about 11 cents of coverage per dollar
against a single line. That is the exact exchange rate on the only lever that moves.

### Machine fairness tested, since every cancellation above assumes it

| basis | slots | per-number range | chi-square (44 df) | p |
|---|---|---|---|---|
| mains only | 2,376 | 38–72 | 45.6 | 0.405 |
| all eight | 3,168 | 54–89 | 42.7 | 0.527 |

No sign of a biased machine. Had this failed, the arithmetic above would not hold.

### Built: the field map

`src/components/NeighbourCloudMap.tsx`, at the top of the Previous ±1/±2 Neighbour Diagnostics
panel. All 45 numbers laid out with terminal digits as columns, so a column is a terminal family
and a sideways step is a step of one. Each number marked drawn-main, drawn-supp, ±1, ±2, both, or
none, with the user's own selection drawn on top and clickable.

Honesty properties, each covered by a test: the cloud is sourced from all eight drawn numbers;
a cloud cell names the drawn number it sits beside rather than showing a bare "±1 of the latest
draw"; a drawn number leads with its own status and reports any cloud membership after it; the
field is covered exactly once, 1 to 45; and the panel states that markers carry no predictive
weight, with the measured reason given.

Verification: tsc clean, 2053 tests across 367 files passing, eslint unchanged from HEAD on every
touched file, production build clean with the map present in the bundle.

---

## Addendum 2026-11-29 (later) — terminal digit monthly cooling, tested and not found

The user reported observing that terminal digits drawn consecutively early in a month tend to cool
off as the month progresses, and asked for that to be visible on the field map.

### The observation is accurate; the cause is not a trend

Across 30 months and 390 draws, taking the three hottest terminal digits of each month's first half:

| | rate vs fair share |
|---|---|
| hot three, first half | 1.43x |
| same three, second half | 0.98x |
| every digit, second half | 1.00x |

A clear and visible 0.45x cooling. The user is reading the data correctly.

The same measurement on **shuffled draw order**, which destroys any time pattern while preserving
every other feature of the data:

| | real order | shuffled | |
|---|---|---|---|
| cooling of the hot three | +0.45x | +0.44x (sd 0.04) | z = +0.03 |
| early/late rank correlation | -0.120 | +0.013 (sd 0.056) | z = -2.35 |

The cooling is **entirely regression to the mean**: selecting on a noisy first-half measurement
guarantees the selected group looks ordinary afterwards. Nothing cools.

Streak follow-up: after a terminal digit appears in two consecutive draws it appears in the next
one 60.9% of the time against a 60.3% base rate, across 1,458 opportunities. Nothing.

The -2.35 on the correlation is the one figure not explained by chance. Recorded and acted on as
noise: several measurements were run in one script, 30 months is a thin sample, and a -2.35 cannot
be treated as a finding here when a -2.55 was treated as noise earlier in the same audit.

### Built: a record, not an indicator

A `tfoot` on the field map's own table, so it aligns under the terminal-digit columns:
`src/lib/terminalDigitMonthlyFacts.ts` and the footer in `NeighbourCloudMap`.

Per terminal family, for the month of the latest real draw: appearances so far, that family's own
fair share, and one mark per draw oldest-first, filled where the family appeared.

No hot/cold colouring was built. A colour scale would have taught the regression illusion on every
open, which the measurement above shows to be false.

Two correctness points the display exists to prevent:
- Families are unequal — terminals 1-5 hold five numbers, 6-9 and 0 hold four — so raw counts are
  not comparable between columns. Each count carries its own fair share, `d x 8 x f / 45`.
  On the live November data, terminals 3 and 6 both show 13 appearances against fair shares of
  10.7 and 8.5, which are different stories behind an identical number.
- Appearance counts and fair shares each sum to `drawCount x 8` by construction, verified on the
  real history (96 and 96.0 over 12 draws) and asserted in a test.

Moved beside the map on request, which transposed it: one row per terminal family and one column
per draw, labelled by day of the month, instead of ten cramped column footers. Each cell holds the
appearance count and is blank where the family did not appear, with Seen and Fair as the last two
columns and the family size shown as /5 or /4 beside each row label. The two blocks share a
flex-wrap row, so the table drops below the map on a narrow window rather than overflowing. At a
12-draw month the pair occupies roughly 1,015px.

Verification: tsc clean, 2067 tests across 368 files passing, eslint clean on every touched file,
production build clean. Five tests that pinned the old footer markup were re-pointed at the new
structure with every content assertion kept, and one was added for the layout itself.

### Follow-up — visualising the movement, with the fair-wander range drawn in

The user asked for an elegant way to see which terminal families are strengthening and which are
weakening across a month. Built as two more columns on the monthly table.

**Against fair** is a sparkline of the running gap between appearances and fair share after each
draw, drawn over a shaded funnel of +/- two standard deviations of a fair process. **SD** is where
that gap closed, in those units, flagged red beyond +/-2.

The funnel is the point of the design. The line alone would read as a trend; the funnel shows that
the line stayed inside the range chance itself wanders over, which is the usual case. Variance per
draw for a family of size f is hypergeometric, `8 (f/45)(1 - f/45)(45-8)/(45-1)`, and independent
draws add variances. Checked against 200,000 simulated months: formula and simulation agree to
three decimals at n = 1, 3, 6, 9 and 12 draws (family of five, 12 draws: 2.824 both ways).

On the live November month no family closed outside +/-2 SD. The widest was terminal 6 at +1.75.
Terminal 4 is the instructive one: it reached +2.6 by the fifth draw and closed at -2.7. Read as
"strengthening" at its peak it would have been maximally wrong, which is the regression effect from
the previous addendum showing up in a single row.

Tested invariants: the closing gap equals Seen minus Fair exactly; the ten families' closing gaps
sum to zero, since every slot dealt is some family's appearance; the band widens with draws; a
family of four wanders less than a family of five; and the sparkline is `aria-hidden` with the
words carried on the row header instead.

Widened on request to 184x46 and given one tick and one dot per draw, oldest on the left, so the
month reads as the run of separate draws it is rather than a continuous curve. At a 12-draw month
the dots sit 16.5px apart and the map plus table occupies roughly 1,237px, wrapping below the map
on a narrower window. Each dot carries an SVG title naming its draw date, the running gap at that
point and what the family did in that draw; the sparkline stays aria-hidden with the words on the
row header, so the hover detail is a visual convenience rather than the accessible path.

Squared the month slots on request. The cause of the tall rectangles was the drift sparkline: at
46px it is the tallest cell in its row, so every other cell in that row stretched to match while
the slots kept their declared 26px width. The slots now take width, min-width and height from a
single `--neighbour-month-cell` custom property set to the same 46px, with the monthly block
scrolling horizontally rather than compressing, since a squeezed table was the other half of the
problem. A test asserts the CSS property and the component's DRIFT_HEIGHT stay equal and that no
rule reintroduces a fixed pixel size for a slot; it was confirmed to fail on both forms of
divergence before being accepted. Squaring them widens the pair to roughly 1,477px at a 12-draw
month, growing about 48px per further draw.

Kept side by side on request. The table had moved below the map because the layout allowed
`flex-wrap: wrap` and squaring the slots pushed the pair past the window, so wrapping won. The
layout is now `flex-wrap: nowrap` with the map at `flex: none` and the monthly block at
`flex: 1 1 0` with `overflow-x: auto`, so the table takes the remaining width and scrolls inside
its own area rather than relocating. The terminal column and its corner header are `position:
sticky; left: 0`, so a row keeps its family while the rest scrolls. Tests assert the no-wrap
layout, the flex roles, the internal scroll, the sticky column, and that no media query
reintroduces wrapping; the no-wrap assertion was confirmed to fail when wrapping was restored.

Verification: tsc clean, 2073 tests across 368 files passing, eslint clean on every touched file,
production build clean.

### Follow-up — heading row, and the map's independence from the panel's selectors

The one long summary line sat above both blocks while the monthly table carried its own title, so
the two tables started at different heights. Fixed by replacing the flex row with a two column, two
row grid: the summary heads column one, the monthly heading heads column two, and both tables share
grid row two, so they align however long either heading runs. Flex had aligned their tops only
while the headings happened to be the same height, which is why squaring the slots and then adding
a heading each broke it twice in different ways. Tests assert the grid template, both columns and
the four-child heading-then-table order, and were confirmed to fail when the second grid row was
removed.

Confirmed for the user: neither the Scope selector nor the ±1/±2 lookback has any bearing on the
field map or the terminal families table. `NeighbourCloudMap` and `terminalDigitMonthlyFacts`
reference neither prop; the map takes the latest real draw and the table takes the current month's
draws, both from `draws` alone. They do follow the history window, since that decides which draw is
latest and therefore which month is current. The pair now sits in its own `cardStyle` container
like every other item in the panel.

### Follow-up — summary width, and the mains/supps colour pair

**Width.** The monthly table was being squeezed by the summary line, not by the map. The layout's
first column is `max-content`, and the one-line summary was longer than the 553px field map, so the
summary itself set the column width. Fixed two ways: the summary is now two short lines, and it
carries `width: 0; min-width: 100%` so it contributes nothing to the column's intrinsic sizing and
wraps inside whatever width the map establishes. A test asserts both declarations, since removing
either silently returns the squeeze.

**Colour.** Red mains and green supplementaries already existed in the app — `#c62828` and
`#2e7d32` in the candidate prize dots, `#c62828` and `#237a43` in the official draw check — so this
was convergence rather than a new convention. Added `--wf-main-number: #c62828` and
`--wf-supp-number: #2e7d32` to `:root` in `index.css` and used them for the summary's drawn and
supplementary numbers and for the map's drawn cells, replacing the blue those cells previously had.
The four stale blue rules were deleted rather than left shadowed.

Red and green is the common colour-blind confusion pair, so colour is reinforcement only: the
summary labels the two groups "Drawn" and "supps" in words, and every drawn cell on the map carries
the word "drawn" or "supp". A test asserts those words are present alongside the colours.

Blue remains in use for things that are not about mains or supplementaries — a 2+ appearance month
slot, and the ahead end of a drift path — and the test is scoped to the drawn-cell rules so it does
not forbid those.

Not done, and offered as separate work: a universal rollout. 65 hand-written instances of the pair
and its near-duplicate shades remain across 15 files, including `App.tsx`,
`GeneratedCandidatesPanel`, `OfficialDrawCheckCard`, `PickSixPanel` and `PredictionJournalPanel`.
Converting those to the tokens is mechanical but touches a lot of surface, and some of those reds
and greens mean other things (pass/fail, warm/cool) and must not be swept up with the number
colours.

Softened on request: the drawn-main cell was a solid `--wf-main-number` fill with white text,
which read as a block of colour rather than as a number. Both drawn kinds are now a soft tint with
dark ink, matching how every other cell on the map is read, with the border carrying the group
colour. Added `--wf-main-number-soft: #fae7e6` and `--wf-supp-number-soft: #e3f0e6` as tokens
beside the pair. Contrast improved as a side effect: 13.78:1 for drawn mains and 7.64:1 for
supplementaries, against 5.62:1 for the old white-on-solid-red. Tests assert a drawn cell is tinted
rather than flooded and that neither reverts to white text.

Verification: tsc clean, 2075 tests across 368 files passing, eslint clean on every touched file,
production build clean.

---

## Addendum 2026-11-30 — supplementary-only exclusions, and the monthly supp-count claim

The user observed four numbers at two supplementary appearances each in November and asked how
often a number exceeds two in a month, proposing that numbers above the threshold be treated as
automatic forced exclusions for supplementary slots.

### The rarity claim is correct; the inference from it is not

Across 31 months and 1,395 number-month pairs:

| supp appearances in a month | observed | expected if fair |
|---|---|---|
| 0 | 766 (54.9%) | 782 (56.1%) |
| 1 | 483 (34.6%) | 461 (33.1%) |
| 2 | 131 (9.4%) | 127 (9.1%) |
| 3 | 13 (0.93%) | 21.7 (1.55%) |
| 4 | 2 (0.14%) | 2.5 (0.18%) |

Three or more has happened **15 times in 31 months**, about once every two months, against 24.4
expected — rare, and slightly rarer than chance. The user's November reading of four numbers at
exactly two matches the 4.2 per month the distribution predicts.

The direct test of the proposed rule looked supportive: numbers already at 2+ supps in a month
appeared as supps at 2.77% per draw against 4.50% for everyone else, chance being 4.44%. The
shuffle check cleared the measurement of bias (shuffled difference -0.09 points, sd 0.83) and left
a real-order difference of -1.73 points, **z = -1.99**, with 1.8% of 2,000 shuffles at least that
negative.

Rejected as noise, on three grounds: it is weaker than the ±1/±2 deficit (z = -2.55) and the
terminal cooling correlation (z = -2.35), both of which this audit already treated as noise; the
whole effect is 17 events against 27 expected; and draws are independent with the machine tested
fair (chi-square p = 0.405 and 0.527), so a number is a supplementary with chance 2/45 in every
draw whatever it did earlier. No automatic rule was built.

### Built instead: a manual bar, on request

The user then asked for a manual click-to-bar control rather than an automatic rule, for voluntary
testing and to save checking generated rows against the panel by hand. That is a user-controlled
constraint carrying no claim, so it was built.

A "Bar as supp" checkbox column on the **Selected Month** ranking table only; the other scopes stay
read-only. State lives in `App` as `suppExcludedNumbers`, persists through presets, and reaches the
generator as a new trailing parameter (index 60).

Implementation note worth keeping: `suppBasePool` could NOT be filtered, despite the name. It
doubles as the general availability pool for `terminalRunAvailabilityError`,
`compositionFeasibleCount` and `buildLatestNeighbourExactCountPlan`, where a barred number is still
perfectly eligible. A separate `suppDrawPool` is applied at the three places supps are actually
drawn, plus a final guard for the exact-count neighbour branch, which fills all eight slots together
and splits them afterwards so the restricted pool cannot catch it there.

### Two honest limits, stated in the panel and the trace

Barring applies to the two slots a standard entry does not buy, so it does not directly change the
six played numbers. It is not a pure no-op either: the odd/even ratio quotas, terminal shape and
terminal run rules still measure all eight numbers, so changing which number fills a supp slot can
change whether a row passes those filters and therefore which mains survive. That coupling is
incidental rather than purposeful, and is a consequence of those filters remaining on the 8-number
basis.

Combining the bar with the exact-count neighbour mode costs rows: a probe with eight barred numbers
produced 4 of 6 requested with 2 rejections, reported in the trace rather than left to be inferred
from a short result.

### A false pass caught

The first run of the generator test passed four of six assertions while the new argument was being
ignored entirely: the positional index was written as 61 when the parameter sits at 60. The two
failures that did appear were what exposed it. The exact-count guard assertion was also conditional
at first and so could have passed vacuously; it is now asserted unconditionally against a seed where
the guard verifiably fires.

Verification: tsc clean, 2085 tests across 369 files passing, eslint on `generateCandidates.ts`
identical to HEAD (2 pre-existing errors), production build clean.

---

## Addendum 2026-11-30 (later) — generation blocked by the over-generation pool, not by the request

The user pressed Apply Simple Setup, pressed Generate, and got zero candidates with "Joint odd/even
and terminal run/shape quotas are structurally incompatible for 8000 candidates (7959/8000
feasible)". Asked what he was doing wrong. Nothing: it was a pre-existing bug.

### Cause

`generateCandidates` ran its joint composition feasibility guard over
`new Set([num, finalRequested])` and blocked whenever `feasible < requested` for either value.
`num` is not the user's request; it is the request multiplied by the over-generation factor. A
request of 4 at 2000x asks for a pool of 8000, the joint odd/even x terminal-run composition space
holds 7959 slots, and the run aborted entirely.

Reproduced exactly, same 7959/8000, and the dependence is purely on pool size:

| pool | outcome, final request fixed at 4 |
|---|---|
| 4 | ok |
| 40 | ok |
| 400 | blocked, 398/400 feasible |
| 4000 | blocked, 3980/4000 feasible |
| 8000 | blocked, 7959/8000 feasible |

### Not caused by this session's work, but surfaced by it

The feasibility path is untouched: `terminalRunQuotas.ts` and `terminalShapeQuotas.ts` show no diff
against 41b603e, `buildOddEvenRatioQuotas` is unchanged, and the guard block itself is unchanged.

It was however made reachable by this session. The Apply Simple Setup button was disabled from
startup until the 2026-11-28 fix; clicking it is what puts the planner into allocation mode on an
equal basis with several selected runs, which is the configuration that trips the guard. The bug
was always there and nobody could get to it.

### Fix

Only the count the user actually asked for is treated as a hard requirement. A pool larger than the
composition space is capped, traced, and sampled:

    Over-generation pool capped by the composition space: ... (7959/8000 feasible). The requested
    4 candidates are unaffected; only the internal pool is smaller than the 8000 requested by the
    over-generation factor.

Same treatment for the run-allocation check beside it. A genuinely infeasible request still blocks:
a real request of 8000 returns no candidates, sets the quota warning and records zero attempts, and
a test asserts that so the guard cannot be hollowed out.

On the user's configuration the run now yields 1906 pool rows for a request of 4, where it produced
0 before.

Verification: tsc clean, 2089 tests across 370 files passing, eslint on `generateCandidates.ts`
identical to HEAD (2 pre-existing errors), production build clean. The new test was confirmed to
fail on a revert of the fix.

---

## Addendum 2026-12-01 — Generate disabled by a forced number, and a stale warning that misdirected it

The user reported that selecting any user number disabled Generate, and quoted a red message about
odd/even quotas and attempt multipliers. Deselecting the user numbers restored generation.

### The quoted message was not the cause

It was a leftover `quotaWarning` from an earlier successful run (pool 398/400, 8:0 short by 2).
Once the pre-flight blocks, Generate is disabled, so `handleGenerate` can never run to replace or
clear that text; the stale red error then sits beside a live `GenerationConflictSummary` describing
a completely different cause, and the red one reads as the authoritative explanation.

Fixed: an effect clears `quotaWarning` whenever pre-flight blockers exist, leaving the conflict
summary as the single explanation. The block itself is unchanged and still disables the button.

### The real cause: exact terminal runs versus forced endings

Apply Simple Setup had left six runs selected: 4-5-6, 0-1-2, 1-2-3, 5-6-7, 9-0-1, 2-3-4. "Exact
maximal run" means the digits must form exactly that sequence, so a forced number whose ending sits
adjacent to a selected run lengthens it and the exact run is destroyed. Measured by forcing each
number in turn:

| forced ending | outcome |
|---|---|
| 1, 2, 3, 4, 5, 7, 8, 9, 0 | blocked — the ending extends at least one selected run |
| 6 | allowed |

**41 of the 45 numbers block; only 6, 16, 26 and 36 are forceable.** Confirmed as a run-rule
effect alone: removing the 8:0 ratio changes nothing, and turning the run rules off clears the
block for all 45.

The run logic is correct — an adjacent ending really does destroy an exact maximal run — so nothing
was changed there. The usability problem is that six selected runs span nine of the ten endings, and
Apply Simple Setup is what selected them, so the app put the user into a state where almost no
forced number is compatible without saying so.

Verification: tsc clean, 2094 tests across 371 files passing, eslint on `App.tsx` identical to HEAD
(49 problems), production build clean. Tests pin the cause (a forced ending extending a run), the
ratio-independence, the exact allowed set [6, 16, 26, 36], and the stale-warning clear.

## Addendum — the Drought Evidence Governor's Auto gate accepted chance as evidence (2026-12-01)

### What was reported

A live trace read:

```
strict gate passed [13D month D4; 20 trials; 1-3 hits 75.0% vs 79.7% random; lift -4.7pp;
average 1.75 vs 1.42; 8/8 weighted]
```

"Passed" beside a lift of **minus** 4.7pp, boosting eight numbers.

### The mechanism

`shouldActivate` in `src/lib/droughtEvidenceGovernor.ts` required positive replay
advice, `trials > 0`, and **either** a 1-3 hit-rate lift of 2pp **or** an average-hit
lift of 0.1. The strict family failed the first arm (−4.7pp) and cleared the second
(1.75 − 1.42 = +0.33). The logic was internally consistent: it passed on the average
arm. The empirical family, with +0.3pp and 0.00, failed both. Nothing was
miscomputed.

### The defect

Both thresholds are floors on **effect size**. Neither says anything about whether an
effect that size is distinguishable from chance on the slice it was measured on, and
the only sample-size requirement was `trials > 0`. `MIN_EXACT_STAGE_TRIALS` is 6, so a
family could activate on six trials.

Under chance, an eight-number shortlist against an eight-number draw from 45 has
per-trial sd 0.9916 on the hit count and 0.4020 on the 1-3 band indicator. So the
0.1 average-hit floor sits:

| trials | 0.02 floor at | 0.1 floor at |
|---|---|---|
| 6 | 0.12 sd | 0.25 sd |
| 20 | 0.22 sd | 0.45 sd |
| 366 | 0.95 sd | 1.93 sd |
| 1000 | 1.57 sd | 3.19 sd |

Simulating 40,000 chance-only replay slices per row (`shortlist carries no
information`) gives the gate's false-pass rate:

| trials | old gate | with the sd requirement |
|---|---|---|
| 6 | **71.1%** | 2.5% |
| 12 | 63.5% | 3.5% |
| 20 | **52.0%** | 3.4% |
| 100 | 39.6% | 4.2% |
| 366 | 17.0% | 3.9% |
| 1000 | 5.7% | 2.3% |

The thresholds were defensible for a long replay and were being applied to a slice
twenty draws wide. On the reported slice the +0.33 average-hit lift is 1.48 sd,
two-sided p = 0.139 — not distinguishable from chance.

### The fix

`src/lib/strictDroughtQuotaAdvice.ts` now reports, on both advice types, the standard
error of each measure under chance for the exact slice the trials came from. The
per-trial variances are summed rather than scaled from one shortlist size, because the
shortlist size can differ per trial and the per-trial expectations already allow for
that. Verified against the closed form on the real 396-draw history: engine 0.2217,
closed form 0.2217 for a 20-trial slice.

`evaluateDroughtGate` (exported, replacing the private `shouldActivate`) keeps both
effect-size floors and additionally requires the arm that carries the gate to clear
`MIN_LIFT_SIGMA = 2` standard errors of its own lift. It returns which arm carried it.
The false-pass rate is then flat at roughly 3% across every trial count the replay
produces, instead of varying from 71% to 6% with slice width.

### The display

The trace could print "passed" next to a negative lift with no indication of which
criterion carried it. It now reads:

```
strict gate not passed [13D month D4; 20 trials; 1-3 hits 85.0% vs 79.7% random,
lift 5.3pp (+0.6sd); average 1.30 vs 1.42, lift -0.12 (-0.5sd); needs one arm over
its floor (2.0pp / +0.10) and past 2.0sd; 0/8 weighted]
```

and on a pass, `gate passed on average hits` / `gate passed on the 1-3 hit rate`. The
panel gained a **Distance from chance** row with the same figures, and its InfoHelp no
longer states the superseded rule.

### Effect on the live app

On the current 396-draw history **no family passes the Auto gate at any draw
ordinal**:

| family | slice | 1-3 lift | average lift | verdict |
|---|---|---|---|---|
| strict D1 | 20 trials | +10.3pp (1.14 sd) | +0.18 (0.80 sd) | not passed |
| strict D4 | 20 trials | +5.3pp (0.59 sd) | −0.12 (−0.55 sd) | not passed |
| strict D7 | 20 trials | +5.3pp (0.59 sd) | +0.13 (0.58 sd) | not passed |
| empirical | 372 trials | +0.1pp (0.05 sd) | +0.03 (0.62 sd) | not passed (advice already negative) |

Strict D1's +10.3pp is the clearest illustration: a lift five times the 2pp floor,
still 1.14 sd from chance because twenty trials cannot resolve it. Auto mode therefore
applies no boost until a slice is wide enough, or a lift large enough, to show one.
Manual mode is unchanged and still labels itself as not claiming evidence support.

Consistent with every other measurement in this audit: the ±1/±2 deficit (z = −2.55),
terminal-digit monthly cooling (z = +0.03) and the monthly supplementary repeat
deficit (z = −1.99) were all called noise. A 1.48 sd average-hit lift cannot be
treated as a finding when stronger ones were not.

### Guards

- `src/lib/droughtEvidenceGovernor.test.ts` — refuses a thin-slice lift (the reported
  slice exactly), reports the carrying arm and every lift's distance from chance,
  treats a zero standard error as no evidence. All three verified to fail with
  `MIN_LIFT_SIGMA` set to 0.
- `tests/droughtEvidenceGovernorControls.test.ts` — the panel names the carrying arm
  and shows the distances, scoped to the strict fieldset. Verified to fail with
  `MIN_LIFT_SIGMA` set to 0.
- The governor's own fixtures previously described 24-trial slices carrying 0.08
  lifts (0.97 sd). They now state the standard errors that go with their trial counts,
  and the strict fixture's slice was widened to 120 trials so that the scenario its
  name claims — "both replays beat the baseline gate" — is one that actually does.

Verification: tsc clean, 2103 tests across 372 files passing, eslint clean on every
touched file, production build clean.

## Addendum — a feasibility-aware way out of a run selection that blocks forcing (2026-12-01)

### The problem

Selecting a user number disabled Generate. An exact maximal run is destroyed by a number
whose ending sits immediately before its first digit or immediately after its last, so each
selected run closes two endings, and `terminalRunAvailabilityError` refuses generation when a
forced number's ending would lengthen **any** selected run. Selections overlap, so the cost
stacks faster than it looks.

Reproduced from the real 396-draw run options: six observed consecutive pairs

```
0-1, 1-2, 2-3, 3-4, 4-5, 5-6
```

close nine of the ten endings (0,1,2,3,4,5,6,7,9) and leave **4 of 45** numbers forceable —
8, 18, 28, 38. That is the reported 41-of-45-blocked state exactly.

`Apply simple setup` cannot help: it normalises mode, allocation basis and linking, and
deliberately keeps the run choices (`apply(selectedTerminalRuns)`).

### What was built

`terminalRunForceabilityPlan(options, available)` in `src/lib/terminalDigitRuns.ts` returns the
trade-off between runs kept and numbers left forceable. The search is **exact, not greedy**: the
forceable count depends only on which of the ten endings end up closed, so for each of the 1024
possible closed sets every selected run whose own pair falls inside that set can be kept at no
extra cost, which yields the largest valid subset for that set directly. Candidate subsets are
validated with the app's own `terminalRunSelectionError`, so Require-all merges are never
proposed, and runs the eligible pool cannot satisfy at all are reported separately rather than
planned around.

The result is a Pareto frontier: each entry keeps strictly fewer runs and leaves strictly more
numbers forceable than the one above, so no entry asks for a run in exchange for nothing. For
the selection above:

| keep | runs | forceable | gives up |
|---|---|---|---|
| 6 of 6 | 0-1, 1-2, 2-3, 3-4, 4-5, 5-6 | 4 | nothing |
| 5 of 6 | 0-1, 1-2, 2-3, 4-5, 5-6 | 9 | 3-4 |
| 4 of 6 | 1-2, 2-3, 4-5, 5-6 | 18 | 0-1, 3-4 |
| 3 of 6 | 1-2, 4-5, 5-6 | 23 | 0-1, 2-3, 3-4 |
| 2 of 6 | 1-2, 4-5 | 32 | 0-1, 2-3, 3-4, 5-6 |
| 1 of 6 | 1-2 | 36 | 0-1, 2-3, 3-4, 4-5, 5-6 |

`TerminalRunQuotaControls` renders this under the existing forceability notice, one row per
entry with the current selection marked and an apply button on the rest. The apply button is
disabled while All observed runs is on, because that selection is derived from WFMQYH and the
panel's own change handler ignores manual run edits in that mode.

### Deliberately not built

No combination of the diagnostics for predictive gain. The frontier ranks subsets by **how many
of the user's own runs survive**, never by occurrence counts, drought evidence or consensus
score. Dropping a run loosens the constraint on candidates; it is not a better prediction, and
the panel says so. `Apply simple setup` was left alone rather than taught to discard run
selections silently.

### Verification

- Optimality checked against brute force over all 2^k subsets for a six-run selection: for every
  frontier entry, no subset keeps more runs at that forceable count, and the best reachable
  forceable count is on offer.
- Every frontier entry re-checked against the engine's own functions on the real run options:
  selection valid, claimed count equal to `terminalRunForceability`, every offered number
  forceable on its own, and a full eight-number line forceable at once — the 8/45 workflow.
- The number the full selection refuses (1) becomes forceable on the row that reopens its ending.
- Panel render tests cover the row contents, the current-row marking, and that applying a row
  selects exactly the selection minus the runs that row named.

tsc clean, 2113 tests across 372 files passing, eslint clean on every touched file, production
build clean.

### Still open

The odd/even ratio shortfall seen alongside this (`Odd/even ratio quotas short by 8:0:2`) is a
separate constraint and is not addressed here: those quotas are computed on the all-eight basis
while a forced number applies to the played six. That remains on the list with the other
all-eight-basis scoping items.

## Addendum — joining the two halves of the pick workflow (2026-12-01)

### What was asked for, and what already existed

The request was for per-panel "add" buttons feeding one candidate set, plus a way to clear
everything for the next one. Most of it was already built:

- `generationForcedNumbers` is assembled from **six** panel sources — Number Trends, the latest
  draw ±1/±2 builder, Hot vs Cold, Drought-break shortlist, Paste-Weighted and Signal Confluence
  — each already registered as a `NumberConstraintSource` with its own label, clear and
  per-number remove.
- `DGASimulateStrip` is already an eight-number working line with a supplementary suggestion, and
  already displays the panel picks as forced numbers.
- `NumberConstraintSourcesSummary` already confirms and clears per source and per kind, each with
  a stated `clearImpact`.

Three things were genuinely missing.

### 1. The two lists did not meet

`selectedNumbers={dgaStripSelectedNumbers}` comes from `userSelectedNumbers`; `forcedNumbers=
{generationForcedNumbers}` comes from the panels. A panel pick was therefore *shown* on the strip
as forced but was not part of its selection, so simulating those numbers meant clicking each one
again on the strip. The component's own note said as much: "Separate from user-selected numbers;
no selected-number boost or simulation selection is added."

`planDgaStripPull` in `src/lib/dgaStripPull.ts` works out what adding the panel picks to the
strip selection would do, and `ForcedInclusionSummary` renders it as an **Add N to strip** button
on both strips. It is an explicit action, not a sync, for two reasons: an automatic union would
make every panel click force generation as well, re-creating the conflation behind the blocked
Generate button; and the strip simulates eight, so a union would silently discard the rest.

The plan reports rather than trims:

- `overflowNumbers` — pulled and held but past the eight the grid simulates. The strip's own badge
  already reads "9 selected · first 8 simulate" in orange, so neither side hides anything.
- `blockedByExclusion` — the strip's exclusion list is `allExclusions`, wider than the
  `effectiveExcludedNumbers` the forced list is filtered against, so a pick can be forced and
  still unselectable here. Pulling it would be stripped straight back out and look like a failure.

### 2. No single clear

`NumberConstraintLineReset` adds a **Start next line** action to the same summary, clearing the
strip selection plus every forced-inclusion source in one confirmation that lists each owner and
its effect. DGA strip mirroring is among those sources, so a cleared ±1/±2 builder cannot refill
a moment later.

Exclusions are **kept** by default and offered as an explicit tick. An exclusion is usually a
standing decision rather than part of one line, and dropping it silently would change what the
next line can contain. Ticking it states that clearing an exclusion does not restore selections
an earlier exclusion already removed. A cancelled tick is forgotten rather than carried forward.

Untouched either way: quota shares, run and shape selections, weighting, saved candidates,
history, presets, and anything already in the journal. The trace records which way the tick went.

### 3. Provenance stopped at the live state

The journal records one `PredictionJournalSelectionReason` per line; `inputSources` on a played
game is only how it arrived ("captured" / "pasted" / "manual"). Which panel each *number* came
from was nowhere.

`src/lib/predictionNumberSources.ts` records it per number on each saved line, and the journal
scorecard shows it under the line's reasons. Three limits are stated in the module and in the
rendered line itself:

- It records **where** a number was held at save time, not **why** it was picked.
- A number held by two panels lists both; there is no way to tell which prompted the pick, so
  neither is favoured.
- A source cleared before saving leaves its numbers unattributed, as does a number picked
  straight onto the strip. The record cannot distinguish those two and does not pretend to.

The strip is deliberately **not** counted as a source: counting it would attribute every number
to it and leave nothing unattributed, destroying the one distinction worth recording.

Stored records are re-derived on load — `clonePredictionCaptureBatch` recomputes `labelCounts` and
`unattributedNumbers` from the record's own numbers, so an edited backup cannot overstate how much
of a line a source held. And re-opening a journal entry keeps the **original** record rather than
restamping it with whatever the panels hold today; a line saved before the record existed does not
acquire one retrospectively.

### Deliberately not built

No measurement of which source does better. The record makes that measurable for the first time,
but the standard set earlier in this audit applies: on a journal of twenty-odd played lines it
would be indistinguishable from chance, exactly as the drought governor's twenty trials were. The
record is worth having because it is the user's own process and the record is honest, not because
a source is expected to win. Nothing in the module ranks a source.

### Verification

- `planDgaStripPull`: overflow held and named, excluded picks refused and named, excluded numbers
  already in the selection dropped, off-field values and duplicates ignored, limit fallback.
- Wiring guards verified to fail when broken: removing the prop from one strip, removing the
  reopened-line carry-over, and counting the strip as a provenance source each fail a test.
- `Start next line`: clears selection plus inclusions and keeps exclusions; clears exclusions only
  on the tick; forgets a cancelled tick; disabled while generating; disabled when the line holds
  nothing; hidden entirely when nothing at all is held. Verified to fail if exclusions are swept
  in by default.
- One pre-existing assertion sliced App source from `inclusionResetSources` to the next function
  and asserted it does not clear user selections. The line reset now lives in that span and clears
  the strip selection on purpose, so the slice was narrowed to the two per-kind arrays where that
  claim belongs, and a separate assertion covers the line reset.
- The reopened-line guard is a source-level assertion, not a render-level one, because the logic
  is inline in the draft component.
- User manual updated: `Start next line` documented in the forced-number section.

tsc clean, 2144 tests across 376 files passing, eslint clean on every new file and unchanged on
App.tsx (49 pre-existing) and `predictionCapture.ts` (1 pre-existing `no-useless-escape`),
production build clean.

## Addendum — the month-end pocket hypothesis, pre-registered (2026-12-02)

### The claim

Kono's, stated from reading the grid: a blank pocket still alive at the last draw of a month is
likely to be terminated at the first draw of the next month.

### What the history says

Of 112 cutoff draws carrying a complete one-draw check, 52.7% had every live pocket terminated by
the next draw. Of the **9** that sit at a month-end, **8** did. Shuffling — drawing 9 cutoffs at
random from the 112, 200,000 times — produces 8-or-better **2.6%** of the time.

That is the only measurement in this audit that has not landed at chance. It is still not a
finding, for four reasons:

1. **It fails the gate installed this morning.** 2.6% one-sided is ≈1.94 standard errors; the
   Drought Evidence Governor now requires 2.0. A 20-trial claim was rejected earlier the same
   day; 9 trials at 1.94 cannot be accepted on the same day.
2. **One draw carries it.** Had one more month-end survived (7 of 9), the shuffle figure goes
   from 2.6% to **12%**. The 2026-10-30 outcome is the whole result.
3. **Post-hoc, among many looks.** The shuffle answers whether this arrangement is unusual, not
   how many hypotheses preceded it. Counting this session alone — ±1/±2, terminal cooling, supp
   repeats, the governor, diamonds, gap-width shape, blank-space horizons, bucket structure —
   one result near 2.6% is close to what the number of looks predicts.
4. **No mechanism.** The first draw of a month is not physically distinct. Terminal cooling had
   no mechanism either and measured z = +0.03.

Also worth recording: if real, the effect is an **inclusion** signal, not the exclusion use the
blank spaces were being considered for. "Terminated" means numbers inside the pocket were drawn.
And the base rate is already high — pockets are hit ~59% of the time by chance on a ~5-number
window — so the claim is 59% → 90%, not a needle from 45.

### What was built

`src/lib/monthEndPocketTrials.ts` counts the hypothesis as it accumulates, and the Blank-Space
lab shows it as a standing section. The design point is the split:

- **Before 2026-12-02** — the 9 month-ends that produced the idea. Displayed, labelled "produced
  the idea, so not evidence for it", and never pooled into the test.
- **Since 2026-12-02** — the only trials that can test it. Currently 0.
- **Baseline** — cutoffs away from a month end, 49.5% on the current history.

One month-end is one trial however many pockets were alive there, because a single draw decides
them all; counting per pocket would inflate the sample, which is how the 10-check figure in the
first pass overstated a 9-trial result. A month-end with no live pocket is not a trial. The
post-registration tail is an exact binomial against the baseline, and nothing is called settled
above 2.28% — the one-sided two-standard-error mark this app uses elsewhere.

A guard verifies that pooling the pre-registration run in as evidence fails three tests.

Also: `DgaBlankSpacePanel.tsx` was the only component in the codebase not importing React, which
is why it alone carried 141 `react/react-in-jsx-scope` errors. Adding the import brings it in
line with its siblings and clears all of them.

### Related, from the same conversation

- **The pink diamond.** The DGA diamond detector finds **zero** diamonds in all 397 real draws;
  shuffled grids with the same 8 cells per column average 2.31. A highlighted diamond therefore
  cannot come from history alone. The one observed had four of its five cells supplied by
  11/30/26 (which drew 25, 26 and 27) and 11/27/26 (which drew 26); picking **26** on the
  simulate strip supplied the fifth. Of all 45 numbers, only 26 completes a diamond against the
  current grid. `getPredictedNumbers` then reports 25, 26, 27 as "predicted": 26 only because the
  user picked it, and 25 and 27 are historical cells in the previous column, not the prediction
  column — the function computes the column position and never uses it. Display-only; it does not
  reach generation. Not yet fixed.
- **The shape of the empty spaces is arithmetic, not the lottery.** Real gap widths against
  random 8-from-45: mean 4.91 vs 5.01, and the width histogram matches within about a point at
  every width from 1 to 9+. The consistency is a property of placing 8 marks among 45 slots.
- **D6/D7 is real.** Across 30 complete months, the spread of numbers across appearance groups
  (0x/1x/2x/3x+) climbs steeply to D6 and flattens after: the gain from D5→D6 is twice that of
  D7→D8, and it peaks at D9 before collapsing as everything piles into 3x+. D6/D7 is both the
  first point where all four groups are populated enough to read and the first point where the
  layout is stable enough to persist to the next draw. The same conditions maximise the
  readability of coincidental structure.

tsc clean, 2170 tests across 377 files passing, eslint clean on every touched file, production
build clean.

## Addendum — one switch for the ±1/±2 rules, and what the counts actually show (2026-12-05)

### Measurements requested before building

**Are there ±1/±2 neighbours in most draws, and what is the average count?** Yes, and the counts
are high — but they match chance, because the clouds from eight numbers already cover about 24 of
the 45.

| counting the six played mains, 397 transitions | observed | chance |
|---|---|---|
| mean ±1 per draw | 1.53 | 1.61 |
| mean ±2 per draw | 1.55 | 1.57 |
| combined | 3.08 | 3.19 |
| draws holding at least one | 98.2% | — |

Counting all eight: ±1 2.12 vs 2.15, ±2 2.04 vs 2.10, 99.2% holding at least one.

**Does the count vary with draw position in the month?** No usable variation.

- Correlation with ordinal: −0.0967, reached by **5.1%** of shuffles; ordinal explains under 1%
  of variance, about a tenth of a neighbour across a whole month.
- Spread across D1–D13: 0.67 neighbours, reached by **50.5%** of shuffles.

Two tests of one question, the weaker-looking one the only one near significance, neither clearing
the 2.28% mark this app uses.

**So forced inclusion by neighbour count was not built.** The count matches chance and the
position effect is absent, so forcing a count would not improve any division's odds while eating
feasibility headroom. The honest form of the same idea already exists: observed-profile matching
constructs candidates to the observed joint counts and shows the allocation.

### What was built

- **One switch**, in Previous ±1/±2 Neighbour Diagnostics between the field map and the Scope
  selector, default **on**. `handleNeighbourRulesEnabled` sets the eligibility screen, the 3x
  sampling boost and observed-profile matching together, and writes a trace line.
- **The three are no longer separately settable.** Each is disabled and points back at the one
  switch, so there is a single place to turn the behaviour on or off.
- **The cloud is the immediately preceding draw only.** The one-or-two-draw selector is gone, in
  the panel and in App. A two-draw cloud covers most of the field and answers a different question
  from the one the rules act on, so the audit and the rules can no longer disagree.
- **`src/lib/neighbourUsageFacts.ts`** measures the counts from the full real history and reports
  the chance figure beside every observed one. `describeNeighbourUsageFacts` states both halves in
  one sentence, which is rendered at the switch: a count shown alone would read as an affinity the
  comparison does not support.

### Guards

Verified to fail when broken: dropping one of the three from the cascade; the panel ordering
(map → switch → scope); the lookback selector reappearing. Plus unit tests that the facts count
only the preceding draw, never count a repeat as its own neighbour, honour the six/eight scope,
and derive chance from the same clouds.

One existing test asserted the two-draw lookback rendering. Its intent — that the panel reflects
the cloud width it is using — was kept by asserting the one-draw line and that no two-draw option
remains.

tsc clean, 2186 tests across 380 files passing, eslint clean on every touched file and unchanged
on App.tsx, production build clean.
