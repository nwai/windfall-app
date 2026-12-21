import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Nothing was checking the manual's own links. A Contents entry that resolves to a
 * duplicated or missing id sends the reader to the wrong section, which reads as a
 * documentation error even when the prose is correct.
 */
const manual = () => readFileSync(resolve(process.cwd(), "public/user-manual.html"), "utf8");

const idsOf = (html: string) => [...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
const linkTargetsOf = (html: string) => [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);

describe("user manual navigation", () => {
  it("has no duplicated anchor ids", () => {
    const ids = idsOf(manual());
    const seen = new Set<string>();
    const duplicated = ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
    expect(duplicated).toEqual([]);
  });

  it("has no internal link pointing at a missing anchor", () => {
    const html = manual();
    const ids = new Set(idsOf(html));
    expect(linkTargetsOf(html).filter((target) => !ids.has(target))).toEqual([]);
  });

  it("does not drop the reader onto a section banner with no orientation text", () => {
    const html = manual();
    // #generation used to be an h2 immediately followed by the Windfall Predictor h3, so
    // following "Candidate Generation" appeared to land on the wrong panel.
    const banner = html.indexOf('<h2 id="generation">');
    expect(banner).toBeGreaterThan(-1);
    const nextHeading = html.indexOf("<h3", banner);
    const between = html.slice(banner, nextHeading).replace(/<[^>]+>/g, "").trim();
    expect(between.length).toBeGreaterThan(200);
    expect(between).toContain("Looking for a specific control?");
  });

  it("gives every Generation Influences control an anchor of its own", () => {
    const ids = new Set(idsOf(manual()));
    for (const slug of [
      "numbers-diagnostic-influence", "drought-evidence-governor",
      "monthly-bucket-transition-governor", "latest-neighbour-support",
      "drought-quota-counts", "latest-draw-constraint-builder",
      "count-and-attempts", "ending-digit-limits-and-boosts",
      "repeated-terminal-digit-families",
    ]) {
      expect(ids.has(slug), `missing anchor #${slug}`).toBe(true);
    }
  });

  it("keeps every anchor the Candidate Generation intro offers", () => {
    const html = manual();
    const ids = new Set(idsOf(html));
    const banner = html.indexOf('<h2 id="generation">');
    const intro = html.slice(banner, html.indexOf("<h3", banner));
    const offered = [...intro.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
    expect(offered.length).toBeGreaterThanOrEqual(12);
    expect(offered.filter((target) => !ids.has(target))).toEqual([]);
  });
});
