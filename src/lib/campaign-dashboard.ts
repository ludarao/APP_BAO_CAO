import { z } from "zod";
import { campaignDay, campaignTeams, MAX_COUNT } from "./campaign";

const team = z.string().trim().min(1).max(120);
const count = z.number().int().min(0);
export const campaignComparisonInput = z.object({
  day: campaignDay,
  team,
  field: z.enum(["target", "previousReceived"]),
  value: count.max(MAX_COUNT).nullable(),
});

const report = z.object({
  team,
  dayOffset: z.union([z.literal(0), z.literal(-1)]),
  received: count,
  timestamp: z.number(),
  personnel: count.nullable(),
  personnelDetails: z.string(),
});
const settings = z.object({
  team, target: count.nullable(), previousReceived: count.nullable(),
});
export const campaignSheetData = z.object({
  ok: z.literal(true),
  reports: z.array(report),
  settings: z.array(settings),
});

export const campaignTeamKey = (name: string) =>
  name.trim().normalize("NFC").replace(/\s+/g, " ").toLocaleLowerCase("vi");

export function previousCampaignDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function campaignDashboardRows(data: z.infer<typeof campaignSheetData>) {
  const teams = new Map(campaignTeams.map((name) => [campaignTeamKey(name), name as string]));
  const latest = new Map<string, z.infer<typeof report>>();
  const overrides = new Map<string, z.infer<typeof settings>>();
  for (const row of data.reports) {
    const key = campaignTeamKey(row.team);
    if (!teams.has(key)) teams.set(key, row.team);
    const id = `${row.dayOffset}:${key}`;
    const previous = latest.get(id);
    if (!previous || row.timestamp >= previous.timestamp) latest.set(id, row);
  }
  for (const row of data.settings) {
    const key = campaignTeamKey(row.team);
    if (!teams.has(key)) teams.set(key, row.team);
    overrides.set(key, row);
  }
  return Array.from(teams, ([key, name]) => {
    const current = latest.get(`0:${key}`);
    const previous = latest.get(`-1:${key}`);
    const setting = overrides.get(key);
    return {
      key, team: name,
      received: current?.received ?? null,
      previousReceived: previous?.received ?? setting?.previousReceived ?? null,
      previousReported: previous !== undefined,
      target: setting?.target ?? null,
      personnel: current?.personnel ?? null,
      personnelDetails: current?.personnelDetails ?? "",
    };
  });
}

export type CampaignDashboardRow = ReturnType<typeof campaignDashboardRows>[number];
export type CampaignComparisonInput = z.infer<typeof campaignComparisonInput>;
