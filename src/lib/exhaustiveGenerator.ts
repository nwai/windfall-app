import { CandidateSet } from "../types";
import { isActiveTerminalDigitBoost, type TerminalDigitSelectionBoost } from "./terminalDigitSelectionBoost";

export interface ExhaustiveOptions {
  cap?: number;
  includeSupp?: boolean;
  terminalDigitBoost?: TerminalDigitSelectionBoost;
}

export interface ExhaustiveOutput {
  total: number;
  combos: CandidateSet[];
  capped: boolean;
  endingPriorityApplied?: boolean;
}

const defaultCap = Number.POSITIVE_INFINITY;

/** Generate up to `cap` unique candidate combos (6 mains, 2 supps) from a pool of numbers. */
export function generateExhaustiveCombos(pool: number[], options: ExhaustiveOptions = {}): ExhaustiveOutput {
  const cap = options.cap ?? defaultCap;
  const sortedPool = Array.from(new Set(pool)).sort((a, b) => a - b);
  const n = sortedPool.length;
  const combos: CandidateSet[] = [];
  if (n < 8 || cap <= 0) return { total: 0, combos, capped: false };

  const total = combination(n, 6) * combination(n - 6, 2);
  const capLimit = Math.max(0, Math.floor(cap));

  const visitCombinations = (
    source: number[],
    size: number,
    visit: (combo: number[]) => boolean,
    start = 0,
    chosen: number[] = [],
  ): boolean => {
    if (chosen.length === size) return visit([...chosen]);
    const remaining = size - chosen.length;
    for (let index = start; index <= source.length - remaining; index++) {
      chosen.push(source[index]);
      if (!visitCombinations(source, size, visit, index + 1, chosen)) return false;
      chosen.pop();
    }
    return true;
  };

  const boost = options.terminalDigitBoost;
  if (total > capLimit && isActiveTerminalDigitBoost(boost)) {
    const preferred = sortedPool.filter(number => boost.digits.includes(number % 10));
    const other = sortedPool.filter(number => !boost.digits.includes(number % 10));
    if (preferred.length && other.length && n > 8) {
      // Visit complete eight-number sets by their number of preferred endings, without materializing the uncapped space.
      for (let count = Math.min(8, preferred.length); count >= Math.max(0, 8 - other.length); count--) {
        const more = visitCombinations(preferred, count, selected => visitCombinations(other, 8 - count, unselected => {
          const all = [...selected, ...unselected].sort((a, b) => a - b);
          return visitCombinations(all, 6, main => {
            combos.push({ main, supp: all.filter(number => !main.includes(number)) });
            return combos.length < capLimit;
          });
        }));
        if (!more) break;
      }
      return { total, combos, capped: true, endingPriorityApplied: true };
    }
  }

  visitCombinations(sortedPool, 6, (main) => {
    const mainSet = new Set(main);
    const suppPool = sortedPool.filter((n) => !mainSet.has(n));
    return visitCombinations(suppPool, 2, (supp) => {
      combos.push({ main, supp });
      return combos.length < capLimit;
    });
  });

  return { total, combos, capped: combos.length < total };
}

function combination(n: number, k: number): number {
  if (k > n || k < 0) return 0;
  if (k === 0 || k === n) return 1;
  const k2 = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= k2; i++) {
    result = (result * (n - (k2 - i))) / i;
  }
  return Math.round(result);
}
