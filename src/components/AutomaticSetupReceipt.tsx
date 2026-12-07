import React, { useMemo, useState } from "react";
import type { AppPresetSnapshot } from "../lib/presets";
import type { PredictionCaptureRunSnapshot } from "../lib/predictionCapture";
import { setupReceiptRows, type SetupSaveTiming } from "../lib/automaticSetupReceipt";
import { EffectiveSettings } from "./shared/EffectiveSettings";
import { HigButton, HigField } from "./shared/HigControls";
import { GuardrailNote } from "./shared/GuardrailNote";
import "./AutomaticSetupReceipt.css";

export function AutomaticSetupReceipt({ snapshot, runs = [], savedAt, timing, label = "Automatic setup receipt" }: {
  snapshot?: AppPresetSnapshot;
  runs?: PredictionCaptureRunSnapshot[];
  savedAt?: string;
  timing?: SetupSaveTiming;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [showValues, setShowValues] = useState(false);
  const context = snapshot?.automaticSetupContext;
  const rows = useMemo(() => showValues && snapshot ? setupReceiptRows(snapshot) : [], [showValues, snapshot]);
  const filtered = rows.filter(row => `${row.path} ${row.value}`.toLowerCase().includes(query.toLowerCase()));
  return <details className="automatic-setup-receipt" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span className="windfall-section__disclosure-button" aria-hidden="true"><span className="windfall-section__disclosure-icon">▸</span></span><strong>{label}</strong><span>{snapshot ? context ? `${context.version} · ${Object.keys(snapshot).length} saved fields`
      : "Legacy snapshot · capture time not recorded" : "No entry-time setup recorded"}{runs.length ? ` · ${runs.length} matched run receipts` : ""}</span></summary>
    {open ? <div className="automatic-setup-receipt__body">
      {context ? <>
        <dl><dt>Setup captured</dt><dd>{new Date(context.capturedAt).toLocaleString()} · {context.source === "generation-start" ? "Generation-start context" : "Save/preset-time context; not generation provenance"}</dd>
          {savedAt ? <><dt>Entry first saved</dt><dd>{new Date(savedAt).toLocaleString()}</dd></> : null}
          <dt>Saved-entry timing</dt><dd>{timing ? `${timing.status === "before-entry-close" ? "Saved and last edited before entry close (local timestamps only)" : timing.status === "late-or-retrospective" ? "Late / retrospective; not pre-draw evidence" : "Unknown"} · first target ${timing.firstTargetDate ?? "unavailable"}` : "Not recorded; not reconstructed"}</dd>
          <dt>App planning context</dt><dd>{context.target.date} · D{context.target.ordinal}/{context.target.monthLength} (journal target is recorded separately)</dd>
          <dt>Model / settings ID</dt><dd>{context.modelVersion} · {context.settingsFingerprint} (change detection, not certification)</dd>
        </dl>
        <div className="automatic-setup-receipt__scope"><table><thead><tr><th>History source</th><th>Draws</th><th>First</th><th>Latest</th><th>Fingerprint</th></tr></thead><tbody>
          {context.history.map(scope => <tr key={scope.label}><td>{scope.label}</td><td>{scope.count}</td><td>{scope.firstDate ?? "None"}</td><td>{scope.lastDate ?? "None"}</td><td>{scope.fingerprint}</td></tr>)}
        </tbody></table></div>
        <details><summary>Coverage and integrity limits</summary><ul>{context.limitations.map(line => <li key={line}>{line}</li>)}</ul></details>
      </> : <p>Missing details are not reconstructed from today's settings. Older entries retain only what was originally recorded.</p>}
      {snapshot?.generationExecution ? <p>Recorded execution: {snapshot.generationExecution.mode} · Seed {snapshot.generationExecution.randomSeed ?? "not recorded (unseeded run)"}. Candidate sampling is random; <GuardrailNote>this receipt is not evidence of predictive advantage.</GuardrailNote></p> : null}
      {snapshot?.effectiveSettingsLedger ? <EffectiveSettings ledger={snapshot.effectiveSettingsLedger} status="Frozen configured values. RwR45 bypasses standard evidence weights and separate quotas; recorded execution takes precedence." /> : null}
      {snapshot ? <>
        <div className="automatic-setup-receipt__actions">
          <HigButton size="compact" variant="secondary" aria-expanded={showValues} onClick={() => setShowValues(value => !value)}>{showValues ? "Hide saved values" : "Inspect all saved values"}</HigButton>
          <HigButton size="compact" variant="secondary" onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
            const anchor = document.createElement("a"); anchor.href = url; anchor.download = "windfall-setup-receipt.json"; anchor.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Export receipt JSON</HigButton>
        </div>
        {showValues ? <>
          <HigField label="Find saved setting"><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></HigField>
          <div className="automatic-setup-receipt__values"><table><thead><tr><th>Saved setting</th><th>Recorded value</th></tr></thead><tbody>
            {filtered.map(row => <tr key={row.path}><th scope="row">{row.path}</th><td>{row.value}</td></tr>)}
          </tbody></table>{!filtered.length ? <p>No matching saved settings.</p> : null}</div>
        </> : null}
      </> : null}
      {runs.map(run => <AutomaticSetupReceipt key={run.id} snapshot={run.setupSnapshot} label={`${run.action} run · ${run.capturedAt}`} />)}
      {runs.length ? <p>Matched run receipts belong to the original recorded outputs. Multiple matches are preserved; none is silently chosen as the true origin. Unmatched pasted games have unknown generation settings.</p> : null}
    </div> : null}
  </details>;
}
