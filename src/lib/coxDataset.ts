// (Re-included to ensure freq_total_norm & time_since_last_norm are present by default)
import { Draw } from "../types";
const DEFAULT_GROUPS: number[][] = [
  [1,2,3],[4,5,6],[7,8,9],[10,11,12],[13,14,15],[16,17,18],[19,20,21],[22,23,24],
  [25,26,27],[28,29,30],[31,32,33],[34,35,36],[37,38,39],[40,41,42],[43,44,45],
];
export type Tabular = { columns: string[]; rows: (number | string | boolean | null)[][] };
export interface CoxCovariateConfig {
  useOdd?: boolean;
  useLow?: boolean;
  useGroups?: boolean;
  dropFirstGroup?: boolean;
  usePrevGap?: boolean;
  useHot6?: boolean;
  useHot12?: boolean;
  useHot24?: boolean;
  useHot36?: boolean;
  useStrataByZone?: boolean;
  useFreq?: boolean;
  useRecency?: boolean;
}
/**
 * Builds the per-number spell dataset for the Cox model.
 *
 * Every covariate is computed AS OF THE START of the spell it describes, using
 * only draws that happened before that spell (no look-ahead). The "now" rows use
 * the full history. Note that `time_since_last_norm` is identically 0 at every
 * spell start (a spell starts right after a hit), so the fitter drops it as a
 * zero-variance column: elapsed time is already the model's time scale.
 */
export function buildCoxDataset(history: Draw[], groups: number[][] = DEFAULT_GROUPS, cfg: CoxCovariateConfig = {}): { dataset: Tabular; now: Tabular } {
  const { useOdd=true,useLow=true,useGroups=true,dropFirstGroup=true,usePrevGap=true,useHot6=false,useHot12=false,useHot24=false,useHot36=false,useStrataByZone=false,useFreq=true,useRecency=true } = cfg;
  const L=history.length;
  const presentAt=(d:Draw,n:number)=>d.main.includes(n)||d.supp.includes(n);
  const groupOf=(n:number)=>groups.findIndex(g=>g.includes(n));
  // hit[n][t] = 1 when number n appears in draw t; prefix[n][t] = hits in draws [0, t)
  const prefix:number[][]=Array.from({length:46},()=>new Array(L+1).fill(0));
  for(let n=1;n<=45;n++) for(let t=0;t<L;t++) prefix[n][t+1]=prefix[n][t]+(presentAt(history[t],n)?1:0);
  const totalHitsBefore=(n:number,asOf:number)=>prefix[n][asOf];
  const timeSinceLastBefore=(n:number,asOf:number)=>{for(let i=asOf-1;i>=0;i--) if(presentAt(history[i],n)) return asOf-1-i; return asOf;};
  const hitsInLastBefore=(n:number,W:number,asOf:number)=>{const w=Math.max(1,Math.min(W,asOf)); return (prefix[n][asOf]-prefix[n][Math.max(0,asOf-W)])/w;};
  const baseCols=["duration","event","number"];
  const extra:string[]=[];
  if(useOdd)extra.push("odd");
  if(useLow)extra.push("low");
  if(usePrevGap)extra.push("prev_gap");
  if(useHot6)extra.push("hot6");
  if(useHot12)extra.push("hot12");
  if(useHot24)extra.push("hot24");
  if(useHot36)extra.push("hot36");
  if(useFreq)extra.push("freq_total_norm");
  if(useRecency)extra.push("time_since_last_norm");
  let groupCols:string[]=[]; let strataCol:string|null=null;
  if(useStrataByZone) strataCol="zone"; else if(useGroups){ const dummies=groups.map((_,i)=>`group_z${i+1}`); groupCols=dropFirstGroup?dummies.slice(1):dummies; }
  const allCols=[...baseCols,...extra,...(strataCol?[strataCol]:[]),...groupCols];
  const covariates=(n:number,asOf:number,prevGap:number):(number|string|boolean|null)[]=>{
    const row:any[]=[];
    if(useOdd)row.push(n%2?1:0);
    if(useLow)row.push(n<=22?1:0);
    if(usePrevGap)row.push(prevGap);
    if(useHot6)row.push(hitsInLastBefore(n,6,asOf));
    if(useHot12)row.push(hitsInLastBefore(n,12,asOf));
    if(useHot24)row.push(hitsInLastBefore(n,24,asOf));
    if(useHot36)row.push(hitsInLastBefore(n,36,asOf));
    if(useFreq)row.push(totalHitsBefore(n,asOf)/Math.max(1,asOf));
    if(useRecency)row.push(timeSinceLastBefore(n,asOf)/Math.max(1,asOf));
    if(strataCol){ row.push(groupOf(n)+1); }
    else if(groupCols.length){
      const gk=groupOf(n);
      if(dropFirstGroup){ for(let i=1;i<groups.length;i++) row.push(i===gk?1:0); }
      else { for(let i=0;i<groups.length;i++) row.push(i===gk?1:0); }
    }
    return row;
  };
  const rows:(number|string|boolean|null)[][]=[];
  for(let n=1;n<=45;n++){
    let last:number|null=null; let prevGap=0;
    for(let t=0;t<L;t++){
      if(presentAt(history[t],n)){
        const start=last===null?0:last+1; const duration=t-start+1;
        if(duration>0){
          rows.push([duration,1,n,...covariates(n,start,prevGap)]); prevGap=duration;
        }
        last=t;
      }
    }
    // Right-censored spell still open at the end of the history
    const start=last===null?0:last+1; const duration=L-start;
    if(L>0 && duration>0) rows.push([duration,0,n,...covariates(n,start,prevGap)]);
  }
  const nowCols=["number",...extra,...(strataCol?[strataCol]:[]),...groupCols];
  const nowRows:(number|string|boolean|null)[][]=[];
  for(let n=1;n<=45;n++){
    // prev_gap = length of the last COMPLETED spell, same definition as in training rows
    let last:number|null=null; let prevGap=0;
    for(let t=0;t<L;t++){ if(presentAt(history[t],n)){ prevGap=t-(last===null?-1:last); last=t; } }
    nowRows.push([n,...covariates(n,L,prevGap)]);
  }
  return { dataset:{columns:allCols,rows}, now:{columns:nowCols,rows:nowRows} };
}
