/**
 * Find a panel by name.
 *
 * Panels sit in workflow order, which is right for working through them and wrong for
 * locating one whose stage you do not remember. This recovers what alphabetical ordering
 * was actually good for, without putting the panels themselves back in the wrong order.
 *
 * Matching is deliberately dull: case-insensitive, accent- and punctuation-tolerant
 * substring matching on the panel's own title, with its workflow name matchable too. No
 * fuzzy scoring, because a search that guesses is worse than one that finds nothing.
 */

import { FAVORITE_PANEL_REGISTRY, type FavoritePanelMeta } from "./panelFavorites";

export interface PanelSearchResult {
  readonly panel: FavoritePanelMeta;
  /** Where the match begins in the title, or -1 when only the workflow name matched. */
  readonly titleIndex: number;
}

/** Lower-cased, punctuation stripped, so "±1/±2" and "1 2" both reach the same panel. */
export const normalizePanelSearchText = (value: string): string => value
  .toLowerCase()
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

export const searchPanels = (
  query: string,
  panels: readonly FavoritePanelMeta[] = FAVORITE_PANEL_REGISTRY,
): PanelSearchResult[] => {
  const needle = normalizePanelSearchText(query);
  if (needle.length === 0) return [];

  const matches: PanelSearchResult[] = [];
  for (const panel of panels) {
    const title = normalizePanelSearchText(panel.title);
    const titleIndex = title.indexOf(needle);
    if (titleIndex >= 0) { matches.push({ panel, titleIndex }); continue; }
    if (normalizePanelSearchText(panel.workflow).includes(needle)) {
      matches.push({ panel, titleIndex: -1 });
    }
  }

  // A title match beats a workflow-only match; an earlier match beats a later one; then
  // alphabetical, so the same query always produces the same list.
  return matches.sort((left, right) => {
    const leftTitle = left.titleIndex >= 0 ? 0 : 1;
    const rightTitle = right.titleIndex >= 0 ? 0 : 1;
    if (leftTitle !== rightTitle) return leftTitle - rightTitle;
    if (left.titleIndex !== right.titleIndex) return left.titleIndex - right.titleIndex;
    return left.panel.title.localeCompare(right.panel.title, "en-AU");
  });
};
