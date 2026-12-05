import React from "react";
import { HigButton } from "./HigControls";

export interface ForcedInclusionSource {
  label: string;
  numbers: readonly number[];
}

/**
 * An action that adds these forced picks to the DGA simulate strip's own selection.
 *
 * The caller owns the wording, because what the action can and cannot take is arithmetic the
 * caller has already worked out: which picks the strip holds, which an exclusion keeps out, and
 * which would be held without being simulated.
 */
export interface ForcedInclusionPullControl {
  label: string;
  title: string;
  disabled?: boolean;
  onPull: () => void;
}

export const ForcedInclusionSummary: React.FC<{
  numbers: readonly number[];
  sources?: readonly ForcedInclusionSource[];
  onReview?: () => void;
  compact?: boolean;
  pull?: ForcedInclusionPullControl;
}> = ({ numbers, sources = [], onReview, compact = false, pull }) => {
  if (numbers.length === 0) return null;
  return <div role="note" data-testid="forced-inclusion-summary"
    style={{ fontSize: compact ? 10 : 12, lineHeight: 1.4, marginTop: 6, maxWidth: compact ? 118 : undefined }}>
    <strong>F · Forced inclusions:</strong> {numbers.join(", ")}
    {!compact && <>
      {sources.filter((source) => source.numbers.length > 0).map((source) => (
        <div key={source.label}>{source.label}: {source.numbers.join(", ")}</div>
      ))}
      <div>Separate from user-selected numbers: forcing a number adds no selected-number boost and no
      simulation selection of its own.{pull ? " Add them to the strip to simulate them in DGA." : ""}</div>
    </>}
    {pull && <HigButton size="compact" variant="quiet" onClick={pull.onPull} disabled={pull.disabled}
      title={pull.title}>{pull.label}</HigButton>}
    {onReview && <HigButton size="compact" variant="quiet" onClick={onReview}>Review forced inclusions</HigButton>}
  </div>;
};
