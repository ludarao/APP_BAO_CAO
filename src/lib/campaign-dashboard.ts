import { z } from "zod";
import { campaignDay, campaignTeams, MAX_COUNT } from "./campaign";

const team = z.string().trim().min(1).max(120);
const count = z.number().int().min(0);
export const campaignBaselineDay = "2026-11-30";
export const campaignReferenceReports = z.record(campaignDay, z.record(team, z.object({
  received: count,
  target: count.optional(),
  personnel: count.optional(),
})));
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

export function campaignDashboardRows(
  data: z.infer<typeof campaignSheetData>,
  day: string,
  reference: z.infer<typeof campaignReferenceReports> = {},
) {
  const teams = new Map(campaignTeams.map((name) => [campaignTeamKey(name), name as string]));
  const previousDay = previousCampaignDay(day);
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
    const currentReference = reference[day]?.[name];
    const previousReference = reference[previousDay]?.[name];
    return {
      key, team: name,
      received: current?.received ?? currentReference?.received ?? null,
      receivedFromReference: !current && currentReference !== undefined,
      previousReceived: previous?.received ?? setting?.previousReceived ?? previousReference?.received ?? null,
      previousReported: previous !== undefined,
      previousFromReference: !previous && setting?.previousReceived == null && previousReference !== undefined,
      previousOverride: setting?.previousReceived ?? null,
      baselineReceived: day > campaignBaselineDay ? reference[campaignBaselineDay]?.[name]?.received ?? null : null,
      target: setting?.target ?? currentReference?.target ?? null,
      targetOverride: setting?.target ?? null,
      personnel: current ? current.personnel : currentReference?.personnel ?? null,
      personnelDetails: current?.personnelDetails ?? "",
    };
  });
}

export type CampaignDashboardRow = ReturnType<typeof campaignDashboardRows>[number];
export type CampaignComparisonInput = z.infer<typeof campaignComparisonInput>;
