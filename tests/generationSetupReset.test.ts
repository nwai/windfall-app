import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const appSource = () => readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

describe("resetting the generation setup", () => {
  it("replays the app's own first-render state, not a hand-written list of defaults", () => {
    const app = appSource();
    // A hand-maintained default list falls out of step the moment a control is added.
    // Capturing the first render means anything added later is covered for free.
    expect(app).toContain("const pristineSetupRef = useRef<AppPresetSnapshot | null>(null);");
    expect(app).toContain("if (pristineSetupRef.current === null) {");
    expect(app).toContain("pristineSetupRef.current = buildSnapshot({ includeReceipt: false });");
  });

  it("captures that state during render, not inside an effect", () => {
    const app = appSource();
    // useSettingsPersistence restores inside an effect, so only a capture taken during
    // render sees the shipped defaults. Moving it into an effect would capture the
    // restored autosave instead, and reset would then replay the user's old setup.
    const capture = app.indexOf("pristineSetupRef.current = buildSnapshot(");
    expect(capture).toBeGreaterThan(-1);
    const effectStart = app.lastIndexOf("useEffect(", capture);
    expect(effectStart).toBeGreaterThan(-1);
    // If that effect's braces close before the capture, the capture is outside it.
    let depth = 0;
    let closedBefore = false;
    for (let index = app.indexOf("{", effectStart); index < capture; index += 1) {
      const char = app[index];
      if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) { closedBefore = true; break; }
      }
    }
    expect(closedBefore, "the pristine capture must not sit inside a useEffect").toBe(true);
  });

  it("keeps the three things the user chose that are not generation settings", () => {
    const app = appSource();
    const start = app.indexOf("function resetGenerationSetup()");
    const body = app.slice(start, app.indexOf("\n  }", start));
    expect(start).toBeGreaterThan(-1);
    for (const kept of [
      "userSelectedNumbers: [...userSelectedNumbers]",
      "excludedNumbers: [...excludedNumbers]",
      "drawWindowMode", "rangeFrom", "rangeTo", "windowEnabled", "windowMode", "customDrawCount",
    ]) {
      expect(body, `reset should preserve ${kept}`).toContain(kept);
    }
  });

  it("goes through applySnapshot so every control is covered by one path", () => {
    const app = appSource();
    const start = app.indexOf("function resetGenerationSetup()");
    const body = app.slice(start, app.indexOf("\n  }", start));
    expect(body).toContain("applySnapshot({");
    expect(body).toContain("...pristine,");
  });

  it("records what it kept and what it cleared", () => {
    const app = appSource();
    const start = app.indexOf("function resetGenerationSetup()");
    const body = app.slice(start, app.indexOf("\n  }", start));
    expect(body).toContain("[TRACE] Generation setup reset");
    expect(body).toContain("History and saved presets are untouched");
    expect(body).toContain("showToast(");
  });

  it("asks before wiping the setup", () => {
    const panel = readFileSync(resolve(process.cwd(), "src/components/candidates/GeneratedCandidatesPanel.tsx"), "utf8");
    expect(panel).toContain("onResetGenerationSetup");
    expect(panel).toContain("window.confirm(");
    expect(panel).toContain("Reset setup");
    // The confirm must say what survives, because the button is otherwise destructive.
    expect(panel).toContain("Kept: your selected numbers");
    expect(panel).toContain("Loaded history and saved presets are untouched");
  });

  it("clears a control added after the reset was written, without being told about it", () => {
    // Group Bias was added later. The reset replays a snapshot of the app's own first-render
    // state rather than a hand-written list of defaults, so a new control is covered as soon
    // as it joins the snapshot. If this ever fails, the reset has started needing maintenance.
    expect(appSource()).toContain("mainGroupBiases: { ...mainGroupBiases },");       // captured
    expect(appSource()).toContain("setMainGroupBiases(nextMainGroupBiases);");        // replayed
  });

  it("does not spare the group bias the way it spares the user's own picks", () => {
    const reset = appSource().slice(appSource().indexOf("function resetGenerationSetup()"), appSource().indexOf("function applySnapshot("));
    // the only things carried over are the three the user chose
    expect(reset).toContain("userSelectedNumbers: [...userSelectedNumbers],");
    expect(reset).toContain("excludedNumbers: [...excludedNumbers],");
    expect(reset).toContain("windowMode,");
    // and the bias controls are not among them, so they go back to neutral
    expect(reset).not.toContain("mainGroupBiases");
    expect(reset).not.toContain("mainDecadeBiases");
  });

  it("restores the group bias to neutral for the mode it restores", () => {
    const APP = appSource();
    const restore = APP.slice(APP.indexOf("const nextGroupBiasMode"), APP.indexOf("setMainGroupBiases(nextMainGroupBiases);"));
    // keyed to the restored mode, so restoring a nine-of-five preset cannot leave
    // five-of-nine keys sitting in state
    expect(restore).toContain("defaultBiases(nextGroupBiasMode)");
    // and a value outside the scale cannot survive the round trip
    expect(restore).toContain("Math.max(-5, Math.min(5,");
  });

  it("also returns the group size itself to the shipped default", () => {
    const APP = appSource();
    // Reset setup replays the first-render snapshot, which carries the mode as well as the
    // values, so a clean slate means five groups of nine again - and the grid's bands with it.
    expect(APP).toContain("mainGroupBiasMode: groupBiasMode,");
    expect(APP).toContain("setGroupBiasMode(nextGroupBiasMode);");
    const reset = APP.slice(APP.indexOf("function resetGenerationSetup()"), APP.indexOf("function applySnapshot("));
    expect(reset).not.toContain("groupBiasMode");
  });

});

describe("ending digit limits at a count of zero", () => {
  it("switches off only the mode that asks for nothing", () => {
    const app = appSource();
    expect(app).toContain('if (nextCount === 0 && mode === "atLeast") {');
    // At most 0 and exactly 0 bar the digit outright, so they are never switched off.
    const start = app.indexOf('if (nextCount === 0 && mode === "atLeast") {');
    const body = app.slice(start, start + 600);
    expect(body).not.toContain('mode === "atMost"');
    expect(body).not.toContain('mode === "exactly"');
  });

  it("says on screen that a zero under At most or Exactly is an active rule", () => {
    const app = appSource();
    expect(app).toContain('{count === 0 && (mode === "atMost" || mode === "exactly") && (');
    expect(app).toContain("bars this digit");
  });

});
