# Pre-registration: choosing 2 supplementaries from a generated 8

Written 26 December 2026, against 407 recorded draws (20 May 2024 – 23 December 2026).

## 0. What makes this a pre-registration rather than a plan

The commit that adds this file is the timestamp. Everything below is fixed
*before* any holdout draw is scored, which is the only thing that makes the
eventual p-value mean what it says.

The rule: nothing in sections 3 to 6 may be edited once the first forward draw
has been scored. If something needs changing, it goes in a **new** file with a
new date and this one stays in place, unchanged, so the record shows what was
actually promised and when.

This is the enforceable version of "post-hoc tuning is overfitting". The original
spec said it; a committed file is what makes it true.

---

## 1. The governing fact

**Every set of six numbers from 1 to 45 has exactly the same chance of winning as
every other set.**

Why. The draw takes eight balls out of the machine. The first six are the mains,
the last two are the supplementaries. Every order the eight could come out in is
equally likely. So once you know which eight numbers were drawn, there are 28
different ways of saying which two of them were the supplementaries, and all 28
are equally likely. No number, and no pattern of numbers, is favoured over any
other.

What follows from it. Nine tests were proposed. Eight of them — T1 frequency,
T2 recency, T3 co-occurrence, T4 gap/due, T5 structural complementarity,
T7 positional, T8 Markov, T9 entropy — all measure the same underlying thing:
**which numbers tend to turn up**. None of them can improve the chance of naming
the supplementary pair correctly, because the split between mains and
supplementaries is decided by an independent coin-shuffle that knows nothing
about the numbers. T9 in particular will report every one of the 28 pairs as
equally uniform, every single draw, because that is exactly what they are.

This is not a prediction that the tests will come back empty. It is the reason
they must.

---

## 2. The one live hypothesis

**T6, public-pattern avoidance, is different in kind, and it is the only one
worth building.**

T6 cannot raise the chance of winning. It can raise **what you are paid when you
do win**, by reducing the number of other people holding the same numbers.
Division prizes are shared. Birthdays crowd 1–31, coupon diagonals and
1-2-3-4-5-6 are picked by thousands of people, and a ticket that avoids them
wins the same amount of times but splits the pool fewer ways.

This changes the endpoint. T6 must **not** be scored against hit rate — scored
that way it would correctly find nothing, and the wrong conclusion would be
drawn. Its endpoint is expected dividend per winning ticket, or equivalently the
number of co-winners in the division struck.

**What it needs that we do not have.** Division winner counts and dividends for
each draw. `src/windfall_history_lottolyzer.csv` holds numbers only. Until that
data is in hand T6 is **untested**, not disproved, and the harness should say so
in those words rather than reporting a hit rate for it.

---

## 3. Baselines — exact, never simulated

Change 1. These are all closed-form. A Monte Carlo baseline of 1,000 or 10,000
reps adds sampling noise to a quantity that is known exactly, and makes the
comparison worse rather than better.

| Quantity | Exact value | In plain words |
|---|---|---|
| Both supplementaries named correctly | 1/28 = **3.5714%** | About 1 time in 28 |
| Exactly one named correctly | 12/28 = **42.857%** | A bit over 4 times in 10 |
| Neither named correctly | 15/28 = **53.571%** | A bit over half the time |
| Expected number right, out of 2 | **0.500** | Half a number, on average |
| A nominated pair both appearing anywhere in the drawn eight | (8/45)(7/44) = **2.8283%** | About 1 time in 35 |
| Expected number of a nominated pair in the drawn eight | **0.3556** | About a third of one number |

The last two are a **different question** from the first four, and the original
spec straddles them: it scores "hits against the actual drawn set" while asking
which two of the eight are supplementaries. Both quantities are exactly flat, so
neither can be beaten, but the harness must say which one it is reporting. This
pre-registration uses the first.

---

## 4. Primary endpoint, and correcting for the looks

Change 2.

**Primary endpoint, declared here and not changeable:** the proportion of holdout
draws in which both supplementaries are named correctly, compared against
3.5714% by a one-sided exact binomial test (one-sided because the only claim of
interest is *better* than chance).

**One primary endpoint only.** Every other number the harness prints — each test
on its own, each leave-one-out ablation, the aggregate, the uniform-frequency
comparison — is **secondary and descriptive**. None of them may be promoted to
the headline afterwards.

**The correction.** Nine tests alone, nine leave-one-out ablations and the
aggregate is nineteen looks. At the ordinary 5% threshold, nineteen looks at pure
noise throws up at least one "significant" result about **62%** of the time —
better than a coin toss. So:

- family-wise p by permutation **maxT**: shuffle the main/supplementary split
  within each draw's own eight, re-run all nineteen, keep the largest statistic,
  repeat 10,000 times, and read off where the real largest sits;
- as a cross-check, Bonferroni: a single look must reach one-sided
  α = 0.05/19 = 0.0026, i.e. z ≥ 2.79.

The scan over 3,951 contiguous five-block partitions run earlier this month is
the worked example of why this clause exists: the best nominal p was 0.011, which
looks convincing, and the family-wise p was 0.29, which is nothing at all.

---

## 5. What the test can and cannot see

This section exists so that "no significant result" can be read correctly. A
negative result at a small sample size does not mean there is no edge; it means
there is no edge *this large*.

| Holdout draws | Significant at one-sided 5% | After the family-wise correction | Smallest edge detectable at 80% power |
|---|---|---|---|
| 100 | ≥ 6.62% (7 hits) | ≥ 8.75% (9 hits) | 9.0% — **2.5×** chance |
| 150 | ≥ 6.06% (10 hits) | ≥ 7.80% (12 hits) | 7.9% — **2.2×** chance |
| 203 | ≥ 5.71% (12 hits) | ≥ 7.21% (15 hits) | 7.2% — **2.0×** chance |
| 406 | ≥ 5.09% (21 hits) | ≥ 6.14% (25 hits) | 6.1% — **1.7×** chance |

In plain words: with 100 draws to test on, the method would have to name the pair
right about 9 times instead of the 3 or 4 you would get by luck before anyone
could call it real. Nothing subtler than that is visible at this sample size, no
matter how carefully the harness is written. Reporting "not significant" from 100
draws therefore means "no edge of at least two and a half times chance", and the
harness must word it that way rather than claiming the question is settled.

---

## 6. Frozen parameters

| Parameter | Fixed value | Why this and not something else |
|---|---|---|
| Test weights | **Equal across all active tests** | There is no prior evidence favouring any test over any other. Any other weighting would already be a choice made from the data. |
| Weight tuning | **Not permitted** | Any re-weighting after seeing a result voids this pre-registration. A new file, new date. |
| Random seed | **20261226** | Same seed, same output, every run. |
| Candidate pairs | All C(8,2) = **28**, exhaustively | No short-listing. |
| Primary test | One-sided exact binomial against 1/28 | Section 4. |
| Family-wise method | Permutation maxT, 10,000 shuffles | Section 4. |
| Significance threshold | 0.05, family-wise | Not 0.05 per look. |
| Decision rule | The method is adopted **only** if the family-wise p is at or below 0.05 **and** the direction is positive | Both, not either. |
| Output on failure | The sentence in section 10, verbatim | No softening, no "promising trend", no "approaching significance". |

---

## 7. Why the existing 407 draws cannot be the holdout

They have all been looked at — by me, across this month's work on decade bias,
group bias, monthly fair share and the supplementary-policy replay. A holdout is
only a holdout if nobody has seen it.

So the work splits in two, and the two must be labelled differently in the
output:

**Phase 1 — descriptive, on the existing 407 draws.** Runs the whole harness,
prints the 28-row table, prints every statistic. Makes **no claim of
significance** and no claim of an edge, whatever it finds. Its purpose is to
check that the code does what it says and that the baselines come out where
theory puts them.

**Phase 2 — confirmatory, on draws after this commit only.** The real test.
At three draws a week:

| Holdout | Roughly | Reached about |
|---|---|---|
| 100 draws | 33 weeks | mid-August 2027 |
| 150 draws | 50 weeks | mid-December 2027 |

That is the honest cost of a confirmatory answer, and it is worth knowing before
anyone writes the code rather than after.

---

## 8. The one hypothesis carried over from exploratory work

Declared here so that it is on the record as having been found by searching, not
predicted in advance.

**What was seen.** Within each draw's own sorted eight, the two supplementaries
sit slightly lower than they should. The average position is **4.2875** where
chance puts it at 4.5000. Across 407 draws that is a two-sided permutation
p = **0.0040** (20,000 re-splits; the exact standard error, 0.0744, matches the
simulated 0.0746, so the statistic and its null are both sound). It is present in
all four quarters of the history, and in both halves of the file's two recording
formats, so it is not an artifact of one era or one source.

**What it is worth.** Nothing measurable. Nominating the two lowest of the eight
hits 15 times in 407, or 3.69%, against the 3.57% chance rate — z = +0.12, which
is as close to nothing as a result gets. The full table of all 28 position-pairs
is flat: chi-square 26.62 on 27 degrees of freedom. A small shift in an average
does not move the chance of naming an exact pair.

**Standing.** The apparent effect has no mechanism anyone can name — the same
machine draws all eight balls, and ball number cannot influence draw position. It
was found after many looks at this data. It converts to nothing in the only
measure that pays.

**Therefore:** it is pre-registered as a one-sided hypothesis (supplementary
positions run low) to be tested on **forward draws only**, and it is not to be
acted on in the meantime. Confirming an effect of this size at 80% power needs
about **308 further draws — roughly two years**. If it is chance, which is the
most likely explanation, it will fade; the forward test is what tells the
difference, and nothing else will.

---

## 9. Data integrity note found while preparing this

`src/windfall_history_lottolyzer.csv` changes format part-way through. Up to
**26 August 2025** the six main numbers are recorded in ascending order — all 199
rows of that stretch. From **27 August 2025** onward 203 of the 208 rows are not
ascending, which means they are being recorded in some order of their own rather
than sorted.

And the convention is not clean even after the change. If those 203 rows really
were in draw order, then among 208 rows you would expect about **0.3** to come out
ascending by luck. Five do: 2 March, 8 July, 25 September, 16 November and
30 November 2026. Five where you expect none means at least a handful of rows in
the later stretch were recorded sorted rather than in draw order — most likely
entered by hand from a different source.

Nothing in the app depends on any of this: no module reads the main columns
positionally, and every consumer sorts the eight before using them. So it is not
a live bug.

It matters here for one reason. **T7, positional and order statistics, has no
sound data to run on.** The first 199 draws carry no order information at all,
the next 208 carry order of unverified provenance, and at least five of those are
demonstrably not in draw order. T7 must therefore be reported as **unsupported**
rather than scored across all 407 draws as though the file were one consistent
record. If order statistics are wanted later, the fix is to re-source the history
from an official draw-order record, not to patch this file.

---

## 10. The wording of a negative result

Required verbatim when the family-wise p exceeds 0.05:

> On N holdout draws the method named both supplementaries correctly in X cases
> (X/N = Y%), against the exact chance rate of 3.5714%. Family-wise p = P. This
> is not better than chance. At this sample size the test could only have
> detected an edge of about Z× the chance rate, so this result rules out an edge
> that large and says nothing about anything smaller. The weights have not been
> adjusted and will not be.

No variant of "shows promise", "approaching significance", "trending positive" or
"needs more data to confirm the effect" is acceptable, because each of them
reports an effect the test did not find.
