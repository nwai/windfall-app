import React, { useState } from "react";
import { HigField, InfoHelp } from "./shared/HigControls";
import { formatOriginMix, ORIGIN_BUCKET_LABELS, type MonthlyBucketOriginProfile as Profile, type MonthlyOriginScope, type MonthlyOriginPlanning, type MonthlyOriginTargetMode } from "../lib/monthlyBucketOriginProfile";
import MonthlyOriginTargetControls from "./MonthlyOriginTargetControls";
import "./MonthlyBucketOriginProfile.css";

export interface MonthlyBucketOriginProfileProps {
  profile: Profile;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onScopeChange: (scope: MonthlyOriginScope) => void;
  generationError?: string;
  busy?: boolean;
  planning?: MonthlyOriginPlanning;
  onTargetModeChange?: (mode: MonthlyOriginTargetMode) => void;
}

const average = (value: number) => String(Number(value.toFixed(2)));

export default function MonthlyBucketOriginProfile({ profile, enabled, onEnabledChange, onScopeChange, generationError, busy = false, planning, onTargetModeChange }: MonthlyBucketOriginProfileProps) {
  const [view, setView] = useState<"origins" | "after">("origins");
  const [compare, setCompare] = useState(false);
  const rows = profile.rows.filter(row => compare ? row.length === 13 || row.length === 14 : row.length === profile.selectedLength)
    .sort((a, b) => a.ordinal - b.ordinal || Number(a.length) - Number(b.length));
  const target = profile.targetRow;
  const sourceMonths = profile.source.completedMonths.filter(month => profile.selectedLength === "all" || month.length === profile.selectedLength);
  return <section id="monthly-bucket-origin-profile" className="monthly-origin-profile" aria-labelledby="monthly-origin-title">
    <header className="monthly-origin-profile__heading">
      <h3 id="monthly-origin-title">Monthly Bucket Origin Profile</h3>
      <InfoHelp label="About monthly bucket origin profiles">
        Origins count the eight drawn numbers by their bucket before the draw. Totals afterward count all 45 numbers after the draw.
        Averages retain decimals. Generation uses the observed whole mix nearest the unrounded mean, with frequency then fixed lexical order breaking ties. It does not round each bucket independently.
      </InfoHelp>
    </header>
    <p>Real completed months only · mains + supplementary numbers · experimental, not a validated predictive advantage.</p>
    <div className="monthly-origin-profile__controls">
      <HigField label="Origin profile evidence">
        <select value={profile.scope} disabled={busy} onChange={event => onScopeChange(event.target.value === "target" || event.target.value === "all" ? event.target.value : Number(event.target.value) as MonthlyOriginScope)}>
          <option value="target">Same as profile target ({profile.target.targetMonthExpectedDrawCount}D)</option>
          <option value="all">All completed month lengths</option>
          {[12, 13, 14].map(length => <option key={length} value={length}>{length}D months</option>)}
        </select>
      </HigField>
      <HigField label="Profile measure">
        <select value={view} onChange={event => setView(event.target.value as typeof view)}>
          <option value="origins">Picked from buckets (8)</option>
          <option value="after">Bucket totals afterward (45)</option>
        </select>
      </HigField>
      <label className="monthly-origin-profile__check"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />Compare 13D / 14D</label>
    </div>
    {planning && onTargetModeChange && <MonthlyOriginTargetControls planning={planning} onChange={onTargetModeChange} busy={busy} />}
    <p>{(!planning || !onTargetModeChange || planning.error) && <strong>{planning?.error ? "Calendar reference" : "Profile target"}: {profile.target.targetDrawDate} · D{profile.target.targetDrawOrdinal}/{profile.target.targetMonthExpectedDrawCount}. </strong>}Evidence: {sourceMonths.length} completed months. WFMQYH does not trim this baseline.</p>
    <div className="monthly-origin-profile__table" tabIndex={0} role="region" aria-label="Monthly bucket origin averages">
      <table>
        <thead><tr><th scope="col">Draw</th><th scope="col">Length</th><th scope="col">Months</th>{ORIGIN_BUCKET_LABELS.map(label => <th scope="col" key={label}>{label}</th>)}<th scope="col">Most common observed origin mix</th></tr></thead>
        <tbody>{rows.map(row => <tr key={`${row.length}-${row.ordinal}`} className={row.ordinal === profile.target.targetDrawOrdinal ? "monthly-origin-profile__target" : undefined}>
          <th scope="row">D{row.ordinal}{row.ordinal === profile.target.targetDrawOrdinal ? " · next" : ""}</th>
          <td>{row.length === "all" ? "All" : `${row.length}D`}</td><td>{row.trials}{row.trials < 10 ? " · thin" : ""}</td>
          {(view === "origins" ? row.originMean : row.afterMean).map((value, bucket) => <td key={bucket}>
            <strong>{average(value)}</strong><small>{(view === "origins" ? row.originRange : row.afterRange)[bucket].join("–")}</small>
          </td>)}
          <td className="monthly-origin-profile__mix">{formatOriginMix(row.mixes[0].counts)}<small>{row.mixes[0].occurrences}/{row.trials}{row.mixes.filter(mix => mix.occurrences === row.mixes[0].occurrences).length > 1 ? " · tied" : ""}</small></td>
        </tr>)}</tbody>
      </table>
    </div>
    {!rows.length && <p role="status">No completed months match this view. No observations were invented.</p>}
    <p>Cells: average; observed minimum–maximum beneath. Origins total 8 and after-draw totals 45 before display rounding. Most common mix is one actual joint mix, not a set of separately calculated medians.</p>
    <div className="monthly-origin-profile__generation">
      <label className="monthly-origin-profile__check"><input type="checkbox" checked={enabled} disabled={busy} onChange={event => onEnabledChange(event.target.checked)} />Use profile mix in candidate generation</label>
      <strong>{enabled ? "On · exact 8-number bucket constraint" : "Off · inspection only"}</strong>
      {target ? <>
        <p>Whole-number mix for D{target.ordinal}: <strong>{formatOriginMix(target.recipe.counts)}</strong> · total 8.</p>
        <p>Nearest observed mix to the full-precision average; occurred in {target.recipe.occurrences}/{target.trials} comparable months{target.trials < 10 ? " · thin sample" : ""}.</p>
        <details><summary>Observed mixes at this target stage ({target.mixes.length})</summary><ul>{target.mixes.map(mix => <li key={mix.counts.join(",")}>{formatOriginMix(mix.counts)} — {mix.occurrences}/{target.trials}</li>)}</ul></details>
      </> : <p>No whole mix is available for this target and scope.</p>}
      <p>Standard, batch and RwR45 only. Existing inclusions, exclusions and active constraints still apply; conflicts block generation rather than silently changing the mix. Independent predictors are unchanged.</p>
      {enabled && generationError && <p role="alert" className="monthly-origin-profile__error">{generationError}</p>}
    </div>
    <details><summary>Evidence eligibility and decimal policy</summary>
      <p>Only valid real 6+2 draws on scheduled weekdays, from fully recorded completed calendar months before the target, qualify. The opening partial month and current unfinished month are excluded. Duplicate, conflicting and malformed results never create extra trials.</p>
      <p>For example, a D2 average of 6.26 Undrawn + 1.74 from 1x describes many draws, not fractional numbers in one game. A nearest observed recipe may be 6 + 2. No bucket is rounded on its own and the experiment never claims the recipe will occur.</p>
      <p>Excluded opening months: {profile.source.excludedOpeningMonths.join(", ") || "none"}. Incomplete/current months: {profile.source.incompleteMonths.join(", ") || "none"}. Ignored: {profile.source.invalidRows} invalid/conflicting, {profile.source.duplicateRows} duplicate, {profile.source.simulatedRows} simulated, {profile.source.futureRows} at/after target.</p>
      <p>Source months for the selected evidence: {sourceMonths.map(month => month.month).join(", ") || "none"}.</p>
      <p>13D and 14D comparison is descriptive. Small cohorts do not establish different draw mechanisms. Inspection controls and the generation scope are explicit; no evidence gate turns this experiment on automatically.</p>
    </details>
  </section>;
}
