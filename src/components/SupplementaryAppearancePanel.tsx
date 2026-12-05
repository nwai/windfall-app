import React, { useId, useMemo, useState } from "react";
import type { Draw } from "../types";
import { analyzeSupplementaryAppearances, type SupplementaryAppearanceRow, type SupplementaryAppearanceScope } from "../lib/supplementaryAppearances";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import SupplementaryRoleAudit from "./SupplementaryRoleAudit";
import "./SupplementaryAppearancePanel.css";

interface Props {
  history: readonly Draw[];
  windowHistory: readonly Draw[];
  windowLabel: string;
  auditReviewRequest?: number;
  /** Numbers currently barred from the two supplementary slots only. */
  suppExcludedNumbers?: readonly number[];
  /** Omit to render the tables read-only, with no supp-exclusion control. */
  onToggleSuppExcluded?: (value: number) => void;
}

type SortKey = "rank" | "number" | "count" | "drawShare" | "latestDate";
const columns: { key: SortKey; label: string }[] = [
  { key: "rank", label: "Rank" }, { key: "number", label: "Number" },
  { key: "count", label: "Supps" }, { key: "drawShare", label: "Draw share" },
  { key: "latestDate", label: "Latest" },
];
const dateLabel = (date: string | null) => date ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(2, 4)}` : "-";
const monthLabel = (month: string) => new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" })
  .format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));
const shareLabel = (share: number | null) => share == null ? "-" : `${Number((share * 100).toFixed(1))}%`;

function RankingTable({ title, detail, scope, showZero, suppExcluded, onToggleSuppExcluded }: {
  title: string; detail: string; scope: SupplementaryAppearanceScope; showZero: boolean;
  suppExcluded?: readonly number[]; onToggleSuppExcluded?: (value: number) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: "rank", ascending: true });
  const [expandedNumbers, setExpandedNumbers] = useState<number[]>([]);
  const detailId = useId();
  const rows = useMemo(() => scope.rows.filter(row => showZero || row.count > 0).sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    if (left == null || right == null) return left == null && right == null ? a.number - b.number : left == null ? 1 : -1;
    const comparison = typeof left === "string" ? left.localeCompare(String(right)) : left - Number(right);
    return (sort.ascending ? comparison : -comparison) || a.number - b.number;
  }), [scope, showZero, sort]);
  const excludedSet = useMemo(() => new Set(suppExcluded ?? []), [suppExcluded]);
  const offersExclusion = typeof onToggleSuppExcluded === "function";
  const changeSort = (key: SortKey) => setSort(current => ({
    key, ascending: current.key === key ? !current.ascending : key === "number" || key === "rank",
  }));
  return <section className="supp-appearance-card" aria-label={`${title} supplementary rankings`}>
    <header>
      <h3>{title}</h3>
      <p>{detail}</p>
      <p><strong>{scope.draws} real draw{scope.draws === 1 ? "" : "s"}</strong> · {scope.appearances} supplementary appearances</p>
      <p>{scope.draws ? `${dateLabel(scope.firstDate)} to ${dateLabel(scope.lastDate)}` : "No qualifying draws in this scope"}</p>
    </header>
    <div className="supp-appearance-scroll" tabIndex={0} role="region" aria-label={`${title} ranking table, scrollable`}>
      <table aria-label={`${title} supplementary appearances`}>
        <thead><tr>{offersExclusion && <th scope="col" className="supp-appearance-bar-head">
          Bar as supp
          <InfoHelp label="About barring a number from supplementary slots">
            Barring a number keeps it out of the two supplementary slots of generated candidates
            while leaving it fully available to the six you play. It is your choice and the app
            attaches no claim to it: a number is drawn as a supplementary with chance 2 in 45 in
            every draw, whatever it did earlier in the month, so a high count this month does not
            make it less likely next time. Barring saves checking generated rows against this table
            by hand, and lets you try the idea deliberately rather than by eye.
          </InfoHelp>
        </th>}{columns.map(({ key, label }) => <th key={key} scope="col"
          aria-sort={sort.key === key ? sort.ascending ? "ascending" : "descending" : "none"}>
          <HigButton size="compact" variant="quiet" className="windfall-table-sort-button"
            aria-label={`Sort ${title} by ${label}`} onClick={() => changeSort(key)}>
            {label}<span aria-hidden="true">{sort.key === key ? sort.ascending ? " ↑" : " ↓" : " ↕"}</span>
          </HigButton>
        </th>)}</tr></thead>
        <tbody>{rows.map((row: SupplementaryAppearanceRow) => {
          const expanded = expandedNumbers.includes(row.number);
          const latestCompanion = row.occurrences[0]?.companion;
          const numberLabel = <><span className="supp-appearance-number">{row.number}</span>{latestCompanion != null && <span className="supp-appearance-companion"> ({latestCompanion})</span>}</>;
          const barred = excludedSet.has(row.number);
          return <React.Fragment key={row.number}><tr data-number={row.number} data-supp-barred={barred ? "true" : undefined}>
          {offersExclusion && <td className="supp-appearance-bar-cell">
            <label className="supp-appearance-bar">
              <input
                type="checkbox"
                checked={barred}
                aria-label={`Bar number ${row.number} from supplementary slots. ${row.count} supplementary appearance${row.count === 1 ? "" : "s"} in ${title}. Your choice; it carries no claim about what is drawn next.`}
                onChange={() => onToggleSuppExcluded?.(row.number)}
              />
              <span aria-hidden="true">{barred ? "barred" : "allow"}</span>
            </label>
          </td>}
          <td>{row.rank ?? "-"}</td>
          <th scope="row">{row.count ? <HigButton variant="quiet" size="compact" className="supp-appearance-number-button"
            aria-label={`Number ${row.number}: ${row.count} supplementary appearances in ${title}; latest other supp ${latestCompanion}. ${expanded ? "Hide" : "Show"} draw pairings`}
            aria-expanded={expanded} aria-controls={`${detailId}-${row.number}`}
            onClick={() => setExpandedNumbers(current => current.includes(row.number) ? current.filter(number => number !== row.number) : [...current, row.number])}>
            <span className="supp-appearance-disclosure" aria-hidden="true">{expanded ? "▾" : "▸"}</span>{numberLabel}
          </HigButton> : numberLabel}</th>
          <td>{row.count}</td><td>{shareLabel(row.drawShare)}</td>
          <td>{row.latestDate ? <time dateTime={row.latestDate}>{dateLabel(row.latestDate)}</time> : "-"}</td>
        </tr>{expanded && row.count > 0 && <tr className="supp-appearance-detail-row"><td colSpan={offersExclusion ? 6 : 5}>
          <div id={`${detailId}-${row.number}`} className="supp-appearance-pairings" role="region" tabIndex={0} aria-label={`${title} draw pairings for number ${row.number}`}>
            <p><strong>Number <span className="supp-appearance-number">{row.number}</span></strong> · {row.count} supplementary appearance{row.count === 1 ? "" : "s"} · newest first</p>
            <dl>{row.occurrences.map(occurrence => <div key={occurrence.date}>
              <dt><time dateTime={occurrence.date}>{dateLabel(occurrence.date)}</time></dt>
              <dd><span className="supp-appearance-number">{row.number}</span><span className="supp-appearance-companion"> ({occurrence.companion})</span></dd>
            </div>)}</dl>
          </div>
        </td></tr>}</React.Fragment>;
        })}</tbody>
      </table>
      {!rows.length && <p className="supp-appearance-empty">{scope.draws ? "No supplementary appearances to display." : "No real supplementary results available."}</p>}
    </div>
    <p className="supp-appearance-row-count">{rows.length} of 45 numbers shown</p>
  </section>;
}

export default function SupplementaryAppearancePanel({
  history, windowHistory, windowLabel, auditReviewRequest = 0, suppExcludedNumbers, onToggleSuppExcluded,
}: Props) {
  const evidence = useMemo(() => analyzeSupplementaryAppearances(history, windowHistory), [history, windowHistory]);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [showZero, setShowZero] = useState(false);
  const month = evidence.months.find(row => row.month === selectedMonth) ?? evidence.months[0];
  const warnings = [
    ...evidence.warnings.map(warning => `All history: ${warning}`),
    ...evidence.windowWarnings.map(warning => `WFMQYH: ${warning}`),
  ];
  return <div className="supp-appearance-panel">
    <div className="supp-appearance-controls">
      <HigField label="Month to inspect (local)" id="supp-appearance-month">
        <select value={month?.month ?? ""} disabled={!evidence.months.length} onChange={event => setSelectedMonth(event.target.value)}>
          {!evidence.months.length && <option value="">No recorded months</option>}
          {evidence.months.map(row => <option key={row.month} value={row.month}>{monthLabel(row.month)}</option>)}
        </select>
      </HigField>
      <label className="supp-appearance-zero"><input type="checkbox" checked={showZero} onChange={event => setShowZero(event.target.checked)} />Show zero-count numbers</label>
      <InfoHelp label="How supplementary rankings are counted">
        Each table ranks independently using only its own draws. Only the two supplementary positions count.
        Equal counts share a rank: two numbers tied at rank 1 occupy two places, so the next rank is 3 (1, 1, 3).
        Number order breaks display ties only. Red identifies the listed number, not a main-number role or warning.
        The grey bracketed number is the other supplementary number from the Latest appearance. Open a Number for all dated pairings.
        Zero-count numbers are unranked. Draw share is the proportion of qualifying draws containing that number as a supp, not a forecast.
        Shares total 200% because each draw has two supplementary numbers.
      </InfoHelp>
    </div>
    <p className="supp-appearance-note">Each table ranks independently. Ties share ranks (1, 1, 3), which explains the gaps; zero counts are unranked.
      {" "}Grey brackets show the other supp from the Latest appearance; open a Number for every dated pairing. Latest sorts newest/oldest.</p>
    <p className="supp-appearance-note">Supplementary appearances only, including the red numbers. Historical description, not a next-draw prediction. No effect on generation or Auto supps.</p>
    <div className="supp-appearance-grid">
      <RankingTable title="All History" detail="All eligible recorded draws, including the opening partial month" scope={evidence.allHistory} showZero={showZero} />
      <RankingTable title="WFMQYH" detail={windowLabel} scope={evidence.window} showZero={showZero} />
      <RankingTable title="Selected Month" detail={month ? monthLabel(month.month) : "No recorded month"} scope={month ?? evidence.allHistory} showZero={showZero}
        suppExcluded={suppExcludedNumbers} onToggleSuppExcluded={onToggleSuppExcluded} />
    </div>
    <p className="supp-appearance-note">Source check: {evidence.allHistory.draws}/{evidence.loadedRows} loaded rows qualify for All History; {evidence.window.draws}/{evidence.windowRows} for WFMQYH. Months use recorded results only, including incomplete months; no missing draws are filled.</p>
    {!!warnings.length && <details className="supp-appearance-quality"><summary>Excluded history rows ({warnings.length} notices)</summary>
      <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
    </details>}
    <SupplementaryRoleAudit history={history} windowHistory={windowHistory} windowLabel={windowLabel} month={month?.month ?? ""} reviewRequest={auditReviewRequest} />
  </div>;
}
