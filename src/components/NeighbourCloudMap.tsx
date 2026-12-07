import React, { useMemo } from "react";
import type { Draw } from "../types";
import { InfoHelp } from "./shared/HigControls";
import { GuardrailNote } from "./shared/GuardrailNote";
import { countScheduledDrawsInMonth } from "../lib/planningDrawContext";
import {
  buildNeighbourProfileCloud,
  describeNeighbourSources,
  neighbourBadgeFor,
  type NeighbourBadge,
} from "../lib/latestNeighbourProfileQuotas";
import {
  buildTerminalDigitMonthFacts,
  describeTerminalDigitMonth,
  TERMINAL_COLUMN_ORDER,
  type TerminalDigitMonthRow,
} from "../lib/terminalDigitMonthlyFacts";
import "./NeighbourCloudMap.css";

/**
 * Where the whole field sits relative to the latest real draw.
 *
 * This is an orientation map, not an analysis. It answers one question — "how far is each number
 * from last draw's eight?" — and makes no claim that a marked number is more or less likely to
 * appear. The cloud covers roughly half the field every draw, and drawn numbers land on it at
 * about the rate chance alone predicts, so the markers carry no predictive weight.
 *
 * Columns are terminal digits, so a column is a terminal family and a horizontal step is ±1.
 */

const FIELD_SIZE = 45;
const COLUMNS = 10;
const TERMINAL_HEADERS = TERMINAL_COLUMN_ORDER;

export interface NeighbourCloudMapProps {
  latestDraw?: Draw | null;
  /**
   * Real draw history. Used only to record what each terminal family has done so far this month,
   * shown beneath its own column. Omit it to leave the monthly record out.
   */
  history?: readonly Draw[];
  /** The numbers the user currently holds, drawn on top of the map. */
  selectedNumbers?: readonly number[];
  excludedNumbers?: readonly number[];
  onToggleNumber?: (value: number) => void;
  busy?: boolean;
}

type CellKind = "drawnMain" | "drawnSupp" | NeighbourBadge | "none";

const KIND_LABELS: Record<CellKind, string> = {
  drawnMain: "drawn",
  drawnSupp: "supp",
  both: "±1±2",
  pm1: "±1",
  pm2: "±2",
  none: "—",
};

const KIND_DESCRIPTIONS: Record<CellKind, string> = {
  drawnMain: "a main number in the latest draw",
  drawnSupp: "a supplementary in the latest draw",
  both: "±1 and ±2 of the latest draw, from different numbers",
  pm1: "±1 of the latest draw",
  pm2: "±2 of the latest draw",
  none: "three or more away from every number in the latest draw",
};

const DRIFT_WIDTH = 184;
// Must equal --neighbour-month-cell in NeighbourCloudMap.css: this is the tallest cell in a
// monthly row, so it sets the row height that the square month slots size themselves from.
// A test asserts the two stay equal.
const DRIFT_HEIGHT = 46;

/**
 * The family's running distance from its fair share, drawn over the range fair draws wander across.
 *
 * The shaded funnel is +/- two standard deviations of a fair process, which widens as the month
 * goes on. A path that stays inside it moved only as much as chance moves things, which is what
 * makes the funnel the honest companion to the line: without it, every wander looks like a trend.
 */
function DriftSpark({ row, dates, scheduledDraws }: {
  row: TerminalDigitMonthRow; dates: readonly string[]; scheduledDraws: number;
}) {
  const points = row.drift.length;
  if (points < 2) return null;
  const band = row.driftSd.map((sd) => sd * 2);
  const reach = Math.max(...band, ...row.drift.map(Math.abs), 1) * 1.08;
  // Lay the draws out across the month's full scheduled length rather than stretching the ones
  // so far over the whole width. Two draws then read as a short early segment instead of a steep
  // diagonal that looks like a month's worth of movement. Nothing is drawn past the last real
  // draw: the space to its right is the month not yet run, not a projection.
  const span = Math.max(points, Math.round(scheduledDraws) || points);
  const x = (index: number) => (index / Math.max(span - 1, 1)) * (DRIFT_WIDTH - 2) + 1;
  const y = (value: number) => DRIFT_HEIGHT / 2 - (value / reach) * (DRIFT_HEIGHT / 2 - 1);
  const envelope = [
    ...band.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`),
    ...band.map((value, index) => `${x(points - 1 - index).toFixed(1)},${y(-band[points - 1 - index]).toFixed(1)}`),
  ].join(" ");
  const path = row.drift.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const last = row.drift[points - 1];
  // Hue is the direction of travel, which is what "strengthening" and "weakening" mean here, and
  // is a different question from whether the family currently sits ahead of or behind fair; the
  // closing dot still answers that. Depth of shade is the move measured against the wander a fair
  // process shows over the same draws, so a steep-looking line that stays well inside the funnel
  // keeps the palest shade instead of shouting.
  const travel = last - row.drift[0];
  const reference = band[points - 1] || 1;
  const strength = Math.abs(travel) / reference;
  const slope = Math.abs(travel) < 1e-9 ? "level"
    : `${travel > 0 ? "up" : "down"}-${strength >= 0.6 ? "strong" : strength >= 0.25 ? "mid" : "soft"}`;
  const inset = 1.6;
  return (
    <svg
      className="neighbour-cloud-map__drift"
      viewBox={`0 0 ${DRIFT_WIDTH} ${DRIFT_HEIGHT}`}
      width={DRIFT_WIDTH}
      height={DRIFT_HEIGHT}
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <polygon className="neighbour-cloud-map__drift-band" points={envelope} />
      <line
        className="neighbour-cloud-map__drift-zero"
        x1={1} y1={DRIFT_HEIGHT / 2} x2={DRIFT_WIDTH - 1} y2={DRIFT_HEIGHT / 2}
      />
      <polyline className="neighbour-cloud-map__drift-path" points={path} data-slope={slope} />
      {/* One tick and one dot per draw, because a month is a run of separate draws rather than a
          continuous curve. Hovering a dot names the draw it stands for. */}
      {row.drift.map((value, index) => (
        <line
          key={`tick-${dates[index] ?? index}`}
          className="neighbour-cloud-map__drift-tick"
          x1={x(index)} y1={DRIFT_HEIGHT - inset} x2={x(index)} y2={DRIFT_HEIGHT - inset - 2.6}
        />
      ))}
      {row.drift.map((value, index) => {
        const closing = index === points - 1;
        return (
          <circle
            key={`dot-${dates[index] ?? index}`}
            className={closing ? "neighbour-cloud-map__drift-end" : "neighbour-cloud-map__drift-dot"}
            cx={x(index)} cy={y(value)} r={closing ? 2.9 : 1.9}
            data-side={closing ? (last > 0 ? "ahead" : last < 0 ? "behind" : "level") : undefined}
          >
            <title>
              {`${dates[index] ?? `draw ${index + 1}`}: `
                + `${value >= 0 ? "+" : "\u2212"}${Math.abs(value).toFixed(1)} against fair`
                + `${row.perDraw[index] > 0 ? ` (${row.perDraw[index]} this draw)` : " (absent)"}`
                + `${closing ? `; ${travel > 0 ? "rising" : travel < 0 ? "falling" : "level"} across the month so far` : ""}`}
            </title>
          </circle>
        );
      })}
    </svg>
  );
}

export default function NeighbourCloudMap(props: NeighbourCloudMapProps) {
  const { latestDraw } = props;
  const selected = useMemo(() => new Set(props.selectedNumbers ?? []), [props.selectedNumbers]);
  const excluded = useMemo(() => new Set(props.excludedNumbers ?? []), [props.excludedNumbers]);

  const cloud = useMemo(() => {
    if (!latestDraw) return null;
    const numbers = [...latestDraw.main, ...(latestDraw.supp ?? [])];
    return numbers.length > 0 ? buildNeighbourProfileCloud(numbers) : null;
  }, [latestDraw]);

  const monthFacts = useMemo(
    () => (props.history && props.history.length > 0 ? buildTerminalDigitMonthFacts(props.history) : null),
    [props.history],
  );
  // How many draws the month holds in total, so a part-run month is drawn across its real width.
  const scheduledMonthDraws = useMemo(
    () => (monthFacts ? countScheduledDrawsInMonth(monthFacts.monthLabel) || monthFacts.drawCount : 0),
    [monthFacts],
  );
  const mainSet = useMemo(() => new Set(latestDraw?.main ?? []), [latestDraw]);
  const suppSet = useMemo(() => new Set(latestDraw?.supp ?? []), [latestDraw]);

  const kindFor = (value: number): CellKind => {
    if (mainSet.has(value)) return "drawnMain";
    if (suppSet.has(value)) return "drawnSupp";
    return (cloud && neighbourBadgeFor(value, cloud)) || "none";
  };

  // How the numbers the user holds sit against the cloud. This is the line that bears on the
  // decision they are actually making, which is which six of their shortlist to play.
  const holding = useMemo(() => {
    const numbers = [...selected].filter((value) => value >= 1 && value <= FIELD_SIZE);
    if (!cloud || numbers.length === 0) return null;
    let pm1 = 0, pm2 = 0, both = 0, outside = 0;
    for (const value of numbers) {
      const badge = neighbourBadgeFor(value, cloud);
      if (badge === "both") both += 1;
      else if (badge === "pm1") pm1 += 1;
      else if (badge === "pm2") pm2 += 1;
      else outside += 1;
    }
    return { total: numbers.length, pm1, pm2, both, outside, inCloud: numbers.length - outside };
  }, [cloud, selected]);

  if (!latestDraw || !cloud) {
    return (
      <div className="neighbour-cloud-map" id="windfall-neighbour-cloud-map">
        <div role="status" className="neighbour-cloud-map__note">
          No usable latest real draw in this history, so there is no neighbour map to show.
        </div>
      </div>
    );
  }

  const interactive = typeof props.onToggleNumber === "function" && !props.busy;

  return (
    <div className="neighbour-cloud-map" id="windfall-neighbour-cloud-map">
      <div className="neighbour-cloud-map__header">
        <strong className="neighbour-cloud-map__title">
          Field map against the latest draw{latestDraw.date ? ` (${latestDraw.date})` : ""}
        </strong>
        <InfoHelp label="About the field map">
          Every number from 1 to 45, marked by how far it sits from the latest real draw's eight
          numbers. Columns are terminal digits, so each column is a terminal family and a step
          sideways is a step of one. All eight drawn numbers seed the map, supplementaries
          included, because all eight were really drawn.
          This is orientation, not evidence. The cloud covers about half the field every draw, and
          drawn numbers land on it at roughly the rate chance alone predicts, so a marker is not a
          reason to prefer a number or to avoid one.
        </InfoHelp>
      </div>

      {/*
        * A two column, two row grid rather than a flex row: the tables share grid row two, so they
        * line up however long each heading runs. Flex aligned their tops only while the headings
        * happened to be the same height.
        */}
      <div className="neighbour-cloud-map__layout">
      {/*
        * Two short lines rather than one long one. The long version set this grid column's
        * max-content width and so stole room from the monthly table beside it.
        */}
      <div role="status" className="neighbour-cloud-map__summary">
        <span className="neighbour-cloud-map__summary-line">
          Drawn{" "}
          <strong className="neighbour-cloud-map__mains">
            {[...latestDraw.main].sort((a, b) => a - b).join(", ")}
          </strong>
          {latestDraw.supp?.length ? <>
            {" · supps "}
            <strong className="neighbour-cloud-map__supps">
              {[...latestDraw.supp].sort((a, b) => a - b).join(", ")}
            </strong>
          </> : null}
        </span>
        <span className="neighbour-cloud-map__summary-line">
          Cloud {cloud.union.size} of {FIELD_SIZE}
          {" — "}±1 {cloud.pm1.size}, ±2 {cloud.pm2.size}, both {cloud.both.size}
          {holding && <>
            {" · your "}{holding.total}: {holding.inCloud} in cloud
            {" ("}±1 {holding.pm1}, ±2 {holding.pm2}, both {holding.both}{")"}, {holding.outside} outside
          </>}
        </span>
      </div>
      {monthFacts
        ? <strong className="neighbour-cloud-map__month-title">
            Terminal families in {monthFacts.monthLabel}
            {" · "}{monthFacts.drawCount} draw{monthFacts.drawCount === 1 ? "" : "s"} so far
          </strong>
        : <span />}
      <table className="neighbour-cloud-map__grid">
        <caption className="windfall-visually-hidden">
          Numbers 1 to 45 by terminal digit, each marked with its distance from the latest draw
        </caption>
        <thead>
          <tr>
            <th scope="col" className="windfall-visually-hidden">Tens</th>
            {TERMINAL_HEADERS.map((digit) => (
              <th scope="col" key={digit} className="neighbour-cloud-map__terminal">{digit}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 5 }, (_, row) => (
            <tr key={row}>
              <th scope="row" className="neighbour-cloud-map__tens">{row * 10 + 1}–{Math.min(row * 10 + 10, FIELD_SIZE)}</th>
              {Array.from({ length: COLUMNS }, (_, column) => {
                const value = row * 10 + column + 1;
                if (value > FIELD_SIZE) return <td key={column} className="neighbour-cloud-map__cell--empty" />;
                const kind = kindFor(value);
                const isDrawn = kind === "drawnMain" || kind === "drawnSupp";
                const isSelected = selected.has(value);
                const isExcluded = excluded.has(value);
                const reason = describeNeighbourSources(value, cloud);
                // For a cloud cell the useful fact is which drawn number it sits beside, so the
                // reason replaces the generic description rather than being hidden behind it.
                // A drawn number keeps its own status first, with any cloud membership after it.
                const detail = [
                  isDrawn || !reason ? `${value}: ${KIND_DESCRIPTIONS[kind]}` : reason,
                  isDrawn && reason ? `(also ${reason})` : null,
                  isSelected ? "· one of your numbers" : null,
                  isExcluded ? "· excluded" : null,
                ].filter(Boolean).join(" ");
                const content = (
                  <>
                    <span className="neighbour-cloud-map__value">{value}</span>
                    <span className="neighbour-cloud-map__kind">{KIND_LABELS[kind]}</span>
                  </>
                );
                return (
                  <td key={column} className="neighbour-cloud-map__cell">
                    {interactive && !isExcluded ? (
                      <button
                        type="button"
                        className="neighbour-cloud-map__swatch"
                        data-kind={kind}
                        data-selected={isSelected ? "true" : undefined}
                        aria-pressed={isSelected}
                        aria-label={detail}
                        title={detail}
                        onClick={() => props.onToggleNumber?.(value)}
                      >
                        {content}
                      </button>
                    ) : (
                      <span
                        className="neighbour-cloud-map__swatch"
                        data-kind={kind}
                        data-selected={isSelected ? "true" : undefined}
                        data-excluded={isExcluded ? "true" : undefined}
                        aria-label={detail}
                        title={detail}
                      >
                        {content}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {monthFacts && (
        <div className="neighbour-cloud-map__month">
          <table className="neighbour-cloud-map__month-grid">
            <caption className="windfall-visually-hidden">
              Appearances of each terminal family in each of this month's draws, with the total and
              the appearances a family of that size would be expected to get
            </caption>
            <thead>
              <tr>
                <th scope="col" className="neighbour-cloud-map__month-corner">End</th>
                {monthFacts.drawDates.map((date) => (
                  <th scope="col" key={date} className="neighbour-cloud-map__month-day" title={date}>
                    {Number(date.slice(8, 10))}
                  </th>
                ))}
                <th scope="col" className="neighbour-cloud-map__month-total">Seen</th>
                <th scope="col" className="neighbour-cloud-map__month-total">Fair</th>
                <th scope="col" className="neighbour-cloud-map__month-total">Against fair</th>
                <th scope="col" className="neighbour-cloud-map__month-total">SD</th>
              </tr>
            </thead>
            <tbody>
              {TERMINAL_HEADERS.map((digit) => {
                const row = monthFacts.rows.find((item) => item.digit === digit)!;
                const detail = describeTerminalDigitMonth(row, monthFacts);
                return (
                  <tr key={digit}>
                    <th scope="row" className="neighbour-cloud-map__month-digit" title={detail} aria-label={detail}>
                      {digit}
                      <span className="neighbour-cloud-map__month-family">/{row.familySize}</span>
                    </th>
                    {row.perDraw.map((count, index) => (
                      <td
                        key={monthFacts.drawDates[index]}
                        className="neighbour-cloud-map__month-slot"
                        data-appearances={Math.min(count, 2)}
                        aria-label={`Terminal ${digit} on ${monthFacts.drawDates[index]}: ${count} appearance${count === 1 ? "" : "s"}`}
                      >
                        {count > 0 ? count : ""}
                      </td>
                    ))}
                    {/* Counts are not comparable between families, so each row carries its own fair share. */}
                    <td className="neighbour-cloud-map__month-seen">{row.appearances}</td>
                    <td className="neighbour-cloud-map__month-fair">{row.fairShare.toFixed(1)}</td>
                    <td className="neighbour-cloud-map__month-drift">
                      <DriftSpark row={row} dates={monthFacts.drawDates} scheduledDraws={scheduledMonthDraws} />
                    </td>
                    <td className="neighbour-cloud-map__month-sd" data-outside={Math.abs(row.driftZ) > 2 ? "true" : undefined}>
                      {row.driftZ >= 0 ? "+" : "\u2212"}{Math.abs(row.driftZ).toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </div>

      <div className="neighbour-cloud-map__legend" aria-label="Field map legend">
        {(["drawnMain", "drawnSupp", "pm1", "pm2", "both", "none"] as CellKind[]).map((kind) => (
          <span key={kind} className="neighbour-cloud-map__legend-item">
            <span className="neighbour-cloud-map__legend-swatch" data-kind={kind} aria-hidden="true" />
            {KIND_LABELS[kind]} — {KIND_DESCRIPTIONS[kind]}
          </span>
        ))}
      </div>

      {monthFacts && <div className="neighbour-cloud-map__note">
        The table beside the map records {monthFacts.monthLabel}: one row per terminal family, one
        column per draw so far, numbered by day of the month, oldest on the left. A cell holds that
        family's appearances in that draw and is blank when it did not appear. Seen is the month's
        total; Fair is what a family of that size would be expected to get. The /5 and /4 beside
        each row are the family sizes: terminals 1 to 5 hold five numbers each and 6 to 9 and 0 hold
        four, so Seen is not comparable between rows without Fair beside it. It is a record of what
        happened, not a forecast: terminal families that run hot early in a month cool off by the
        same amount in shuffled draw order as in the real order, so an early run is regression to
        the mean rather than a trend.
        {" "}Against fair traces the running gap between Seen and Fair through the month, over the
        shaded range that fair draws themselves wander across — two standard deviations, widening
        as draws accumulate. Each draw has its own tick and dot, oldest on the left, and hovering a
        dot names that draw. The table scrolls sideways when the window is too narrow for it,
        keeping the terminal column in place. SD is where that gap closed in those units. A path inside the shade
        moved only as much as chance moves things, which is the usual case and is why the shade is
        drawn: a rising line on its own would look like strength it does not have.
      </div>}
      <div className="neighbour-cloud-map__note">
        Orientation only. {cloud.union.size} of {FIELD_SIZE} numbers carry a marker, and across the
        recorded history drawn numbers land on the cloud at about the rate chance alone predicts, so{" "}
        <GuardrailNote>a marker is not evidence that a number is more likely or less likely to be drawn.</GuardrailNote>
      </div>
    </div>
  );
}
