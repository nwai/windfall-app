import { followsWindfallDrawRule } from "./windfallDrawRule";
import type { Draw } from "../types";

const isRoundTripDate = (year: number, month: number, day: number): boolean => {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
};

export function isParseableDrawDate(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const raw = value.trim();
  if (!raw) return false;

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch.map(Number);
    return isRoundTripDate(year, month, day);
  }

  const slashMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const day = Number(slashMatch[2]);
    const rawYear = Number(slashMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    return isRoundTripDate(year, month, day);
  }

  const parsed = Date.parse(raw);
  return Number.isFinite(parsed);
}

export function strictValidateDraws(draws: Draw[]): Draw[] {
  return draws.filter((draw) => {
    if (!isParseableDrawDate(draw.date)) return false;
    if (!Array.isArray(draw.main) || !Array.isArray(draw.supp)) return false;
    // Conditions 1 to 4 of the draw rule - six mains, two supplementaries, every
    // number whole and in 1 to 45, nothing repeated, and no supplementary that is
    // also a main - are stated once in ./windfallDrawRule and read from there. The
    // date check above is this function's own, because a generated candidate has no
    // date to check.
    return followsWindfallDrawRule(draw.main, draw.supp);
  });
}
