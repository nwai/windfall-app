import React from "react";
import type { Draw } from "../types";

type NumberRole = "main" | "supp" | "extra";
const palettes = {
  main: { border: "#fecaca", background: "#fff1f2", color: "#b91c1c" },
  supp: { border: "#bbf7d0", background: "#f0fdf4", color: "#166534" },
  extra: { border: "#dbe3ec", background: "#f8fafc", color: "#475569" },
};

export function JournalNumberGroup({ numbers, role, label, targetDraw }: {
  numbers: readonly number[];
  role: NumberRole;
  label?: string;
  targetDraw?: Draw;
}) {
  if (!numbers.length) return null;
  const palette = palettes[role];
  return <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
    {label ? <span style={{ color: palette.color, fontSize: 11, fontWeight: 900 }}>{label}</span> : null}
    {numbers.map(number => {
      const actualRole = targetDraw?.main.includes(number) ? "main" : targetDraw?.supp.includes(number) ? "supp" : undefined;
      const description = actualRole
        ? `${number}: drawn as ${actualRole === "main" ? "a main" : "a supplementary"} on ${targetDraw!.date}`
        : targetDraw ? `${number}: not drawn on ${targetDraw.date}` : `${number}: saved number`;
      return <span key={number} data-picked-role={role} data-target-hit={actualRole ? "true" : targetDraw ? "false" : undefined}
        data-target-role={actualRole} aria-label={description} title={description}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 2,
          minWidth: 22, height: 24, padding: "0 3px", boxSizing: "border-box",
          border: `1px solid ${actualRole ? "#2563eb" : palette.border}`, borderRadius: 999,
          background: palette.background, color: palette.color, fontSize: 11, fontWeight: 900,
          fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>
        {number}{actualRole ? <span aria-hidden="true" style={{ color: "#1d4ed8", fontSize: 10 }}>{"\u2713"}</span> : null}
      </span>;
    })}
  </span>;
}
