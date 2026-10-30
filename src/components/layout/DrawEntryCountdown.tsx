import React, { useEffect, useState } from "react";
import { entryCloseAestLabel, formatEntryCountdown, nextDrawEntryClose } from "../../lib/drawEntryCountdown";
import { PREDICTOR_CLOSE_SOURCE } from "../../lib/predictorAuditTiming";
import { InfoHelp } from "../shared/HigControls";

export function DrawEntryCountdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const next = nextDrawEntryClose(now);
  return <div className="windfall-entry-countdown" role="group" aria-label="Next draw entry close">
    <span className="windfall-entry-countdown__label">Next draw entry closes in</span>
    <span className="windfall-entry-countdown__value" role="timer" aria-live="off" aria-label={next ? `Days, hours, minutes, seconds remaining: ${formatEntryCountdown(next.remainingMs)}` : "Entry-close countdown unavailable"}>
      {next ? formatEntryCountdown(next.remainingMs) : "--:--:--:--"} <span className="windfall-entry-countdown__zone">AEST</span>
    </span>
    <InfoHelp label="About next draw entry-close countdown">
      <strong>{next ? <>Next entry close: <time dateTime={next.closesAt}>{entryCloseAestLabel(next.closesAt)}</time>.</> : "Entry-close time unavailable."}</strong>{" "}
      Format: days:hours:minutes:seconds. <a href={PREDICTOR_CLOSE_SOURCE} target="_blank" rel="noreferrer">Official entry close</a> is 7:30 pm AEST on Monday, Wednesday and Friday (8:30 pm Melbourne during daylight saving). The countdown advances to the next entry close, not the physical draw time. It uses your device clock, independently of loaded history and WFMQYH; keep the device time correct.
    </InfoHelp>
  </div>;
}
