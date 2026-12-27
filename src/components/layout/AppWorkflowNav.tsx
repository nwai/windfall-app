import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePanelFavorites } from "../../context/PanelFavoritesContext";
import { getFavoritePanelDomId } from "../../lib/panelFavorites";
import { PanelHelp } from "../shared/PanelHelp";
import { DrawEntryCountdown } from "./DrawEntryCountdown";

const WORKFLOW_LINKS = [
  { id: "workflow-history", label: "History" },
  { id: "workflow-signals", label: "Signals" },
  { id: "workflow-validation", label: "Validation" },
  { id: "workflow-generation", label: "Generation" },
  { id: "workflow-dga", label: "DGA" },
  { id: "workflow-patterns", label: "Patterns" },
] as const;

export const AppWorkflowNav: React.FC = () => {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement, property = "--wf-workflow-nav-height";
    const previous = root.style.getPropertyValue(property);
    let lastHeight = 0;
    const measure = () => {
      const height = Math.ceil(navRef.current?.getBoundingClientRect().height ?? 0);
      if (height > 0 && height !== lastHeight) { root.style.setProperty(property, `${height}px`); lastHeight = height; }
    };
    // Sticky panel headers must stay below the shortcut bar when it wraps on small screens.
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (navRef.current) observer?.observe(navRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect(); window.removeEventListener("resize", measure);
      if (previous) root.style.setProperty(property, previous); else root.style.removeProperty(property);
    };
  }, []);
  // Which section is being read, so the bar can show it. The anchors are often
  // zero-height marker spans, which report an intersection ratio of 0 and so cannot be
  // ranked by an IntersectionObserver; measuring each one's top against a line just
  // below the bar works for markers and full elements alike.
  const [activeId, setActiveId] = useState<string | null>(null);
  const measureActive = useCallback(() => {
    const line = (navRef.current?.getBoundingClientRect().bottom ?? 0) + 8;
    const viewportBottom = window.innerHeight || document.documentElement.clientHeight;
    const atBottom = document.documentElement.scrollHeight - (window.scrollY + viewportBottom) <= 4;

    let passedTheLine: string | null = null;
    let lastOnScreen: string | null = null;
    for (const link of WORKFLOW_LINKS) {
      const anchor = document.getElementById(link.id);
      if (!anchor) continue;
      const { top } = anchor.getBoundingClientRect();
      if (top <= line) passedTheLine = link.id;
      if (top <= viewportBottom) lastOnScreen = link.id;
    }

    // At the foot of the page the last sections can never reach the line, because the
    // page runs out of scroll before they get there, so the last one actually on screen
    // is the honest answer. Patterns is always in that position and its panels start
    // closed, so without this it could never be marked at all: clicking it jumped
    // correctly and left the knob sitting on DGA.
    const current = atBottom ? lastOnScreen ?? passedTheLine : passedTheLine;
    // Above the first section, the first chip is the honest answer rather than none.
    setActiveId(current ?? WORKFLOW_LINKS[0].id);
  }, []);

  // Clicking a chip whose section is already in view scrolls nothing, so no scroll
  // event arrives to move the knob. The hash is the user saying where they went.
  useEffect(() => {
    const followHash = () => {
      const target = window.location.hash.slice(1);
      if (WORKFLOW_LINKS.some((link) => link.id === target)) setActiveId(target);
    };
    followHash();
    window.addEventListener("hashchange", followHash);
    return () => window.removeEventListener("hashchange", followHash);
  }, []);

  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; measureActive(); });
    };
    measureActive();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [measureActive]);

  return <nav ref={navRef} className="windfall-workflow-nav" aria-label="Workflow sections">
    <div className="windfall-workflow-nav__links">
      {WORKFLOW_LINKS.map((link) => (
        <a
          key={link.id}
          className="windfall-workflow-nav__link"
          data-workflow-home={link.id.slice("workflow-".length)}
          href={`#${link.id}`}
          aria-current={link.id === activeId ? "page" : undefined}
        >
          {link.label}
        </a>
      ))}
    </div>
    <DrawEntryCountdown />
  </nav>;
};

interface WorkflowAnchorProps {
  id: string;
  title: string;
  summary: string;
  favoritePanelId?: string;
  favoritePanelTitle?: string;
  collapsible?: boolean;
  expanded?: boolean;
  controlsId?: string;
  onExpandedChange?: (expanded: boolean) => void;
}

export const WorkflowAnchor: React.FC<WorkflowAnchorProps> = ({
  id,
  title,
  summary,
  favoritePanelId,
  favoritePanelTitle,
  collapsible = false,
  expanded = true,
  controlsId,
  onExpandedChange,
}) => {
  const panelFavorites = usePanelFavorites();
  const registryMeta = favoritePanelId ? panelFavorites?.getPanelMeta(favoritePanelId) : undefined;
  const resolvedPanelTitle = favoritePanelTitle ?? registryMeta?.title;
  const canFavorite = !!favoritePanelId && !!resolvedPanelTitle && !!panelFavorites;
  const isFavorite = !!favoritePanelId && !!panelFavorites?.favoritePanelIdSet.has(favoritePanelId);
  const rootId = favoritePanelId ? getFavoritePanelDomId(favoritePanelId) : id;

  const handleFavoriteClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!favoritePanelId) return;
    panelFavorites?.toggleFavoritePanel(favoritePanelId);
  };

  const handleDisclosureClick = () => {
    onExpandedChange?.(!expanded);
  };

  return (
    <div id={rootId} className="windfall-workflow-anchor" tabIndex={-1} data-panel-id={favoritePanelId} data-workflow-home={id.startsWith("workflow-") ? id.slice("workflow-".length) : undefined}>
      {favoritePanelId ? <span id={id} className="windfall-workflow-anchor__nav-target" aria-hidden="true" /> : null}
      <div className="windfall-workflow-anchor__topline">
        <div className="windfall-workflow-anchor__copy">
          <div className="windfall-workflow-anchor__eyebrow">Workflow</div>
          <div className="windfall-workflow-anchor__title-row">
            {collapsible ? (
              <button
                type="button"
                className="windfall-workflow-anchor__disclosure-button"
                aria-expanded={expanded}
                aria-controls={controlsId}
                aria-label={`${expanded ? "Collapse" : "Expand"} ${title}`}
                onClick={handleDisclosureClick}
              >
                <span className="windfall-workflow-anchor__disclosure-icon" aria-hidden="true">
                  {expanded ? "▾" : "▸"}
                </span>
                <span className="windfall-visually-hidden">{expanded ? "Collapse" : "Expand"}</span>
              </button>
            ) : null}
            <h2 className="windfall-workflow-anchor__title">{title}</h2>
            {favoritePanelId ? <PanelHelp panelId={favoritePanelId} title={title} summary={summary}
              onReveal={collapsible ? () => onExpandedChange?.(true) : undefined} /> : null}
          </div>
        </div>
        <div className="windfall-workflow-anchor__actions">
          {canFavorite ? (
            <button
              type="button"
              className="windfall-section__favorite-button windfall-workflow-anchor__favorite"
              aria-pressed={isFavorite}
              aria-label={`${isFavorite ? "Remove" : "Add"} ${resolvedPanelTitle} ${isFavorite ? "from" : "to"} favorites`}
              onClick={handleFavoriteClick}
            >
              <span className="windfall-section__favorite-icon" aria-hidden="true">{isFavorite ? "★" : "☆"}</span>
              <span className="windfall-section__favorite-text">{isFavorite ? "Favorite" : "Mark"}</span>
            </button>
          ) : null}
        </div>
      </div>
      <p className="windfall-workflow-anchor__summary">{summary}</p>
    </div>
  );
};
