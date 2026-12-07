import React from "react";

/**
 * Standing caution on a sentence whose misreading would lead a user to treat a
 * description as evidence, a chance baseline as a prediction, or an unverified
 * row as confirmed.
 *
 * The emphasis is carried by <strong> as well as by colour, so the warning still
 * lands for a reader who cannot distinguish the red.
 *
 * Reserved for that one case. Operational notes about what a control does, and
 * absence-of-evidence caveats, stay in the surrounding muted prose: this marking
 * only works for as long as it stays rare.
 */

/** Red-800, the app's existing colour for standing cautionary prose. */
export const GUARDRAIL_NOTE_COLOR = "#991b1b";
export const GUARDRAIL_NOTE_WEIGHT = 800;

interface Props {
  children: React.ReactNode;
  /** Render on its own line instead of inline within the surrounding sentence. */
  block?: boolean;
  className?: string;
}

export function GuardrailNote({ children, block = false, className }: Props) {
  return (
    <strong
      className={className}
      data-guardrail-note={block ? "block" : "inline"}
      style={{
        color: GUARDRAIL_NOTE_COLOR,
        fontWeight: GUARDRAIL_NOTE_WEIGHT,
        ...(block ? { display: "block", marginTop: 4, lineHeight: 1.45 } : null),
      }}
    >
      {children}
    </strong>
  );
}

export default GuardrailNote;
