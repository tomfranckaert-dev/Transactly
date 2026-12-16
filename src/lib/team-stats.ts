/**
 * Kantoor: the same KPIs as everywhere (metrics.ts), split per makelaar. A deal without a makelaar
 * lands in "Niet toegewezen", so the rows always add up to the office total.
 */
import { computeMetrics, type MetricDeal } from "./metrics";
import type { ISODate } from "./dates";

export interface AgentRow { id: string; name: string; active: number; pipelineValue: number; courtageExpectedThisMonth: number; soldThisQuarter: number; viewingsToday: number }
type TeamDeal = MetricDeal & { id: string; agent_id?: string | null };

export function agentRows(deals: TeamDeal[], team: { id: string; name: string; role?: string }[], viewingsToday: { deal_id: string }[], today: ISODate): AgentRow[] {
  const agentOf = new Map(deals.map((d) => [d.id, d.agent_id ?? null]));
  const known = new Set(team.map((t) => t.id));
  const row = (id: string, name: string, own: TeamDeal[]): AgentRow => {
    const m = computeMetrics(own, [], today);
    const ids = new Set(own.map((d) => d.id));
    return { id, name, active: m.activeDeals, pipelineValue: m.pipelineValue, courtageExpectedThisMonth: m.courtageExpectedThisMonth, soldThisQuarter: m.soldThisQuarter, viewingsToday: viewingsToday.filter((v) => ids.has(v.deal_id)).length };
  };
  const rows = team.filter((t) => t.role !== "assistent").map((t) => row(t.id, t.name, deals.filter((d) => agentOf.get(d.id) === t.id)));
  const loose = deals.filter((d) => !d.agent_id || !known.has(d.agent_id));
  if (loose.length > 0) rows.push(row("geen", "Niet toegewezen", loose));
  return rows;
}
