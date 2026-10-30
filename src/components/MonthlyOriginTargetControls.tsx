import React from "react";
import { HigField } from "./shared/HigControls";
import type { MonthlyOriginPlanning, MonthlyOriginTargetMode } from "../lib/monthlyBucketOriginProfile";
import "./MonthlyOriginTargetControls.css";

interface Props {
  planning: MonthlyOriginPlanning;
  onChange: (mode: MonthlyOriginTargetMode) => void;
  busy?: boolean;
}

export default function MonthlyOriginTargetControls({ planning, onChange, busy = false }: Props) {
  const experiment = planning.mode === "afterHistory";
  return <div className="monthly-origin-target" role="group" aria-label="Monthly origin profile target">
    <HigField label="Profile target">
      <select aria-label="Monthly origin profile target mode" value={planning.mode} disabled={busy}
        onChange={event => onChange(event.target.value as MonthlyOriginTargetMode)}>
        <option value="calendar">Calendar next draw</option>
        <option value="afterHistory">After loaded history (experiment)</option>
      </select>
    </HigField>
    <div className="monthly-origin-target__status" role="status">
      <strong>{experiment ? "Configuration experiment" : "Calendar planning"}</strong>
      {!planning.error && <div>{planning.target.targetDrawDate} · D{planning.target.targetDrawOrdinal}/{planning.target.targetMonthExpectedDrawCount}</div>}
      {experiment && <div>Latest eligible loaded result: {planning.latestLoadedDrawDate ?? "none"}. Calendar target: {planning.calendarTarget.targetDrawDate}.</div>}
      {experiment && !planning.error && planning.target.targetDrawDate === planning.calendarTarget.targetDrawDate && <div>Both choices currently resolve to the same draw.</div>}
    </div>
    <p>Profile only. WFMQYH, other panel targets and the entry-close countdown do not change.</p>
    {experiment && <p>The profile uses recorded history before its target, without filling missing results. Tuning against an already-known result is retrospective testing, not proof of prediction accuracy. Earlier gaps within the target month and other active rules still block generation.</p>}
    {planning.error && <p role="alert">{planning.error}</p>}
  </div>;
}
