import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Draw } from "../types";
import { buildSupplementaryRoleAudit, summarizeSupplementaryRoleAudit, SUPPLEMENTARY_ROLE_AUDIT_VERSION,
  SUPPLEMENTARY_ROLE_NEUTRAL as neutral, SUPPLEMENTARY_ROLE_POLICIES, SUPPLEMENTARY_ROLE_PROTOCOL as protocol,
  type SupplementaryRoleScope } from "../lib/supplementaryRoleAudit";
import InlineCollapsibleCard from "./shared/InlineCollapsibleCard";
import { HigField } from "./shared/HigControls";
import "./SupplementaryRoleAudit.css";

interface Props { history: readonly Draw[]; windowHistory: readonly Draw[]; windowLabel: string; month: string; reviewRequest?: number }
const decimal = (value: number | null) => value == null ? "-" : value.toFixed(2);
const percent = (value: number | null) => value == null ? "-" : `${(value * 100).toFixed(value > 0 && value < 0.01 ? 2 : 1)}%`;
const dateLabel = (date: string | null) => date ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(2, 4)}` : "-";
const numbers = (values: readonly number[], role = "probe") => values.length
  ? <span className={`supp-role-numbers supp-role-numbers--${role}`}>{values.join(" · ")}</span> : "-";

export default function SupplementaryRoleAudit({ history, windowHistory, windowLabel, month, reviewRequest = 0 }: Props) {
  const [expanded, setExpanded] = useState(reviewRequest > 0);
  const lastReviewRequest = useRef(0);
  useEffect(() => {
    if (reviewRequest <= lastReviewRequest.current) return;
    lastReviewRequest.current = reviewRequest;
    setExpanded(true);
    const target = document.getElementById("supplementary-role-audit");
    target?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    target?.focus({ preventScroll: true });
  }, [reviewRequest]);
  const [scope, setScope] = useState<SupplementaryRoleScope>("all");
  const audit = useMemo(() => expanded ? buildSupplementaryRoleAudit(history) : null, [expanded, history]);
  const view = useMemo(() => audit ? summarizeSupplementaryRoleAudit(audit, windowHistory, scope, month) : null, [audit, windowHistory, scope, month]);
  return <InlineCollapsibleCard id="supplementary-role-audit" title="Supplementary Recurrence & Role Audit"
    subtitle="Full 45-number field · real outcomes only · observe-only"
    collapsedSummary={`${SUPPLEMENTARY_ROLE_AUDIT_VERSION} · Tests recurrence, main/supp role switching and the cost of hypothetical exclusions. Closed audits do not run.`}
    expanded={expanded} onExpandedChange={setExpanded} collapsedLabel="Review" expandedLabel="Hide">
    {audit && view && <div className="supp-role-audit">
      <p className="supp-role-boundary"><strong>This is not the known-eight Auto supp test.</strong> Each fixed probe nominates two numbers from all 45 using only earlier results. The next recorded draw reveals whether they were supps, mains or absent. Nothing here excludes a number, changes Auto supps or influences generation.</p>
      <HigField id="supp-role-target-scope" label="Historical targets to score (local)" help="This chooses target outcomes, not training history. Each target always uses its full earlier real history; the Recent 13 probe has a fixed 13-draw lookback. Changing WFMQYH does not optimise these rules.">
        <select value={scope} onChange={event => setScope(event.target.value as SupplementaryRoleScope)}>
          <option value="all">All eligible real history</option><option value="window">Active WFMQYH targets</option>
          <option value="month" disabled={!month}>Selected month: {month || "none"}</option>
        </select>
      </HigField>
      <p className="supp-role-scope">{scope === "all" ? "All real history, including the opening partial month" : scope === "window" ? `Actual WFMQYH targets: ${windowLabel}` : `Target month ${month}`}.
        {" "}{view.targets.length} tested draws · {dateLabel(view.firstTarget)} to {dateLabel(view.lastTarget)} · {view.skipped} selected draws lack the required continuous warm-up.
        {" "}{audit.draws.length}/{audit.loadedRows} source rows qualify · {audit.gaps} recorded schedule gaps. No missing draw is invented.</p>

      <section aria-label="Full-field exact neutral references">
        <h4>Exact neutral references</h4>
        <p>For a two-number probe from 45: <strong>{percent(neutral.anySupp)}</strong> at least one supp; <strong>{percent(neutral.exactPair)}</strong> both supps (1/990);
          {" "}<strong>{percent(neutral.anyMainBlocked)}</strong> at least one winning main would be blocked if the probe were excluded.
          {" "}These are combinatorial expectations, not simulated results. The known-eight test instead uses 1/28.</p>
      </section>

      <section aria-labelledby="supp-role-comparison-title">
        <h4 id="supp-role-comparison-title">Five fixed probes: supp benefit and main-number cost</h4>
        <p>“Mains lost” is a counterfactual: what would have been removed from the 45-number pool if the two probe numbers had been excluded. It is not the result of a played six-number line. A supp hit alone does not establish useful exclusions.</p>
        <div className="supp-role-scroll" tabIndex={0} role="region" aria-label="Full-field supplementary probe results, scrollable">
          <table aria-label="Full-field supplementary probe results"><thead><tr>
            <th scope="col">Fixed probe</th><th scope="col">Targets</th><th scope="col">Supps found<br />avg / draw</th><th scope="col">Any supp</th><th scope="col">Both supps</th>
            <th scope="col">Mains lost<br />avg / draw</th><th scope="col">Any main lost</th><th scope="col">Supp, no main loss</th><th scope="col">Evidence</th>
          </tr></thead><tbody>{view.summaries.map(row => <tr key={row.id}>
            <th scope="row">{row.label}<small>{row.abstained} abstained</small></th><td>{row.trials}</td><td>{decimal(row.meanSuppHits)}<small>{row.totalSuppHits} hit{row.totalSuppHits === 1 ? "" : "s"}</small></td>
            <td>{percent(row.anySuppRate)}</td><td>{percent(row.exactPairRate)}</td><td>{decimal(row.meanMainsBlocked)}<small>{row.totalMainsBlocked} main{row.totalMainsBlocked === 1 ? "" : "s"}</small></td>
            <td>{percent(row.anyMainBlockedRate)}</td><td>{percent(row.safeSuppRate)}</td><td className="supp-role-verdict">{row.status}</td>
          </tr>)}<tr className="supp-role-reference"><th scope="row">Exact neutral reference<small>Mathematics, not observed targets</small></th><td>-</td>
            <td>{decimal(neutral.meanSuppHits)}</td><td>{percent(neutral.anySupp)}</td><td>{percent(neutral.exactPair)}</td>
            <td>{decimal(neutral.meanMainsBlocked)}</td><td>{percent(neutral.anyMainBlocked)}</td><td>{percent(neutral.safeSupp)}</td><td>Not a forecast</td>
          </tr></tbody></table>
        </div>
        <p>All five probes are related supplementary-history experiments, not five independent signals. No method is selected as a winner. A screen can clear only for the fixed All History protocol, with both stronger supp results and lower main loss beyond conservative bounds. Wide bounds can leave even favourable counts unconfirmed; not clearing does not prove there is no effect. WFMQYH/month slices are exploratory only.</p>
      </section>

      <section aria-labelledby="supp-role-gap-title"><h4 id="supp-role-gap-title">After a supplementary appearance: what role came next?</h4>
        <p>Before each tested draw, group all 45 numbers by draws since their last supp appearance, then count the actual next roles. “Not seen” is censored by the available continuous record, not “never appeared”. These are number/draw opportunities, not independent trials. No gap is a due date.</p>
        <div className="supp-role-scroll" tabIndex={0} role="region" aria-label="Supplementary gap role outcomes, scrollable">
          <table aria-label="Supplementary gap role outcomes"><thead><tr><th scope="col">Prior supp gap</th><th scope="col">Target draws</th><th scope="col">Opportunities</th><th scope="col">Main next</th><th scope="col">Supp next</th><th scope="col">Absent next</th><th scope="col">Observed supp share</th></tr></thead>
            <tbody>{view.gapRows.map(row => <tr key={row.label}><th scope="row">{row.label}{row.targetDraws < 30 && <small>Thin draw sample</small>}</th><td>{row.targetDraws}</td><td>{row.opportunities}</td><td>{row.main}</td><td>{row.supp}</td><td>{row.absent}</td><td>{percent(row.opportunities ? row.supp / row.opportunities : null)}</td></tr>)}</tbody></table>
        </div><p>Neutral per-number roles: main {percent(6 / 45)} · supp {percent(2 / 45)} · absent {percent(37 / 45)}. Observed shares are historical descriptions, not calibrated probabilities.</p>
      </section>

      <section aria-labelledby="supp-role-ordinal-title"><h4 id="supp-role-ordinal-title">Previous supp pair by monthly draw position</h4>
        <p>This isolates the Previous supplementary pair probe. D1 includes the prior month's last draw when the recorded schedule is continuous. Small ordinal groups are not promoted into rules.</p>
        <div className="supp-role-scroll" tabIndex={0} role="region" aria-label="Supplementary recurrence by monthly ordinal, scrollable">
          <table aria-label="Supplementary recurrence by monthly ordinal"><thead><tr><th scope="col">Target position</th><th scope="col">Draws</th><th scope="col">0 supp</th><th scope="col">1 supp</th><th scope="col">2 supp</th><th scope="col">Avg supp hits</th><th scope="col">Avg mains lost</th></tr></thead>
            <tbody>{view.ordinals.map(row => <tr key={row.ordinal}><th scope="row">D{row.ordinal}{row.trials < 30 && <small>Thin sample</small>}</th><td>{row.trials}</td><td>{row.zeroSupp}</td><td>{row.oneSupp}</td><td>{row.twoSupp}</td><td>{decimal(row.meanSupp)}</td><td>{decimal(row.meanMains)}</td></tr>)}</tbody></table>
        </div>
      </section>

      <section aria-labelledby="supp-role-current-title"><h4 id="supp-role-current-title">Current audit-only probe pairs</h4>
        <p>Loaded-history cutoff: <strong>{dateLabel(audit.current.cutoff)}</strong>. Next scheduled unrecorded date after that cutoff: <strong>{dateLabel(audit.current.targetDate)}</strong>.
          {" "}This is history-relative, not a claim that the result is still unknown today. These pairs are reconstructed, not frozen prospective predictions, and are not exclusions.</p>
        {!audit.current.ready ? <p>{audit.current.reason}</p> : <ul className="supp-role-current">{audit.current.probes.map(probe => <li key={probe.policy}><strong>{SUPPLEMENTARY_ROLE_POLICIES.find(policy => policy.id === probe.policy)!.label}:</strong>{" "}{probe.pair ? numbers(probe.pair) : probe.unavailable}</li>)}</ul>}
      </section>

      <section aria-labelledby="supp-role-ledger-title"><h4 id="supp-role-ledger-title">Latest target audit rows</h4>
        <div className="supp-role-scroll" tabIndex={0} role="region" aria-label="Supplementary full-field target ledger, scrollable">
          <table aria-label="Supplementary full-field target ledger"><thead><tr><th scope="col">Target</th><th scope="col">Prior cutoff</th><th scope="col">Probe</th><th scope="col">Probe numbers</th><th scope="col">Supps found</th><th scope="col">Mains that would be lost</th><th scope="col">Neither role</th></tr></thead>
            <tbody>{view.targets.slice(-12).reverse().flatMap(target => target.outcomes.map(outcome => <tr key={`${target.date}-${outcome.policy}`}><th scope="row">{dateLabel(target.date)}<small>D{target.ordinal}/{target.monthLength}</small></th>
              <td>{dateLabel(target.cutoff)}</td><td>{SUPPLEMENTARY_ROLE_POLICIES.find(policy => policy.id === outcome.policy)!.label}</td><td>{outcome.pair ? numbers(outcome.pair) : outcome.unavailable}</td>
              <td>{outcome.pair ? numbers(outcome.suppHits, "supp") : "-"}</td><td>{outcome.pair ? numbers(outcome.mainsBlocked, "main") : "-"}</td><td>{outcome.pair ? numbers(outcome.absent, "absent") : "-"}</td></tr>))}</tbody></table>
        </div>
        {!view.targets.length && <p>No eligible real targets in this scope after the continuous warm-up. No fallback outcomes were supplied.</p>}
      </section>

      <details className="supp-role-method"><summary>Protocol, scope and evidence limits · {audit.version}</summary>
        <p>Source fingerprint {audit.fingerprint}. All eligible real draw-level history is included, including the opening partial month. Each replay target requires {protocol.warmup} consecutive scheduled prior draws. A gap resets that warm-up and gap tracking; invalid, simulated, duplicate, conflicting and off-schedule rows cannot bridge it. No future outcomes enter nominations. New real results update the same fixed replay; there is no automatic retuning.</p>
        <ul>{SUPPLEMENTARY_ROLE_POLICIES.map(policy => <li key={policy.id}><strong>{policy.label}:</strong> {policy.recipe}</li>)}</ul>
        <p>The All History screen needs at least {protocol.minTargets} targets across {protocol.minMonths} target months per probe. Bounded-score Hoeffding/Azuma intervals use range [0,2] and alpha = 0.05 / [10 × n × (n+1)] across five probes, two endpoints and repeated looks. The supp lower bound must exceed 4/45 and the main-loss upper bound must be below 12/45. This protects one fixed protocol/scope, not arbitrary window searches or subsequently invented probes. Historical reconstruction is exploratory, not untouched prospective confirmation or a calibrated forecast.</p>
        <ul>{view.summaries.map(row => <li key={row.id}>{row.label}: {row.trials} targets, {row.months} months; supp bound {row.suppBounds ? row.suppBounds.map(decimal).join(" to ") : "unavailable"}; main-loss bound {row.mainBounds ? row.mainBounds.map(decimal).join(" to ") : "unavailable"}.</li>)}</ul>
        <p>Ordinal and gap tables are descriptive subgroup checks only. Observations within a draw share the same outcome; no independent-number significance test is implied. “Historical screen cleared only” never activates generation, changes Auto supps or excludes numbers. Local selections, played games and known target numbers are not model inputs.</p>
        {[...audit.warnings, ...view.warnings].length > 0 && <ul>{[...audit.warnings, ...view.warnings].map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
      </details>
    </div>}
  </InlineCollapsibleCard>;
}
