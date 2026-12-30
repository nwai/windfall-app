import React from "react";
import { HigField, InfoHelp } from "../shared/HigControls";
import {
  neighbourProfileScopeLabel,
  type NeighbourProfileCountScope,
  type NeighbourProfileQuotaPlan,
} from "../../lib/latestNeighbourProfileQuotas";
import "./NeighbourProfileDistributionPanel.css";

export interface NeighbourProfileDistributionPanelProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  /** "none" means no counting basis has been chosen, so matching stays inert. */
  countScope: NeighbourProfileCountScope | "none";
  onCountScopeChange: (scope: NeighbourProfileCountScope | "none") => void;
  /** Null when the rule is off or no latest real draw is usable. */
  plan: NeighbourProfileQuotaPlan | null;
  requested: number;
  busy?: boolean;
  disabledReason?: string | null;
}

const ROWS_SHOWN = 12;

export default function NeighbourProfileDistributionPanel(props: NeighbourProfileDistributionPanelProps) {
  const { plan } = props;
  const rows = plan?.distribution.rows ?? [];
  const shown = rows.slice(0, ROWS_SHOWN);
  const hidden = rows.length - shown.length;
  const allocated = Object.values(plan?.quotas ?? {}).reduce((sum, quota) => sum + quota, 0);

  return (
    <div className="neighbour-profile-distribution" id="windfall-neighbour-profile-distribution">
      <div className="neighbour-profile-distribution__controls">
        <label className="neighbour-profile-distribution__toggle">
          <input
            type="checkbox"
            checked={props.enabled}
            disabled={props.busy || !!props.disabledReason}
            onChange={(event) => props.onEnabledChange(event.target.checked)}
          />
          Match observed ±1/±2 profiles
          <InfoHelp label="About matching observed neighbour profiles">
            Counts how often each joint ±1/±2 profile followed the previous draw across the selected
            history, then splits the requested candidates between those profiles in the same
            proportions, the way odd/even ratio quotas do. Only profiles that actually occurred get
            a share; an unobserved profile gets none rather than a smoothed estimate.
            A profile the current pool cannot build is dropped and named instead of quietly
            reducing the count. This is a construction choice. An observed share is how often a
            profile has happened, not the chance it happens next, and matching it does not improve
            any prize division's odds.
          </InfoHelp>
        </label>
        <HigField label="Counted over">
          <select
            aria-label="Neighbour profile scope"
            value={props.countScope}
            disabled={props.busy || !props.enabled}
            onChange={(event) => props.onCountScopeChange(event.target.value as NeighbourProfileCountScope | "none")}
          >
            <option value="none">None</option>
            <option value="mains">The six played numbers</option>
            <option value="all8">All eight numbers</option>
          </select>
        </HigField>
      </div>

      {props.disabledReason && <div role="status" className="neighbour-profile-distribution__note">{props.disabledReason}</div>}

      {props.enabled && !props.disabledReason && props.countScope === "none" && (
        <div role="status" className="neighbour-profile-distribution__note">
          Counted over is None, so nothing is matched and generation is not shaped by this.
          Choose the six played numbers, or all eight, to start matching.
        </div>
      )}

      {props.enabled && !props.disabledReason && props.countScope !== "none" && (plan
        ? <>
          <div role="status" className="neighbour-profile-distribution__summary">
            {plan.distribution.transitions} draw transitions · {rows.length} observed profile{rows.length === 1 ? "" : "s"} ·
            allocated {allocated} of {props.requested} over {neighbourProfileScopeLabel(plan.countScope)}
            {plan.droppedProfiles.size > 0 ? ` · ${plan.droppedProfiles.size} unreachable from the current pool` : ""}
          </div>
          {rows.length === 0 && <div role="alert" className="neighbour-profile-distribution__note">
            No complete draw transition in the selected history, so there is no observed distribution to match.
          </div>}
          {rows.length > 0 && <table className="neighbour-profile-distribution__table">
            <caption>Observed joint neighbour profiles, and the candidates allocated to each</caption>
            <thead>
              <tr><th scope="col">±1</th><th scope="col">±2</th><th scope="col">Draws</th><th scope="col">Share</th><th scope="col">Allocated</th></tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const quota = plan.quotas[row.profile] ?? 0;
                const dropped = plan.droppedProfiles.get(row.profile);
                return (
                  <tr key={row.profile} className={dropped ? "neighbour-profile-distribution__row--dropped" : undefined}>
                    <td>{row.pm1}</td>
                    <td>{row.pm2}</td>
                    <td>{row.observed}</td>
                    <td>{row.percent.toFixed(1)}%</td>
                    <td>{dropped ? <span title={dropped}>not reachable</span> : quota}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>}
          {hidden > 0 && <div className="neighbour-profile-distribution__note">
            {hidden} rarer profile{hidden === 1 ? "" : "s"} not shown. {rows.length} in total share the allocation.
          </div>}
          {plan.unallocated > 0 && <div role="alert" className="neighbour-profile-distribution__note">
            {plan.unallocated} of {props.requested} could not be allocated to any observed, reachable profile. The run will report
            the shortfall rather than fill it from a profile the history did not produce.
          </div>}
          {plan.distribution.skipped > 0 && <div className="neighbour-profile-distribution__note">
            {plan.distribution.skipped} draw pair{plan.distribution.skipped === 1 ? "" : "s"} skipped for an incomplete set of numbers.
          </div>}
        </>
        : <div role="status" className="neighbour-profile-distribution__note">
          No usable latest real draw, so no neighbour cloud can be built and the distribution cannot be applied.
        </div>)}
    </div>
  );
}
