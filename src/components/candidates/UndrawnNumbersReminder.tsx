import { useMemo } from "react";
import { prepareBucketReachHistory } from "../../lib/monthlyBucketReach";
import { monthLabelFromDateParts, parseDrawDateParts } from "../../lib/planningDrawContext";
import type { Draw } from "../../types";
import { HigButton } from "../shared/HigControls";
import "./UndrawnNumbersReminder.css";

interface UndrawnNumbersReminderProps {
  history: readonly Draw[];
  targetDrawDate: string;
  drawOrdinal: number;
  selectedNumbers: readonly number[];
  excludedNumbers: readonly number[];
  onAddNumbers: (numbers: number[]) => void;
}

export function UndrawnNumbersReminder({ history, targetDrawDate, drawOrdinal, selectedNumbers, excludedNumbers, onAddNumbers }: UndrawnNumbersReminderProps) {
  const show = drawOrdinal >= 6 && drawOrdinal <= 10;
  const undrawn = useMemo(() => {
    if (!show) return null;
    const month = targetDrawDate.slice(0, 7);
    const prior = prepareBucketReachHistory(history, targetDrawDate).full.filter(draw => {
      const parts = parseDrawDateParts(draw.date);
      return parts && monthLabelFromDateParts(parts) === month;
    });
    if (prior.length !== drawOrdinal - 1) return null;
    const seen = new Set(prior.flatMap(draw => [...draw.main, ...draw.supp]));
    return Array.from({ length: 45 }, (_, index) => index + 1).filter(number => !seen.has(number));
  }, [show, history, targetDrawDate, drawOrdinal]);

  if (!show) return null;
  const eligible = undrawn?.filter(number => !excludedNumbers.includes(number)) ?? [];
  const newNumbers = eligible.filter(number => !selectedNumbers.includes(number));
  const excludedCount = (undrawn?.length ?? 0) - eligible.length;
  return (
    <aside className="windfall-undrawn-reminder" aria-label="Undrawn numbers reminder">
      <div className="windfall-undrawn-reminder__heading">
        <span className="windfall-undrawn-reminder__stage">D{drawOrdinal} reminder</span>
        <h3>Pay attention to undrawn numbers</h3>
        <time dateTime={targetDrawDate}>{targetDrawDate}</time>
      </div>
      {undrawn === null ? (
        <p>Undrawn list unavailable until every earlier draw this month has a valid recorded result.</p>
      ) : undrawn.length > 0 ? (
        <p><strong>{undrawn.length} undrawn this month:</strong> {undrawn.join(", ")}</p>
      ) : (
        <p>All 45 numbers have already appeared this month.</p>
      )}
      {!!undrawn?.length && (
        <div className="windfall-undrawn-reminder__actions">
          <HigButton disabled={newNumbers.length === 0} onClick={() => onAddNumbers(newNumbers)}>Add undrawn numbers</HigButton>
          <span role="status" className="windfall-undrawn-reminder__note">
            {eligible.length === 0 ? "All undrawn numbers are excluded."
              : newNumbers.length === 0 ? "All eligible undrawn numbers are selected."
                : `${newNumbers.length} available to add to User Selected Numbers.`}
            {eligible.length > 0 && excludedCount > 0 && ` ${excludedCount} excluded.`}
          </span>
        </div>
      )}
      <p className="windfall-undrawn-reminder__note">No automatic boost or forced inclusion.</p>
    </aside>
  );
}
