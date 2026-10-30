import { normalizeUserSelectedNumbers } from "./userSelectedNumbers";
import { terminalRepetitionShape } from "./terminalShapeQuotas";
import { maximalTerminalDigitRuns } from "./terminalDigitRuns";

export interface SelectedTerminalRule {
  version: "STC-1";
  sourceNumbers: number[];
  shape?: string;
  exactRuns?: string[];
}

export function buildSelectedTerminalRule(numbers: readonly number[], useShape: boolean, useRuns: boolean, excluded: readonly number[] = []) {
  const sourceNumbers = normalizeUserSelectedNumbers(numbers).filter((n) => !excluded.includes(n));
  if ((!useShape && !useRuns) || !sourceNumbers.length) return { rule: undefined, error: undefined };
  if (sourceNumbers.length !== 8) return { rule: undefined, error: `Selected terminal rules need exactly 8 checked, non-excluded numbers; currently ${sourceNumbers.length}. Clear the selection for normal behavior or turn these rules off.` };
  const rule: SelectedTerminalRule = {
    version: "STC-1", sourceNumbers,
    ...(useShape ? { shape: terminalRepetitionShape(sourceNumbers)! } : {}),
    ...(useRuns ? { exactRuns: maximalTerminalDigitRuns(sourceNumbers).map((run) => run.key) } : {}),
  };
  return { rule, error: undefined };
}

export function selectedTerminalRuleError(rule?: SelectedTerminalRule): string | null {
  if (!rule) return null;
  const shape = terminalRepetitionShape(rule.sourceNumbers);
  const runs = maximalTerminalDigitRuns(rule.sourceNumbers).map((run) => run.key).sort().join("|");
  return rule.version !== "STC-1" || !shape || (rule.shape !== undefined && rule.shape !== shape)
    || (rule.exactRuns !== undefined && [...rule.exactRuns].sort().join("|") !== runs)
    ? "Selected terminal template is invalid or differs from its eight source numbers" : null;
}

export function matchesSelectedTerminalVector(vector: readonly number[], rule?: SelectedTerminalRule): boolean {
  if (!rule) return true;
  if (rule.shape !== undefined && vector.filter(Boolean).sort((a, b) => b - a).join("+") !== rule.shape) return false;
  if (rule.exactRuns !== undefined) {
    const actual = maximalTerminalDigitRuns(vector.flatMap((count, digit) => count ? [digit || 10] : [])).map((run) => run.key).sort();
    if (actual.join("|") !== [...rule.exactRuns].sort().join("|")) return false;
  }
  return true;
}

export function matchesSelectedTerminalRule(numbers: readonly number[], rule?: SelectedTerminalRule): boolean {
  if (!rule) return true;
  if (!terminalRepetitionShape([...numbers])) return false;
  const vector = Array<number>(10).fill(0);
  numbers.forEach((n) => vector[n % 10]++);
  return matchesSelectedTerminalVector(vector, rule);
}

export const selectedTerminalRuleSummary = (rule?: SelectedTerminalRule): string => rule
  ? `${rule.version} · shape ${rule.shape ?? "not constrained"} · exact runs ${rule.exactRuns === undefined ? "not constrained" : rule.exactRuns.join(" · ") || "None (no consecutive endings)"} · all 8 numbers; source [${rule.sourceNumbers.join(", ")}]; composition only, not forced numbers or predictive evidence`
  : "inactive; existing generation behavior unchanged";
