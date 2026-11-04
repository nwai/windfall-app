import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("App header verbose trace control", () => {
  it("uses the shared pressed-state button with explicit On/Off feedback, not a checkbox", () => {
    const source = readFileSync("src/App.tsx", "utf8");
    const header = source.slice(source.indexOf('<header className="windfall-app-header">'), source.indexOf('</header>', source.indexOf('<header className="windfall-app-header">')));
    expect(header).toContain('<HigButton');
    expect(header).toContain('aria-label="Verbose trace"');
    expect(header).toContain('aria-pressed={traceVerbose}');
    expect(header).toContain('variant={traceVerbose ? "primary" : "secondary"}');
    expect(header).toContain('onClick={() => setTraceVerbose(current => !current)}');
    expect(header).toContain('Trace verbose: {traceVerbose ? "On" : "Off"}');
    expect(header).not.toContain('type="checkbox"');
    expect(header).toContain('href="/user-manual.html"');
  });
});
