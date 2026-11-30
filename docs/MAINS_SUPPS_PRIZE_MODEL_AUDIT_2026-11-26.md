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
