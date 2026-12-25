#!/usr/bin/env python3
"""Does Weekday Windfall history help pick numbers? Two tests that answer it.

Written 26 December 2026 to settle the premise of the "Adaptive Eight-Number
Discovery & Exhaustive Two-Number Selection" specification before any of it was
built. Both of that document's objectives rest on one assumption - that some
numbers are more likely to be drawn than others - and that assumption is directly
testable against the history we already have.

PART 1 asks whether the machine is fair, number by number, for both objectives.
PART 2 walks the history forward and actually plays the simplest honest version
of the proposed algorithm, including the benchmark that isolates the second stage:
keep the algorithm's eight candidates, then pick the two AT RANDOM. If ranking the
pairs is worth anything, beating that is the least it must do.

Standard library only, on purpose: it must give the same answer on any machine
with Python 3, with no packages to install. Determinism comes from random.Random,
seeded from the command line.

Output is labelled with the specification's own taxonomy:
  OBSERVED  - counted directly from the CSV
  DERIVED   - calculated from observed data
  SIMULATED - artificial random experiments, used only as a statistical yardstick

Usage:
    python3 scripts/two_from_eight_edge_check.py
    python3 scripts/two_from_eight_edge_check.py --reps 50000 --seed 7

Runtime is roughly a minute at the default 10,000 repetitions.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import math
import random
import sys
from datetime import datetime, timezone

POOL = 45
MAINS_PER_DRAW = 6
NUMBERS_PER_DRAW = 8


# ----------------------------------------------------------------- input

def load_draws(path: str) -> list[tuple[str, list[int], list[int]]]:
    """Return (date, mains, all eight) per valid row. Nothing is repaired or inferred."""
    draws, rejected = [], 0
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            try:
                mains = [int(row[f"main{i}"]) for i in range(1, 7)]
                supps = [int(row[f"supp{i}"]) for i in range(1, 3)]
            except (TypeError, ValueError, KeyError):
                rejected += 1
                continue
            eight = mains + supps
            if len(set(eight)) != NUMBERS_PER_DRAW or not all(1 <= n <= POOL for n in eight):
                rejected += 1
                continue
            draws.append((row.get("date", ""), sorted(mains), sorted(eight)))
    if rejected:
        print(f"  note: {rejected} row(s) rejected as malformed; none were repaired", file=sys.stderr)
    # the file is newest-first; everything below needs oldest-first
    return draws[::-1]


def checksum(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(65536), b""):
            digest.update(block)
    return digest.hexdigest()


# ------------------------------------------------------------- statistics

def normal_tail(z: float) -> float:
    """One-sided upper-tail probability of the standard normal."""
    return 1.0 - 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def chi_square(counts: list[int], expected: float) -> float:
    return sum((c - expected) ** 2 / expected for c in counts)


def fairness(draws, k: int, label: str, reps: int, rng: random.Random) -> None:
    """Is any number drawn more often than a fair machine would draw it?

    The null is simulated rather than taken from a chi-square table. Each draw
    takes exactly k of 45 numbers, so the 45 counts are not independent and the
    textbook distribution does not apply.
    """
    n = len(draws)
    expected = n * k / POOL
    index = 2 if k == NUMBERS_PER_DRAW else 1

    observed = [0] * (POOL + 1)
    for draw in draws:
        for number in draw[index]:
            observed[number] += 1
    observed = observed[1:]

    stat = chi_square(observed, expected)
    busiest = max(range(POOL), key=lambda i: observed[i])
    quietest = min(range(POOL), key=lambda i: observed[i])
    spread = math.sqrt(n * (k / POOL) * (1 - k / POOL))

    numbers = list(range(POOL))
    worse = 0
    leader_matched = 0
    for _ in range(reps):
        counts = [0] * POOL
        for _ in range(n):
            for number in rng.sample(numbers, k):
                counts[number] += 1
        if chi_square(counts, expected) >= stat:
            worse += 1
        if max(counts) >= observed[busiest]:
            leader_matched += 1

    print(f"{label}")
    print(f"  OBSERVED  every number, over {n} draws, expected {expected:.2f} appearances each")
    print(f"  DERIVED   chi-square across all 45 numbers = {stat:.2f}")
    print(f"  SIMULATED a fair machine reaches that or worse in {100 * worse / reps:.2f}% of {reps:,} runs"
          f"  ->  p = {worse / reps:.4f}")
    print(f"  OBSERVED  most drawn:  {busiest + 1:2d} with {observed[busiest]:3d}"
          f"  ({(observed[busiest] - expected) / spread:+.2f} sd above fair)")
    print(f"  OBSERVED  least drawn: {quietest + 1:2d} with {observed[quietest]:3d}"
          f"  ({(observed[quietest] - expected) / spread:+.2f} sd)")
    print(f"  SIMULATED a fair machine's own busiest number reaches {observed[busiest]} or more"
          f" in {100 * leader_matched / reps:.1f}% of runs")
    print()


# ------------------------------------------------------------ walk forward

def by_frequency(counts: list[int], take: int, lowest: bool = False) -> list[int]:
    """Deterministic: ties break on the lower number, so a run is reproducible."""
    order = sorted(range(1, POOL + 1), key=lambda n: (counts[n], n) if lowest else (-counts[n], n))
    return order[:take]


def walk_forward(draws, burn_in: int, pool_reps: int, rng: random.Random) -> None:
    """Play the algorithm forward, using only draws that precede each prediction."""
    predictions = draws[burn_in:]
    n = len(predictions)
    if n < 30:
        print("Insufficient data for a walk-forward evaluation.")
        return

    counts = {"main": [0] * (POOL + 1), "eight": [0] * (POOL + 1)}
    for _, mains, eight in draws[:burn_in]:
        for number in mains:
            counts["main"][number] += 1
        for number in eight:
            counts["eight"][number] += 1

    hits = {key: 0 for key in ("a_top", "a_pool", "a_overdue", "b_top", "b_pool", "b_overdue")}
    for _, mains, eight in predictions:
        main_set, eight_set = set(mains), set(eight)

        hits["a_top"] += len(main_set & set(by_frequency(counts["main"], 2)))
        hits["b_top"] += len(eight_set & set(by_frequency(counts["eight"], 2)))
        hits["a_overdue"] += len(main_set & set(by_frequency(counts["main"], 2, lowest=True)))
        hits["b_overdue"] += len(eight_set & set(by_frequency(counts["eight"], 2, lowest=True)))

        # the benchmark that isolates stage two: same eight candidates, random pair
        pool_a = by_frequency(counts["main"], 8)
        pool_b = by_frequency(counts["eight"], 8)
        for _ in range(pool_reps):
            hits["a_pool"] += len(main_set & set(rng.sample(pool_a, 2)))
            hits["b_pool"] += len(eight_set & set(rng.sample(pool_b, 2)))

        for number in mains:
            counts["main"][number] += 1
        for number in eight:
            counts["eight"][number] += 1

    def line(text: str, total: float, k: int, reps: int = 1) -> None:
        share = k / POOL
        expected = 2 * share * n
        scored = total / reps
        spread = math.sqrt(2 * n * share * (1 - share))
        z = (scored - expected) / spread
        print(f"  {text:<38} {scored:7.1f}   {expected:7.1f}   {z:+5.2f} sd   p = {normal_tail(z):.3f}")

    print(f"PART 2 - playing it forward: {n} predictions, the first {burn_in} draws kept back as history")
    print(f"  {'':38} {'hits':>7}   {'fair':>7}")
    print("  OBJECTIVE A - two numbers among the six mains")
    line("top 2 by frequency so far", hits["a_top"], MAINS_PER_DRAW)
    line(f"top 8, then 2 at random ({pool_reps}x)", hits["a_pool"], MAINS_PER_DRAW, pool_reps)
    line("bottom 2, the overdue hypothesis", hits["a_overdue"], MAINS_PER_DRAW)
    print("  OBJECTIVE B - two numbers among all eight")
    line("top 2 by frequency so far", hits["b_top"], NUMBERS_PER_DRAW)
    line(f"top 8, then 2 at random ({pool_reps}x)", hits["b_pool"], NUMBERS_PER_DRAW, pool_reps)
    line("bottom 2, the overdue hypothesis", hits["b_overdue"], NUMBERS_PER_DRAW)
    print()


def detectable(n: int) -> None:
    """The smallest bias this much history could find, which is what a null result means."""
    print("PART 3 - what this much history could have detected (80% power, one-sided 0.05)")
    for k, label in ((MAINS_PER_DRAW, "as a main"), (NUMBERS_PER_DRAW, "anywhere in the eight")):
        share = k / POOL
        spread = math.sqrt(share * (1 - share) / n)
        plain = share + (1.6449 + 0.8416) * spread
        looked = share + (2.9000 + 0.8416) * spread
        print(f"  DERIVED   {label:<22} fair {100 * share:5.2f}%"
              f"  ->  needs {100 * plain:5.2f}% ({plain / share:.2f}x fair) to show up;"
              f" {100 * looked:5.2f}% ({looked / share:.2f}x) after correcting for all 45 numbers")
    print()


# ------------------------------------------------------------------- main

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--history", default="src/windfall_history_lottolyzer.csv")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--reps", type=int, default=10000, help="fair-machine simulations in part 1")
    parser.add_argument("--burn-in", type=int, default=100, help="draws kept back as history in part 2")
    parser.add_argument("--pool-reps", type=int, default=200, help="random pairs drawn per prediction")
    args = parser.parse_args()

    draws = load_draws(args.history)
    if len(draws) < 30:
        print(f"Only {len(draws)} valid draws: too few to evaluate. Nothing reported.")
        return 1

    print("=" * 78)
    print("WEEKDAY WINDFALL - is there an edge in picking two numbers?")
    print("=" * 78)
    print(f"  file      {args.history}")
    print(f"  sha-256   {checksum(args.history)}")
    print(f"  draws     {len(draws)} valid, {draws[0][0]} to {draws[-1][0]}")
    print(f"  seed      {args.seed}   reps {args.reps:,}   burn-in {args.burn_in}   pool-reps {args.pool_reps}")
    print(f"  run at    {datetime.now(timezone.utc).isoformat(timespec='seconds')}")
    print()

    rng = random.Random(args.seed)
    print("PART 1 - is the machine fair?")
    print()
    fairness(draws, MAINS_PER_DRAW, "  OBJECTIVE A - appearances among the six main numbers", args.reps, rng)
    fairness(draws, NUMBERS_PER_DRAW, "  OBJECTIVE B - appearances among all eight drawn numbers", args.reps, rng)
    walk_forward(draws, args.burn_in, args.pool_reps, rng)
    detectable(len(draws))
    print("Every figure above is counted or calculated from the CSV named, except those")
    print("marked SIMULATED, which are random experiments used as a yardstick. No lottery")
    print("result here is simulated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
