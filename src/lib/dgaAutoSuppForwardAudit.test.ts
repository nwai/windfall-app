import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { auditAutoSuppForwardSnapshots, buildAutoSuppForwardSnapshot, isAutoSuppForwardSnapshot, loadAutoSuppForwardSnapshots,
  mergeAutoSuppForwardSnapshots, parseAutoSuppForwardBackup, saveAutoSuppForwardSnapshots, scoreAutoSuppForwardSnapshot, serializeAutoSuppForwardBackup } from "./dgaAutoSuppForwardAudit";

// Real history, target withheld. Supplying its known eight tests role assignment only.
const recorded=preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv","utf8")) as Draw[]).draws;
const prior=recorded.filter(draw=>portfolioIsoDate(draw.date)<"2026-10-23"), target=recorded.find(draw=>portfolioIsoDate(draw.date)==="2026-10-23")!;
const selected=[...target.main,...target.supp], active=prior.slice(-13), now="2026-10-23T07:00:00Z";
const snapshot=buildAutoSuppForwardSnapshot(prior,active,selected,now,true);

describe("Frozen Auto supp forward audit governance",()=> {
  it("freezes exact scope, all pairs and explicit review without modifying selections or source",()=> {
    const source=JSON.stringify([prior,active,selected]);
    expect(snapshot.version).toBe("DGA-ASLA-2"); expect(snapshot.targetDate).toBe("2026-10-23");
    expect(snapshot.activeDates).toEqual(active.map(draw=>portfolioIsoDate(draw.date)));
    expect(snapshot.scopeRule).toBe("latest-13"); expect(isAutoSuppForwardSnapshot(snapshot)).toBe(true);
    expect(Object.keys(snapshot.pairs)).toHaveLength(3);
    expect(snapshot.tempered?.version).toBe("TSR-1");
    expect(snapshot.tempered?.pair).toHaveLength(2);
    expect(buildAutoSuppForwardSnapshot(prior,active,selected,now,true)).toEqual(snapshot);
    expect(JSON.stringify([prior,active,selected])).toBe(source);
    expect(()=>buildAutoSuppForwardSnapshot(prior,active,selected,now,false)).toThrow(/Review/);
    expect(()=>buildAutoSuppForwardSnapshot(prior,active,selected.slice(0,7),now,true)).toThrow(/eight/);
  });
  it("rejects late, malformed or unreviewed captures and never backdates a target",()=> {
    expect(()=>buildAutoSuppForwardSnapshot(prior,active,selected,"2026-10-23T09:30:00Z",true)).toThrow(/Entry close/);
    expect(()=>buildAutoSuppForwardSnapshot(prior,active,selected,"2026-10-23T18:30:00",true)).toThrow(/timestamp/);
    expect(()=>buildAutoSuppForwardSnapshot(prior,active,selected,"2026-10-20T01:00:00Z",true)).toThrow(/postdate/);
    expect(()=>buildAutoSuppForwardSnapshot([...prior,{date:"bad",main:[1],supp:[]}],active,selected,now,true)).toThrow(/valid/);
    expect(isAutoSuppForwardSnapshot({...snapshot,reviewedAt:"2026-10-23T10:00:00Z"})).toBe(false);
    expect(isAutoSuppForwardSnapshot({...snapshot,frozenAt:"2020-01-01T00:00:00Z",reviewedAt:"2020-01-01T00:00:00Z"})).toBe(false);
    expect(isAutoSuppForwardSnapshot({...snapshot,pairs:{...snapshot.pairs,champion:[1,1]}})).toBe(false);
  });
  it("scores only real targets and distinguishes role opportunity from assignment hits",()=> {
    const frozen=JSON.stringify(snapshot);
    expect(scoreAutoSuppForwardSnapshot(snapshot,prior).status).toBe("Pending real target");
    expect(scoreAutoSuppForwardSnapshot(snapshot,[...prior,{...target,isSimulated:true}]).status).toBe("Pending real target");
    const scored=scoreAutoSuppForwardSnapshot(snapshot,recorded);
    expect(scored.availableSupps).toBe(2); expect(scored.expectedRandomHits).toBe(0.5);
    expect(scored.sourceMatches).toBe(true);
    for(const model of ["champion","role-rate","pair-blend"] as const) expect(scored.hits[model]).toBe(snapshot.pairs[model].filter(n=>target.supp.includes(n)).length);
    expect(scored.temperedHits).toBe(snapshot.tempered!.pair.filter(n=>target.supp.includes(n)).length);
    const withoutSupp=Array.from({length:45},(_,i)=>i+1).filter(n=>!target.supp.includes(n)).slice(0,8);
    const noOpportunity=scoreAutoSuppForwardSnapshot(buildAutoSuppForwardSnapshot(prior,active,withoutSupp,now,true),recorded);
    expect(noOpportunity.status).toBe("No role opportunity"); expect(noOpportunity.expectedRandomHits).toBe(0);
    expect(JSON.stringify(snapshot)).toBe(frozen);
  });
  it("withholds changed-source and altered-pair receipts from counted targets",()=> {
    const changed=recorded.slice(1);
    expect(scoreAutoSuppForwardSnapshot(snapshot,changed).sourceMatches).toBe(false);
    const altered=structuredClone(snapshot); altered.pairs.champion=selected.filter(n=>!snapshot.pairs.champion.includes(n)).slice(0,2);
    expect(isAutoSuppForwardSnapshot(altered)).toBe(true);
    expect(scoreAutoSuppForwardSnapshot(altered,recorded).sourceMatches).toBe(false);
    expect(auditAutoSuppForwardSnapshots([altered],recorded).targets).toBe(0);
  });
  it("counts the earliest verified snapshot once, not whichever pair later scores best",()=> {
    const later=buildAutoSuppForwardSnapshot(prior,active,[1,2,3,4,5,6,7,8],"2026-10-23T07:30:00Z",true);
    const audit=auditAutoSuppForwardSnapshots([later,snapshot],recorded);
    expect(audit.targets).toBe(1);
    expect(audit.rows.find(row=>row.countsInAudit)?.snapshot.id).toBe(snapshot.id);
    expect(audit.groups[0].targets).toBe(1);
  });
  it("round-trips immutable backups, rejects conflicting identities, and preserves old storage on failure",()=> {
    const imported=parseAutoSuppForwardBackup(serializeAutoSuppForwardBackup([snapshot]));
    expect(imported.snapshots).toEqual([snapshot]); expect(imported.rejected).toBe(0);
    expect(parseAutoSuppForwardBackup(JSON.stringify({format:"windfall-auto-supp-forward-backup",version:2,snapshots:[snapshot,{...snapshot,version:"future"}]})).rejected).toBe(1);
    expect(()=>parseAutoSuppForwardBackup("{}")).toThrow(/backup/);
    const conflicting={...snapshot,scopeRule:"fixed:none"};
    const merged=mergeAutoSuppForwardSnapshots([snapshot],[conflicting]);
    expect(merged.conflicts).toBe(1); expect(merged.snapshots).toEqual([snapshot]);
    const data=new Map<string,string>(), storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)};
    saveAutoSuppForwardSnapshots([snapshot],storage); expect(loadAutoSuppForwardSnapshots(storage)).toEqual([snapshot]);
    const original=JSON.stringify([...data]);
    expect(()=>saveAutoSuppForwardSnapshots([snapshot,snapshot],storage)).toThrow(/Duplicate/);
    expect(JSON.stringify([...data])).toBe(original);
    expect(()=>saveAutoSuppForwardSnapshots(Array(501).fill(snapshot),storage)).toThrow(/500/);
  });
  it("preserves original three-method receipts without inventing retrospective TSR-1 pairs",()=> {
    const legacy={...snapshot}; delete legacy.tempered;
    const frozen=JSON.stringify(legacy);
    expect(isAutoSuppForwardSnapshot(legacy)).toBe(true);
    expect(parseAutoSuppForwardBackup(serializeAutoSuppForwardBackup([legacy])).snapshots).toEqual([legacy]);
    const scored=scoreAutoSuppForwardSnapshot(legacy,recorded);
    expect(scored.sourceMatches).toBe(true); expect(scored.temperedHits).toBeNull();
    const audit=auditAutoSuppForwardSnapshots([legacy],recorded);
    expect(audit.groups[0].tempered).toMatchObject({targets:0,opportunities:0,meanHits:null,matchedCurrentMean:null,expectedRandomHits:null});
    expect(JSON.stringify(legacy)).toBe(frozen);
  });
  it("checks the new pair against its original source and compares only receipts that actually captured it",()=> {
    const altered=structuredClone(snapshot);
    altered.tempered!.pair=selected.filter(number=>!snapshot.tempered!.pair.includes(number)).slice(0,2);
    expect(isAutoSuppForwardSnapshot(altered)).toBe(true);
    expect(scoreAutoSuppForwardSnapshot(altered,recorded).sourceMatches).toBe(false);
    expect(isAutoSuppForwardSnapshot({...snapshot,tempered:{version:"future",pair:snapshot.tempered!.pair}})).toBe(false);
    const olderPrior=recorded.filter(draw=>portfolioIsoDate(draw.date)<"2026-10-21");
    const legacy=buildAutoSuppForwardSnapshot(olderPrior,olderPrior.slice(-13),selected,"2026-10-21T07:00:00Z",true);
    delete legacy.tempered;
    const audit=auditAutoSuppForwardSnapshots([legacy,snapshot],recorded);
    expect(audit.groups[0].targets).toBe(2);
    expect(audit.groups[0].tempered.targets).toBe(1);
    expect(audit.groups[0].tempered.matchedCurrentMean).toBe(scoreAutoSuppForwardSnapshot(snapshot,recorded).hits.champion);
  });
});
