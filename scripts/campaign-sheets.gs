const SPREADSHEET_ID = 'REPLACE_WITH_SPREADSHEET_ID';
const DASHBOARD_TOKEN_SHA256 = 'REPLACE_WITH_DASHBOARD_TOKEN_SHA256';
const MAX_COUNT = 2147483647;

function doPost(event) {
  try {
    if (!event.postData || event.postData.length > 131072) return json({ ok: false });
    const input = JSON.parse(event.postData.contents);
    if (input && input.action) return json(dashboard(input));
    if (!valid(input)) return json({ ok: false });
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      return json(store(input));
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(String(error));
    return json({ ok: false });
  }
}

function dashboard(input) {
  if (typeof input.token !== 'string' || !/^[a-f0-9]{64}$/.test(input.token) ||
      !/^[a-f0-9]{64}$/.test(DASHBOARD_TOKEN_SHA256)) return { ok: false };
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input.token)
    .map((byte) => (byte & 255).toString(16).padStart(2, '0')).join('');
  if (digest !== DASHBOARD_TOKEN_SHA256 || !validDay(input.day)) return { ok: false };

  if (input.action === 'dashboard-read') {
    const result = Sheets.Spreadsheets.Values.batchGet(SPREADSHEET_ID, {
      ranges: ["'Báo cáo'!A2:K", "'Đối chiếu'!A2:D"],
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    }).valueRanges;
    const day = Date.parse(input.day + 'T00:00:00Z') / 86400000 + 25569;
    const reports = (result[0].values || []).filter((row) =>
      (row[1] === day || row[1] === day - 1) &&
      typeof row[2] === 'string' && row[2].trim() &&
      typeof row[0] === 'number' && numberOrNull(row[4]) !== null)
      .map((row) => ({
        dayOffset: row[1] - day,
        team: row[2],
        timestamp: row[0],
        received: row[4],
        personnel: numberOrNull(row[8]),
        personnelDetails: typeof row[10] === 'string' ? row[10] : '',
      }));
    const settings = (result[1].values || []).filter((row) =>
      row[0] === input.day && typeof row[1] === 'string' && row[1].trim())
      .map((row) => ({
        team: row[1],
        target: numberOrNull(row[2]),
        previousReceived: numberOrNull(row[3]),
      }));
    return { ok: true, reports, settings };
  }

  if (input.action !== 'dashboard-save' || typeof input.team !== 'string' ||
      !input.team.trim() || input.team.trim().length > 120 ||
      !['target', 'previousReceived'].includes(input.field) ||
      !(input.value === null || (Number.isInteger(input.value) && input.value >= 0 && input.value <= MAX_COUNT)))
    return { ok: false };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = Sheets.Spreadsheets.Values.batchGet(SPREADSHEET_ID, {
      ranges: ["'Đối chiếu'!A2:D"],
      valueRenderOption: 'UNFORMATTED_VALUE',
    }).valueRanges[0].values || [];
    const key = teamKey(input.team);
    const index = rows.findIndex((row) => row[0] === input.day && teamKey(row[1] || '') === key);
    const existing = rows[index] || [];
    const target = input.field === 'target' ? input.value : numberOrNull(existing[2]);
    const previous = input.field === 'previousReceived' ? input.value : numberOrNull(existing[3]);
    const updated = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
    const values = [input.day, input.team.trim(), target, previous, updated].map((value) => cell(value));
    const tab = sheetProperties().find(({ title }) => title === 'Đối chiếu');
    if (!tab) throw new Error('Missing comparison sheet tab');
    const write = index === -1
      ? append(tab.sheetId, [values])
      : { updateCells: {
          start: { sheetId: tab.sheetId, rowIndex: index + 1, columnIndex: 0 },
          rows: [{ values }],
          fields: 'userEnteredValue',
        } };
    Sheets.Spreadsheets.batchUpdate({ requests: [write] }, SPREADSHEET_ID);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function teamKey(name) {
  return String(name).trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
}

function numberOrNull(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function sheetProperties() {
  return Sheets.Spreadsheets.get(SPREADSHEET_ID, {
    fields: 'sheets(properties(sheetId,title))',
  }).sheets.map((sheet) => sheet.properties);
}

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function valid(input) {
  const count = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_COUNT;
  const name = (value) => typeof value === 'string' && Boolean(value.trim()) && value.length <= 120;
  if (!input || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestId) ||
      !validDay(input.day) ||
      !name(input.team) || !(input.target === null || count(input.target)) ||
      !(input.personnel === null || count(input.personnel)) ||
      (input.personnelDetails !== undefined &&
        (typeof input.personnelDetails !== 'string' || input.personnelDetails.trim().length > 500)) ||
      (input.reporter !== undefined &&
        (typeof input.reporter !== 'string' || input.reporter.trim().length > 240)) ||
      !Array.isArray(input.points) || input.points.length < 1 || input.points.length > 200 ||
      !input.points.every((point) => point && name(point.name) && count(point.received))) return false;
  const names = input.points.map((point) => point.name.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase());
  return new Set(names).size === names.length;
}

function store(input) {
  const id = input.requestId.toLowerCase();
  const metadataKey = 'campaign_' + id;
  const personnelDetails = (input.personnelDetails || '').trim();
  const reporter = (input.reporter || '').trim();
  const canonical = {
    day: input.day, team: input.team.trim(), target: input.target, personnel: input.personnel,
    points: input.points.map(({ name, received }) => ({ name: name.trim(), received })),
    ...(personnelDetails ? { personnelDetails } : {}),
    ...(reporter ? { reporter } : {}),
  };
  const fingerprint = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(canonical)),
  );
  const found = Sheets.Spreadsheets.DeveloperMetadata.search({
    dataFilters: [{ developerMetadataLookup: { metadataKey, visibility: 'PROJECT' } }],
  }, SPREADSHEET_ID).matchedDeveloperMetadata || [];
  if (found.length) {
    return { ok: found[0].developerMetadata.metadataValue === fingerprint, id: input.requestId };
  }

  const properties = sheetProperties();
  const reports = properties.find(({ title }) => title === 'Báo cáo');
  const details = properties.find(({ title }) => title === 'Từng điểm');
  if (!reports || !details) throw new Error('Missing campaign sheet tabs');

  const day = Date.parse(canonical.day + 'T00:00:00Z') / 86400000 + 25569;
  const timestamp = (Date.now() + 7 * 3600000) / 86400000 + 25569;
  const total = canonical.points.reduce((sum, point) => sum + point.received, 0);
  const target = canonical.target;
  const report = [
    cell(timestamp, 'DATE_TIME', 'dd/MM/yyyy HH:mm:ss'),
    cell(day, 'DATE', 'dd/MM/yyyy'),
    cell(canonical.team),
    cell(canonical.points.length),
    cell(total),
    cell(target),
    cell(target === null ? null : total - target),
    target > 0 ? cell(total / target, 'PERCENT', '0.00%') : {},
    cell(canonical.personnel),
    cell(id),
    cell(personnelDetails || null),
    cell(reporter || null),
  ];
  const points = canonical.points.map(({ name, received }) =>
    [cell(day, 'DATE', 'dd/MM/yyyy'), cell(canonical.team), cell(name), cell(received), cell(id)],
  );
  Sheets.Spreadsheets.batchUpdate({
    requests: [
      append(reports.sheetId, [report]),
      append(details.sheetId, points),
      { createDeveloperMetadata: { developerMetadata: {
        metadataKey, metadataValue: fingerprint, visibility: 'PROJECT', location: { spreadsheet: true },
      } } },
    ],
  }, SPREADSHEET_ID);
  return { ok: true, id: input.requestId };
}

function cell(value, type, pattern) {
  if (value === null) return {};
  const data = { userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value } };
  if (type) data.userEnteredFormat = { numberFormat: { type, pattern } };
  return data;
}

function append(sheetId, rows) {
  return { appendCells: {
    sheetId, rows: rows.map((values) => ({ values })), fields: 'userEnteredValue,userEnteredFormat.numberFormat',
  } };
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
