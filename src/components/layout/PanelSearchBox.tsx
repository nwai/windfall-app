import React, { useMemo, useState } from "react";

import { getFavoritePanelDomId } from "../../lib/panelFavorites";
import { searchPanels } from "../../lib/panelSearch";

/**
 * Find a panel by name and jump to it.
 *
 * Panels are ordered by workflow, which is right for working and poor for locating one by
 * name. This replaces the findability that alphabetical ordering used to provide. It only
 * navigates: it changes no setting and no evidence.
 */
const MAX_RESULTS = 8;

export const PanelSearchBox: React.FC = () => {
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchPanels(query).slice(0, MAX_RESULTS), [query]);
  const total = useMemo(() => (query.trim() ? searchPanels(query).length : 0), [query]);

  const jumpTo = (panelId: string) => {
    const target = document.getElementById(getFavoritePanelDomId(panelId));
    if (!target) return;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
    target.classList.remove("windfall-section--focus-pulse");
    void target.offsetWidth;
    target.classList.add("windfall-section--focus-pulse");
    target.focus({ preventScroll: true });
    window.setTimeout(() => target.classList.remove("windfall-section--focus-pulse"), 1400);
    window.history.replaceState(null, "", `#${getFavoritePanelDomId(panelId)}`);
    setQuery("");
  };

  return (
    <section className="windfall-panel-search" aria-label="Find a panel by name">
      <label className="windfall-panel-search__label" htmlFor="windfall-panel-search-input">
        Find a panel
      </label>
      <input
        id="windfall-panel-search-input"
        type="search"
        className="windfall-panel-search__input"
        placeholder="Type part of a panel name"
        value={query}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && results.length > 0) { event.preventDefault(); jumpTo(results[0].panel.id); }
          if (event.key === "Escape") setQuery("");
        }}
      />
      {query.trim().length > 0 && (
        <div className="windfall-panel-search__results" role="listbox" aria-label="Matching panels">
          {results.length === 0 ? (
            <div className="windfall-panel-search__empty">No panel matches that name.</div>
          ) : (
            <>
              {results.map((result) => (
                <button
                  key={result.panel.id}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="windfall-panel-search__result"
                  onClick={() => jumpTo(result.panel.id)}
                >
                  <span className="windfall-panel-search__result-title">{result.panel.title}</span>
                  <span className="windfall-panel-search__result-workflow">{result.panel.workflow}</span>
                </button>
              ))}
              {total > results.length && (
                <div className="windfall-panel-search__empty">
                  {total - results.length} more match; narrow the name to see them.
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
