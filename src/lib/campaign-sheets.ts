export function campaignSheetsUrl() {
  const url = process.env.CAMPAIGN_SHEETS_WEB_APP_URL;
  return url && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ? url : null;
}

export async function callCampaignSheets(url: string, payload: object): Promise<unknown> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
