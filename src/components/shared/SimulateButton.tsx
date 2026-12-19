import React from "react";
import { HigButton } from "./HigControls";

/**
 * The one Simulate button used by every per-row Simulate action.
 *
 * Pressed means "this set is the simulation currently loaded in DGA", and pressing a
 * pressed button clears that simulation. Defining it once keeps the panels from
 * drifting apart, and it sits on the shared HIG primitive rather than a hardcoded
 * colour so that theming, focus rings and the compact sizing stay consistent with
 * every other button in the app.
 *
 * The state is never colour alone: `aria-pressed` carries it for assistive
 * technology, and the label itself changes.
 */
export interface SimulateButtonProps {
  /** True while this set is the simulation loaded in DGA. */
  readonly pressed: boolean;
  readonly onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** What this button simulates, e.g. "generated candidate 3". Used to build the labels. */
  readonly subject: string;
  readonly disabled?: boolean;
  /** Shown instead of "Simulate" / "Simulated" when a panel needs its own wording. */
  readonly label?: { readonly idle: string; readonly pressed: string };
  readonly style?: React.CSSProperties;
  readonly className?: string;
}

const sentenceCase = (text: string): string =>
  text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);

export const SimulateButton: React.FC<SimulateButtonProps> = ({
  pressed, onClick, subject, disabled = false, label, style, className,
}) => (
  <HigButton
    size="compact"
    variant={pressed ? "primary" : "secondary"}
    aria-pressed={pressed}
    aria-label={pressed
      ? `${sentenceCase(subject)} is simulated in DGA. Press to clear the simulation.`
      : `Simulate ${subject} in DGA`}
    title={pressed
      ? "This set is currently simulated in DGA. Press again to clear it."
      : "Simulate this set in DGA"}
    disabled={disabled}
    data-simulate-pressed={pressed ? "true" : "false"}
    className={className}
    onClick={onClick}
    style={disabled ? { opacity: 0.58, cursor: "not-allowed", ...style } : style}
  >
    {pressed ? (label?.pressed ?? "Simulated") : (label?.idle ?? "Simulate")}
  </HigButton>
);
