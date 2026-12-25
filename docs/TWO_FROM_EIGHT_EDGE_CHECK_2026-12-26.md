# Is there an edge in picking two numbers? A check before building

Run 26 December 2026 against 407 recorded draws (20 May 2024 – 23 December 2026).
Reproduce with `python3 scripts/two_from_eight_edge_check.py` — standard library
only, about twenty seconds, same answer every time from the same seed.

Every figure below came from one run, pinned here so it can be checked:
seed **42**, 10,000 fair-machine repetitions, 100-draw burn-in, 200 random pairs
per prediction, against `src/windfall_history_lottolyzer.csv` with SHA-256
`cadac230e4bd7248b21a85857d8b4554c1057020e7c41774b3e0d05ea93d8ebf`. Change the
data or the seed and the simulated percentages move a little; the counted figures
and the conclusions do not.

Companion to `SUPP_PAIR_PREREGISTRATION_2026-12-26.md`, which answers a **different
question**: given the eight numbers a draw produced, can you say which two of them
were the supplementaries. This file answers the question the Adaptive Eight-Number
Discovery specification asks: **can history help you choose two numbers out of 45 in
the first place.** Keeping the two apart matters, because the first has an exact
answer from the draw mechanism and the second is an empirical question about the
machine.

---

## The four questions, answered

The specification's section 19 sets out what the whole platform is meant to decide.
All four can be answered from the history that already exists, and were, before
writing any of it:

1. **Can historical evidence improve the selection of eight candidates from 45?**
   No improvement that this much history could detect.
2. **Can statistical analysis improve the selection of two from those eight?**
   No. Picking the two at random from the same eight scored the same.
3. **Can the combined two-stage approach outperform random selection?** No.
4. **Is any observed improvement statistically credible, repeatable and robust?**
   Nothing observed reaches significance, before any correction for multiple looks.

Permitted conclusion, in the specification's own words, for both objectives:
**no statistically significant improvement.**

---

## Part 1 — is the machine fair?

Both objectives rest on one assumption: that some numbers are more likely to be
drawn than others. That is directly testable.

The null here is **simulated, not taken from a chi-square table**. Each draw takes
exactly six or exactly eight of the 45 numbers, so the 45 counts are not independent
of one another and the textbook distribution does not apply. 10,000 fair machines
were simulated instead.

| | chi-square | a fair machine does this or worse | p |
|---|---|---|---|
| Objective A, the six mains | 49.92 | 10.16% of 10,000 runs | **0.1016** |
| Objective B, all eight | 47.93 | 9.50% of 10,000 runs | **0.0950** |

In plain words: the spread of appearances across the 45 numbers is about what a fair
machine produces. It is on the busy side of ordinary, but roughly one fair machine in
ten looks at least this uneven.

**The hot numbers, and why they are not hot.** This is the part worth dwelling on,
because it is where a frequency table misleads.

| | busiest number | appearances | expected | how far above fair | a fair machine's own busiest reaches this |
|---|---|---|---|---|---|
| Objective A | **36** | 74 | 54.27 | +2.88 sd | **15.2%** of runs |
| Objective B | **11** | 91 | 72.36 | +2.42 sd | **40.7%** of runs |

Number 36 sitting 2.88 standard deviations above fair looks like a finding. It is
not, and the reason is the last column. You did not pick number 36 in advance and
then test it — you looked at all 45 and took the biggest. A fair machine, asked the
same way, hands you a leader at least that extreme 15 times in 100. For Objective B
it is 41 times in 100, which is to say number 11 is not even unusual.

Quietest numbers, for completeness: 21 as a main, 40 appearances, 2.08 sd below
fair; 18 across all eight, 56 appearances, 2.12 sd below.

---

## Part 2 — playing it forward

The simplest honest version of the proposed algorithm, walked through history. At
each prediction the counts are rebuilt from **draws that precede it only**, so there
is no future-data leakage. Ties break on the lower number, so a run is reproducible.
307 predictions, the first 100 draws kept back as history.

### Objective A — two numbers among the six mains

| method | hits | fair | | p |
|---|---|---|---|---|
| top 2 by frequency so far | 92.0 | 81.9 | +1.20 sd | 0.114 |
| **top 8, then the 2 at random** | **88.6** | 81.9 | +0.80 sd | 0.211 |
| bottom 2, the overdue hypothesis | 74.0 | 81.9 | −0.93 sd | 0.825 |

### Objective B — two numbers among all eight

| method | hits | fair | | p |
|---|---|---|---|---|
| top 2 by frequency so far | 113.0 | 109.2 | +0.41 sd | 0.342 |
| **top 8, then the 2 at random** | **112.8** | 109.2 | +0.39 sd | 0.349 |
| bottom 2, the overdue hypothesis | 106.0 | 109.2 | −0.33 sd | 0.630 |

**The middle row of each table is the specification's own Benchmark B, and it is the
most informative line in this document.** It keeps the algorithm's eight candidates
and throws the ranking away, picking the two at random. If ranking the pairs is worth
anything, beating that is the least it must do.

It does not. For Objective B, ranking scored 113.0 and chance scored 112.8 — the same
number. For Objective A the gap is 3.4 hits across 307 predictions, which against a
spread of 8.4 hits is four tenths of one standard deviation. **Stage two contributes
nothing measurable to either objective.**

The overdue rows are the useful negative result. Tests N5 and N11 in the
specification assume absence predicts appearance; picking the two longest-absent
numbers scored **below** fair in both objectives.

---

## Part 3 — what this much history could have detected

Needed so that "no significant improvement" can be read correctly. A null result at
this sample size does not mean there is no bias; it means there is none *this large*.

| | fair rate | detectable at | after correcting for all 45 numbers |
|---|---|---|---|
| as a main | 13.33% | 17.52% — **1.31× fair** | 19.64% — **1.47× fair** |
| anywhere in the eight | 17.78% | 22.49% — **1.27× fair** | 24.87% — **1.40× fair** |

So a machine genuinely biased by, say, 10% toward some number would be **invisible**
in 407 draws, however carefully the platform were built. What the figures above rule
out is a bias of roughly a third again above fair, and nothing smaller.

---

## Five of the sixteen pair tests cannot work, whatever the data says

Independent of everything above, and worth knowing before anyone writes them.

Objectives A and B score **whether each of two numbers appears**. But T6 odd/even,
T7 low/high, T8 sum characteristics, T9 consecutive relationships and T12 digit
analysis all describe the **shape of the pair**. A pair's shape cannot change whether
its members come out of the machine: 7 and 8 being consecutive does not alter either
number's chance of being drawn. Those five have no path to the endpoint being scored.

They would have one under a different objective. A six-number ticket's numbers do not
change its chance of winning, but they do change **how many people it shares a
division with** — birthdays crowd 1 to 31, and coupon patterns are picked by
thousands. That is a real effect on what a winning ticket is paid, it is what these
structural tests are circling, and it needs dividend and winner-count data, which
`windfall_history_lottolyzer.csv` does not hold.

---

## Two practical notes on the specification

**It would abort on this project's own file.** Section 2 lists "Draw identifier" as a
required field and says to stop with a clear error if a required field is missing.
`windfall_history_lottolyzer.csv` holds `date, main1–6, supp1, supp2, terminal_shape,
terminal_runs` and has no identifier column. Either drop that requirement or key on
the date.

**The validation list has a blind spot.** Its ten checks would all pass on a file
whose column convention changed part-way through — which this one's did. Up to 26
August 2025 the six mains are recorded ascending; from 27 August 2025 they are in
some order of their own, and five rows in that later stretch are ascending where
random order predicts about 0.3, so a handful were recorded sorted from elsewhere.
Nothing in the app depends on main-column order, and version 2.1 of the specification
dropped the positional test that would have been corrupted by it. A column-convention
check belongs on the list anyway.

---

## A correction to earlier advice

Earlier this month the advice was to drop the Monte Carlo baseline and use the exact
value. **That holds only for a fixed fair rate** — 1/28, or (8/45)(7/44), or the
13.33% and 17.78% above. It does **not** extend to:

- the paired permutation test of section 12, where resampling is the right tool;
- Benchmark B, which depends on the algorithm's own evolving pool and has no closed
  form — the figures in Part 2 used 200 random pairs per prediction.

Keep the repetitions for those two. Use exact values only where the rate is fixed.

---

## What survives, and is worth keeping

- **Walk-forward candidate discovery.** Rebuilding the pool from prior draws only is
  the trap most of this kind of work falls into, and section 3 closes it explicitly.
- **Benchmarks B and F.** Isolating each stage is what let the whole question be
  answered in an afternoon rather than after building nineteen sections.
- **The OBSERVED / DERIVED / SIMULATED taxonomy**, and the line that goes with it:
  *simulated random benchmarks are legitimate, simulated historical lottery results
  are not.* That resolves the tension between needing a statistical yardstick and the
  standing rule against fabricated data, and the script here is labelled by it.

---

## What this settles, and what it does not

It settles that **nothing in 407 draws supports choosing two numbers over any other
two**, by frequency, recency, absence or pair ranking, for either objective.

It does not settle that the machine is perfectly fair — no finite record can. It rules
out a bias of about 1.3 to 1.5 times fair and says nothing below that.

It says nothing about prize sharing, which is the one place where the choice of
numbers genuinely changes an outcome, and which needs data this project does not yet
have.

## Re-running it

```
python3 scripts/two_from_eight_edge_check.py                    # the report above
python3 scripts/two_from_eight_edge_check.py --reps 100000      # a tighter null
python3 scripts/two_from_eight_edge_check.py --seed 7           # a different seed
python3 scripts/two_from_eight_edge_check.py --burn-in 200      # less history, more predictions
```

The run prints the file's SHA-256, the draw count and date range, the seed and every
setting, so a reported figure can always be traced to the data and configuration that
produced it.
