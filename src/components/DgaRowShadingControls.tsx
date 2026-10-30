import React from "react";
import { dgaFrequencyColor, dgaRowFrequencyRank, type DgaFrequencyPreview, type DgaRowShadingMode } from "../lib/dgaRowFrequency";
import { HigField, InfoHelp } from "./shared/HigControls";
import "./DgaRowShadingControls.css";
import type { DgaDrawAxisColumn } from "../lib/dgaDrawAxis";

interface Props {
  mode: DgaRowShadingMode;
  onChange: (mode: DgaRowShadingMode) => void;
  activeColumns: number[];
  drawLabels: string[];
  drawDates?: string[];
  numberLabels: string[];
  activeCounts: number[];
  allCounts: number[];
  counts: number[];
  range: [number, number];
  scopeDraws: number;
  previewEnabled: boolean;
  onPreviewChange: (enabled: boolean) => void;
  preview: DgaFrequencyPreview;
  previewActive: boolean;
  previewAvailable: boolean;
  latestDraw?: DgaDrawAxisColumn;
}

export function DgaRowShadingControls({ mode, onChange, activeColumns, drawLabels, drawDates, numberLabels, activeCounts, allCounts, counts, range, scopeDraws, previewEnabled, onPreviewChange, preview, previewActive, previewAvailable, latestDraw }: Props) {
  const [inspect, setInspect] = React.useState(0);
  const previewDescriptionId = React.useId();
  const row = Math.min(inspect, Math.max(0, numberLabels.length - 1));
  const scopeIndices = mode === "all-history" ? drawLabels.map((_, index) => index) : activeColumns;
  const first = scopeIndices[0], last = scopeIndices[scopeIndices.length - 1];
  const rank = mode === "off" || scopeDraws === 0 ? null : dgaRowFrequencyRank(counts, row);
  const fraction = (hits: number | undefined, total: number) => total > 0 && hits !== undefined ? `${hits}/${total}` : "Unavailable";
  const scopeLabel = mode === "all-history" ? "All history" : "WFMQYH";
  return <section className="windfall-dga-row-shading" aria-label="DGA row shading controls">
    <div className="windfall-dga-row-shading__controls">
      <HigField label="Row shading"><select aria-label="DGA row shading" value={mode} onChange={event => onChange(event.target.value as DgaRowShadingMode)}>
        <option value="wfmqyh">WFMQYH frequency</option><option value="all-history">All-history frequency</option><option value="off">Off</option>
      </select></HigField>
      <HigField label="Inspect row"><select aria-label="Inspect DGA frequency row" value={row} disabled={!numberLabels.length} onChange={event => setInspect(Number(event.target.value))}>
        {numberLabels.map((label, index) => <option key={index} value={index}>{label}</option>)}
      </select></HigField>
      <label className="windfall-dga-row-shading__preview-control">
        <input type="checkbox" checked={previewEnabled} disabled={!previewAvailable} aria-describedby={previewDescriptionId}
          onChange={event => onPreviewChange(event.target.checked)} />
        Preview selected numbers in row colours
      </label>
      <InfoHelp label="About DGA appearance-frequency shading">Row shading is local to this grid: a relative appearance-count summary, always using mains plus supps. It is not Recency, EMA or Hybrid temperature and is not a calibrated next-draw forecast. WFMQYH colours only the actual selected historical columns; other context stays neutral. All history colours every historical column using the whole loaded real-history count. Neither reconstructs the temperature at that old draw. The number label and Next cell share the chosen summary colour. Recorded counts never include Next. The optional what-if preview adds one unsaved hypothetical draw to the chosen scope, adding one appearance to each selected Next number without rolling or changing WFMQYH. Its relative colour scale is recalculated, so other rows may shift too and a row already at the highest count can keep the same colour. Off removes only base shading and pauses the preview. Hit symbols, geometry overlays, the WFMQYH lens and context dimming remain independent of this choice. Use Inspect row to read recorded and preview counts without hovering.</InfoHelp>
    </div>
    <p role="status">{mode === "off" ? "Row shading: Off. Appearance counts remain available below." : <>
      Row shading: <strong>{scopeLabel} appearance frequency</strong> · {scopeDraws} real draws · mains + supps.
      {first !== undefined ? <> D{drawLabels[first]}–D{drawLabels[last]}{drawDates?.[first] && drawDates?.[last] ? ` (${drawDates[first]} to ${drawDates[last]})` : ""}.</> : " No matching historical columns; no colour assigned."}
      {mode === "wfmqyh" ? " Other historical columns stay neutral." : " Whole-history summary, not temperature at each old draw."}
    </>}</p>
    <p className="windfall-dga-row-shading__latest">Latest recorded draw: {latestDraw ? <><strong>D{latestDraw.drawLabel}</strong> · {latestDraw.dateLabel}</> : 'None'}</p>
    <p id={previewDescriptionId} className="windfall-dga-row-shading__preview-status" role="status">
      {previewActive ? <>Unsaved what-if colour preview · {scopeDraws} real draws + 1 hypothetical draw · {preview.selectedRows.length} selected [{preview.selectedRows.map(index => numberLabels[index]).join(", ")}]. Recorded counts unchanged.</>
        : previewEnabled ? previewAvailable ? "What-if colour preview is on. Select numbers in the DGA simulation strip to preview one unsaved draw." : "What-if colour preview paused. Choose a frequency mode with real draws and show the Next column."
          : "Recorded colours only. Preview is Off; selecting Next numbers does not change shading."}
    </p>
    {mode !== "off" && scopeDraws > 0 ? <div className="windfall-dga-row-shading__legend" aria-label="Appearance-count colour range">
      {previewActive ? <strong>What-if colour scale</strong> : null}
      {range[0] === range[1] ? <span>All rows have {range[0]} appearances; no frequency contrast.</span> : <>
        <span><i style={{ background: dgaFrequencyColor(range[0], ...range) }} />Lower count {range[0]}</span>
        <span><i style={{ background: dgaFrequencyColor(range[1], ...range) }} />Higher count {range[1]}</span>
      </>}
    </div> : null}
    {numberLabels.length ? <p className="windfall-dga-row-shading__inspection">
      <strong>Number {numberLabels[row]}</strong> · WFMQYH <strong>{fraction(activeCounts[row], activeColumns.length)}</strong> · All history <strong>{fraction(allCounts[row], drawLabels.length)}</strong>
      {rank !== null ? <> · {scopeLabel} count rank {rank}/{numberLabels.length} (ties share rank)</> : null}.
    </p> : null}
    {previewActive && numberLabels.length ? <p className="windfall-dga-row-shading__preview-inspection">
      <strong>What-if preview for {numberLabels[row]}</strong> · {counts[row]} recorded + {preview.counts[row] - counts[row]} selected = <strong>{preview.counts[row]}/{scopeDraws + 1}</strong> · preview count rank {dgaRowFrequencyRank(preview.counts, row)}/{numberLabels.length} (ties share rank). Not a saved result.
    </p> : null}
  </section>;
}
