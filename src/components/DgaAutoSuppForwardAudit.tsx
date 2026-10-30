import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Draw } from "../types";
import { buildPlanningDrawContext } from "../lib/planningDrawContext";
import { predictorCloseLabel } from "../lib/predictorAuditTiming";
import { buildDgaAutoSuppCurrentComparison, type DgaAutoSuppAuditModel } from "../lib/dgaAutoSuppLearningAudit";
import { auditAutoSuppForwardSnapshots, AUTO_SUPP_FORWARD_UPDATED, buildAutoSuppForwardSnapshot, loadAutoSuppForwardSnapshots,
  mergeAutoSuppForwardSnapshots, parseAutoSuppForwardBackup, saveAutoSuppForwardSnapshots, serializeAutoSuppForwardBackup, type AutoSuppForwardSnapshot } from "../lib/dgaAutoSuppForwardAudit";
import { HigButton, InfoHelp } from "./shared/HigControls";
import "./DgaAutoSuppForwardAudit.css";

const MODELS: DgaAutoSuppAuditModel[] = ["champion","role-rate","pair-blend"];
const labels = {champion:"Current", "role-rate":"Role-rate", "pair-blend":"Pair blend"};
const fixed = (number: number|null) => number === null ? "Unavailable" : number.toFixed(2);
interface Props { history: Draw[]; activeHistory: Draw[]; comparison: ReturnType<typeof buildDgaAutoSuppCurrentComparison> }

export function DgaAutoSuppForwardAudit({history,activeHistory,comparison}: Props) {
  const [snapshots,setSnapshots] = useState<AutoSuppForwardSnapshot[]>([]), [storageError,setStorageError] = useState("");
  const [reviewed,setReviewed] = useState(false), [message,setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(()=> {
    const refresh = () => { try { setSnapshots(loadAutoSuppForwardSnapshots()); setStorageError(""); } catch(error) { setStorageError(error instanceof Error ? error.message : "Audit storage unavailable."); } };
    refresh(); window.addEventListener("storage",refresh); window.addEventListener(AUTO_SUPP_FORWARD_UPDATED,refresh);
    return ()=> { window.removeEventListener("storage",refresh); window.removeEventListener(AUTO_SUPP_FORWARD_UPDATED,refresh); };
  },[]);
  const selectionKey = JSON.stringify([comparison.selectedNumbers,comparison.activeFingerprint,comparison.fullFingerprint]);
  useEffect(()=>setReviewed(false),[selectionKey]);
  const audit = useMemo(()=>auditAutoSuppForwardSnapshots(snapshots,history),[snapshots,history]);
  const latest = comparison.fullHistory[comparison.fullHistory.length-1];
  const target = latest ? buildPlanningDrawContext(comparison.fullHistory,{now:latest.date}).targetDrawDate : null;
  const ready = comparison.scopeValid && comparison.pairs.length===3 && comparison.selectedNumbers.length===8;
  const alreadyFrozen = snapshots.some(snapshot=>snapshot.targetDate===target && snapshot.sourceFingerprint===comparison.fullFingerprint
    && snapshot.activeFingerprint===comparison.activeFingerprint && snapshot.selectedNumbers.join(",")===comparison.selectedNumbers.join(","));
  const freeze = () => {
    try {
      const snapshot = buildAutoSuppForwardSnapshot(history,activeHistory,comparison.selectedNumbers,new Date().toISOString(),reviewed);
      const merged = mergeAutoSuppForwardSnapshots(loadAutoSuppForwardSnapshots(),[snapshot]);
      saveAutoSuppForwardSnapshots(merged.snapshots); setReviewed(false); setMessage(`Frozen for ${snapshot.targetDate}. All four pairs are saved unchanged, including the versioned TSR-1 extension; no game was purchased or added to generation.`);
    } catch(error) { setMessage(error instanceof Error ? error.message : "Snapshot could not be saved. Existing audit unchanged."); }
  };
  return <section className="windfall-auto-supp-forward" aria-labelledby="auto-supp-forward-title">
    <h4 id="auto-supp-forward-title">Frozen forward audit · unplayed</h4>
    <p>Store all four pairs before the real draw, then check them against its official result. New receipts include a separate TSR-1 extension; old three-method receipts are never backfilled. No automatic adoption or training from these voluntary selections.</p>
    {target ? <p>Immediate unrecorded target: <strong>{target}</strong> · entry close <strong>{predictorCloseLabel(target)}</strong> (Melbourne).</p> : null}
    <div className="windfall-auto-supp-forward__actions">
      <label><input type="checkbox" checked={reviewed} disabled={!ready || alreadyFrozen || !!storageError} onChange={event=>setReviewed(event.target.checked)} />Reviewed all four pairs</label>
      <HigButton onClick={freeze} disabled={!ready || !reviewed || alreadyFrozen || !!storageError}>{alreadyFrozen ? "Snapshot frozen" : "Freeze audit snapshot"}</HigButton>
      <InfoHelp label="About frozen Auto supp audit">Freezing records your eight numbers, the original three proposed pairs plus a versioned TSR-1 pair, exact WFMQYH dates, source fingerprints and local review time. It is allowed only before official entry close. The earliest verified snapshot per target is counted, not the best-looking later one. Legacy receipts without TSR-1 remain valid and never receive a reconstructed pair. Zero true supps among your eight means no role-assignment opportunity. Uniform assignment would average one quarter of the available true supps. These voluntary, locally timestamped records are not independently attested, calibrated forecasts, or training data.</InfoHelp>
    </div>
    <div className="windfall-auto-supp-forward__actions">
      <HigButton disabled={!snapshots.length || !!storageError} onClick={()=> {
        try {
          const url=URL.createObjectURL(new Blob([serializeAutoSuppForwardBackup(snapshots)],{type:"application/json"}));
          const link=document.createElement("a"); link.href=url; link.download="windfall-auto-supp-forward-v2.json"; link.click();
          window.setTimeout(()=>URL.revokeObjectURL(url),1000); setMessage("Audit backup prepared. It contains frozen suggestions, not simulated results.");
        } catch { setMessage("Could not export the audit. Existing records are unchanged."); }
      }}>Export audit JSON</HigButton>
      <HigButton disabled={!!storageError} onClick={()=>fileRef.current?.click()}>Import audit JSON</HigButton>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden aria-label="Import Auto supp forward-audit JSON" onChange={async event=> {
        const input=event.currentTarget, file=input.files?.[0]; if (!file) return;
        try {
          const parsed=parseAutoSuppForwardBackup(await file.text()), merged=mergeAutoSuppForwardSnapshots(loadAutoSuppForwardSnapshots(),parsed.snapshots);
          saveAutoSuppForwardSnapshots(merged.snapshots);
          setMessage(`Imported ${merged.added}; rejected ${parsed.rejected} invalid/duplicate records; ${merged.conflicts} conflicting identities kept unchanged.`);
        } catch(error) { setMessage(error instanceof Error ? error.message : "Import failed. Existing records unchanged."); }
        input.value="";
      }} />
    </div>
    <p className="windfall-auto-supp-forward__fine">Stored only for this browser address. Export before changing hostname, port or browser profile. No old snapshots are silently removed. Scores come only from subsequently loaded real results; a changed source or unverifiable receipt is excluded.</p>
    {storageError ? <p role="alert">{storageError}</p> : null}
    {message ? <p role="status">{message}</p> : null}
    {!snapshots.length ? <p>No forward snapshots saved yet.</p> : <>
      <p>{snapshots.length} frozen snapshot{snapshots.length === 1 ? "" : "s"} · {audit.targets} distinct scored target{audit.targets === 1 ? "" : "s"} counted. Scope groups are descriptive and never pooled into an adoption verdict.</p>
      {audit.groups.length ? <div className="windfall-auto-supp-forward__table"><table><thead><tr><th>Fixed protocol scope</th><th>Targets</th><th>Role opportunities</th>{MODELS.map(model=><th key={model}>{labels[model]} mean hits</th>)}<th>Uniform reference</th></tr></thead><tbody>
        {audit.groups.map(group=><tr key={group.key}><th scope="row">{group.key}</th><td>{group.targets}</td><td>{group.opportunities} · {group.noOpportunity} with no true supps available</td>{MODELS.map(model=><td key={model}>{fixed(group.means[model])}</td>)}<td>{fixed(group.expectedRandomHits)}</td></tr>)}
      </tbody></table></div> : null}
      {audit.groups.some(group=>group.tempered.targets>0) ? <div className="windfall-auto-supp-forward__table"><table><thead><tr><th>TSR-1 captured scope only</th><th>Targets / opportunities</th><th>Current on same targets</th><th>Tempered mean hits</th><th>Matched uniform reference</th></tr></thead><tbody>
        {audit.groups.filter(group=>group.tempered.targets>0).map(group=><tr key={group.key}><th scope="row">{group.key}</th><td>{group.tempered.targets} / {group.tempered.opportunities}</td><td>{fixed(group.tempered.matchedCurrentMean)}</td><td>{fixed(group.tempered.meanHits)}</td><td>{fixed(group.tempered.expectedRandomHits)}</td></tr>)}
      </tbody></table></div> : null}
      <p className="windfall-auto-supp-forward__fine">Means use only counted targets with at least one true supp among the saved eight. Their exact uniform reference is available supps ÷ 4, not always 0.50. These results assess assignment conditional on your selection, not finding eight numbers.</p>
      <div className="windfall-auto-supp-forward__table"><table><thead><tr><th>Target / receipt</th><th>True supps in eight</th>{MODELS.map(model=><th key={model}>{labels[model]} pair / hits</th>)}<th>Tempered TSR-1 pair / hits</th><th>State</th></tr></thead><tbody>
        {audit.rows.map(row=><tr key={row.snapshot.id}><th scope="row">{row.snapshot.targetDate}<details><summary>Frozen receipt</summary><p>{row.snapshot.version} · {row.snapshot.frozenAt}</p><p>Selected: {row.snapshot.selectedNumbers.join(", ")}</p><p>WFMQYH: {row.snapshot.activeDates.join(", ") || "empty"}</p><p>Full source: {row.snapshot.sourceDrawCount} draws through {row.snapshot.cutoffDate}; {row.snapshot.sourceFingerprint}. Active: {row.snapshot.activeFingerprint}.</p></details></th>
          <td>{row.availableSupps === null ? "Pending" : `${row.availableSupps}/2 available`}</td>{MODELS.map(model=><td key={model}><strong className="windfall-auto-supp-forward__pair">{row.snapshot.pairs[model].join(", ")}</strong><br />{row.hits[model] === null ? "Pending" : `${row.hits[model]}/2 hits`}</td>)}
          <td>{row.snapshot.tempered ? <><strong className="windfall-auto-supp-forward__pair">{row.snapshot.tempered.pair.join(", ")}</strong><br />{row.temperedHits === null ? "Pending" : `${row.temperedHits}/2 hits`}</> : "Not captured · legacy receipt"}</td>
          <td>{row.status}{row.countsInAudit ? " · first verified snapshot" : row.availableSupps !== null && row.sourceMatches ? " · additional snapshot, descriptive only" : ""}</td></tr>)}
      </tbody></table></div>
    </>}
  </section>;
}
