import { describe, expect, it } from "vitest";
import { jsxOpeningTagText } from "./helpers/jsxSource";

describe("JSX wiring-test source extraction", () => {
  it("retains outer props after nested self-closing JSX and ignores matching text in strings", () => {
    const source = 'const text = "<Panel fake />"; const ui = <Panel helper={enabled ? <Helper nested={<Nested />} /> : null} connected={actual} />;';
    expect(jsxOpeningTagText(source, "Panel")).toBe('<Panel helper={enabled ? <Helper nested={<Nested />} /> : null} connected={actual} />');
  });

  it("supports opening tags with children without including unrelated content", () => {
    expect(jsxOpeningTagText('const ui = <Panel connected={actual}><Child /></Panel>;', "Panel")).toBe('<Panel connected={actual}>');
  });

  it("fails closed when the requested tag is missing or ambiguous", () => {
    expect(() => jsxOpeningTagText('const ui = <Other />;', "Panel")).toThrow("found 0");
    expect(() => jsxOpeningTagText('const ui = <><Panel /><Panel /></>;', "Panel")).toThrow("found 2");
  });
});
