import React, { useId, useState } from "react";
import type { EndingDigitMonthOption } from "../lib/endingDigitSequences";
import { TERMINAL_DIGIT_PROGRESS_ORDER, type buildTerminalDigitProgress } from "../lib/terminalDigitProgress";
import { TERMINAL_DIGIT_SELECTION_FACTOR, type TerminalDigitSelectionBoost } from "../lib/terminalDigitSelectionBoost";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import "./TerminalDigitProgressGrid.css";

const views = [
  { key: "ranks", label: "Rank", description: "Rank by running total" },
  { key: "runningTotals", label: "Running total", description: "Hits since D1" },
  { key: "hits", label: "Hits per draw", description: "Hits in each draw" },
] as const;

const maxScheduledDraws = 14;
const drawDateFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
const drawLabel = (column: { ordinal: number; date: string }) =>
  `D${column.ordinal} · ${drawDateFormat.format(new Date(column.date))}`;

export interface TerminalDigitBoostControls {
  value: TerminalDigitSelectionBoost;
  onChange: (value: TerminalDigitSelectionBoost) => void;
}

export function TerminalDigitProgressGrid({ progress, monthLabel, includeSupp, boost, monthSelection }: {
  progress: ReturnType<typeof buildTerminalDigitProgress>;
  monthLabel: string;
  includeSupp: boolean;
  boost?: TerminalDigitBoostControls;
  monthSelection?: {
    options: readonly EndingDigitMonthOption[];
    value: string;
    onChange: (monthKey: string) => void;
  };
}) {
  const [view, setView] = useState<(typeof views)[number]>(views[0]);
  const [drawDate, setDrawDate] = useState("");
  const titleId = useId();
  const { columns, warnings } = progress;
  if (!columns.length) return null;
  const selectedDraw = columns.find(column => column.date === drawDate);
  const throughOrdinal = selectedDraw?.ordinal ?? columns.length;
  const slots = Array.from({ length: maxScheduledDraws }, (_, index) => ({
    ordinal: index + 1,
    column: columns[index] ?? null,
  }));
  const recorded = columns.filter(column => column.hits !== null).length;
  const hasGap = columns.some(column => column.ordinal <= throughOrdinal && column.hits && !column.runningTotals);

  return <section className="terminal-progress" aria-labelledby={titleId}>
    <div className="terminal-progress__bar">
      <div className="terminal-progress__heading">
        <h4 id={titleId}>Terminal Digit Progress</h4>
        <InfoHelp label="About terminal digit progress">
          <span className="terminal-progress__help">
            <span><strong>High for counts, low for rank.</strong> These figures describe past draws, not the odds of appearing next.</span>
            <span><strong>Rank: lower means more hits.</strong> Rank 1 has the most hits from D1 through that draw. Equal totals share a rank. Family size is not factored in.</span>
            <span><strong>Running total: higher means more hits so far.</strong> It includes repeats. Compare endings within the same draw column.</span>
            <span><strong>Hits per draw: higher means more hits in that draw only.</strong></span>
            <span><strong>Example:</strong> If ending 7 had two hits on D1 and one on D2, its D2 hits per draw is <strong>1</strong> and its running total is <strong>3</strong>. Its rank depends on the other endings' totals.</span>
            <span><strong>Grid marks:</strong> A dash means a later draw is hidden or no result is recorded. N/A means not scheduled. A ? means an earlier result is missing, so the running total and rank are unknown.</span>
          </span>
        </InfoHelp>
      </div>
      <div className="terminal-progress__controls">
        <div className="terminal-progress__selectors">
          {monthSelection && <HigField label="Month" className="terminal-progress__select">
            <select value={monthSelection.value} onChange={event => {
              setDrawDate("");
              monthSelection.onChange(event.target.value);
            }}>
              {monthSelection.options.map(option => <option key={option.monthKey} value={option.monthKey}>
                {option.monthLabel} · {option.drawCount} draw{option.drawCount === 1 ? "" : "s"}
              </option>)}
            </select>
          </HigField>}
          <HigField label="Draw" className="terminal-progress__select">
            <select value={selectedDraw?.date ?? ""} onChange={event => setDrawDate(event.target.value)}>
              <option value="">All draws</option>
              {slots.map(({ ordinal, column }) => <option key={ordinal} value={column?.date ?? `unavailable-${ordinal}`} disabled={!column}>
                {column ? `${drawLabel(column)}${column.hits ? "" : " · No result"}` : `D${ordinal} · Not available`}
              </option>)}
            </select>
          </HigField>
        </div>
        <div className="terminal-progress__views" role="group" aria-label="Terminal digit progress measure">
          {views.map(option => <HigButton key={option.key} size="compact" variant={view === option ? "primary" : "quiet"}
            aria-pressed={view === option} onClick={() => setView(option)}>{option.label}</HigButton>)}
        </div>
      </div>
    </div>
    <p className="terminal-progress__meta">{monthLabel} · {selectedDraw
      ? `Through ${drawLabel(selectedDraw)}${selectedDraw.hits ? "" : " · No result recorded for this draw"}`
      : `${recorded}/${columns.length} scheduled draws recorded`} · {includeSupp ? "Mains + supps" : "Mains only"}</p>
    {boost && <div className="terminal-progress__boost">
      <label><input type="checkbox" checked={boost.value.enabled}
        onChange={event => boost.onChange({ ...boost.value, enabled: event.target.checked })} /> Boost selected endings</label>
      <span className="terminal-progress__meta" role="status">
        {boost.value.enabled && boost.value.digits.length ? `On · ×${TERMINAL_DIGIT_SELECTION_FACTOR}` : boost.value.enabled ? "On · no endings selected" : "Off"}
        {" · Selected: "}{boost.value.digits.join(", ") || "none"}
      </span>
      <InfoHelp label="About boosting selected endings">
        Select an ending in the left column. Turning the boost off keeps your picks. While on, live candidate builders favour eligible numbers with those endings. This is a manual preference, not a hard rule or a change in draw odds. Historical tests and unplayed controls are unchanged.
      </InfoHelp>
    </div>}
    <div className="terminal-progress__scroll" role="region" aria-label="Scrollable terminal digit progress" tabIndex={0}>
      <table>
        <caption className="windfall-visually-hidden">{monthLabel}{selectedDraw ? ` through D${selectedDraw.ordinal}` : ""}: {view.description} by ending digit</caption>
        <colgroup><col className="terminal-progress__ending-column" /><col span={maxScheduledDraws} /></colgroup>
        <thead><tr>
          <th scope="col">Ending</th>
          {slots.map(({ ordinal, column }) => <th key={ordinal} scope="col" data-unavailable={!column || undefined}
            data-selected={selectedDraw === column || undefined}
            aria-label={`D${ordinal}, ${column?.date ?? "not available this month"}`}>
            D{ordinal}{column ? <time dateTime={column.date}>{column.date.slice(-2)}</time>
              : <span className="terminal-progress__unavailable" aria-hidden="true">N/A</span>}
          </th>)}
        </tr></thead>
        <tbody>{TERMINAL_DIGIT_PROGRESS_ORDER.map(digit => <tr key={digit}>
          <th scope="row">{boost ? <HigButton size="compact"
            variant={boost.value.digits.includes(digit) ? "primary" : "quiet"}
            aria-label={`Ending ${digit}`} aria-pressed={boost.value.digits.includes(digit)}
            onClick={() => boost.onChange({ ...boost.value, digits: boost.value.digits.includes(digit)
              ? boost.value.digits.filter(value => value !== digit) : [...boost.value.digits, digit] })}>{digit}</HigButton> : digit}</th>
          {slots.map(({ ordinal, column }) => {
            if (!column || ordinal > throughOrdinal) {
              return <td key={ordinal} data-state={column ? "after-cutoff" : "not-scheduled"}>
                <span aria-hidden="true">{"\u2014"}</span>
                <span className="windfall-visually-hidden">{column ? "After the selected draw" : "Draw not scheduled"}</span>
              </td>;
            }
            const value = column[view.key]?.[digit];
            const state = !column.hits ? "unrecorded" : value === undefined ? "gap" : "recorded";
            return <td key={ordinal} data-state={state} data-emphasis={view.key === "ranks" ? value === 1 || undefined : (value ?? 0) > 0 || undefined}
              title={column.hits ? `D${column.ordinal} (${column.date}) \u00b7 ending ${digit}: ${column.hits[digit]} in draw${column.runningTotals ? `, ${column.runningTotals[digit]} total, rank ${column.ranks?.[digit]}` : ""}` : `${column.date}: no valid result recorded`}>
              {state === "unrecorded" ? <><span aria-hidden="true">{"\u2014"}</span><span className="windfall-visually-hidden">No result recorded</span></>
                : state === "gap" ? <><span aria-hidden="true">?</span><span className="windfall-visually-hidden">Unknown after missing result</span></> : value}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="terminal-progress__meta">{"\u2014"} {selectedDraw ? "Later draws hidden or no result recorded" : "No result recorded"}
      {columns.length < maxScheduledDraws ? " · N/A: Not scheduled this month" : ""}
      {hasGap ? " · ? Running total and rank unavailable after a gap" : ""}.</p>
    {warnings.length ? <p className="terminal-progress__meta">{warnings.join(" ")}</p> : null}
  </section>;
}
