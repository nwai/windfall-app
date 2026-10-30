import React from "react";
import type { DecadeMonthCount } from "../lib/decadeMonthTotals";
import "./DecadeMonthTotal.css";

export default function DecadeMonthTotal({ month, count, label }: { month: string; count: DecadeMonthCount; label: string }) {
  return <p className="decade-month-total" aria-label={`Current-month appearances for ${label}`}>
    <span>This month ({month}):</span><strong>{count.total} total</strong>
    <span>Mains {count.main} / Supps {count.supp}</span>
  </p>;
}
