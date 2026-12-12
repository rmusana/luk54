/* Monthly production reporting — aggregation, identifiers and CSV helpers.
   Production is stored per block and day in growth_rate_entries.
   A tray is 30 eggs; unbundled eggs are reported separately and converted
   to tray equivalents for every total. */

import { todayEAT } from './format.js';

export const EGGS_PER_TRAY = 30;

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const pad2 = (value) => String(value).padStart(2, '0');
const round = (value, digits = 4) => {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
};

export const dateKey = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value || '').slice(0, 10);
};

export const monthOf = (value) => dateKey(value).slice(0, 7);

export function isValidMonth(key) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(key || ''));
}

export function monthLabel(key) {
  if (!isValidMonth(key)) return '—';
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export function monthShortLabel(key) {
  if (!isValidMonth(key)) return '—';
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', {
    month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

export function addMonths(key, delta) {
  if (!isValidMonth(key)) return key;
  const [year, month] = key.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1);
}

export function daysInMonth(key) {
  if (!isValidMonth(key)) return 0;
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthDates(key) {
  const total = daysInMonth(key);
  return Array.from({ length: total }, (_, index) => key + '-' + pad2(index + 1));
}

export function latestMonthWithData(entries) {
  return (entries || []).reduce((latest, row) => {
    const key = monthOf(row.date);
    return key && key > latest ? key : latest;
  }, '');
}

function normalizeEntries(entries) {
  return (entries || [])
    .map((row) => {
      const trays = num(row.production_trays);
      const unbundled = num(row.unbundled_eggs);
      return {
        id: row.id,
        blockId: row.block_id,
        date: dateKey(row.date),
        trays,
        unbundled,
        trayEq: trays + unbundled / EGGS_PER_TRAY,
        eggs: trays * EGGS_PER_TRAY + unbundled,
      };
    })
    .filter((row) => row.date && row.blockId)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function emptyTotals() {
  return { trays: 0, eggs: 0, unbundled: 0, entries: 0, days: 0, avg: 0 };
}

function summarize(rows) {
  const dates = new Set();
  let trays = 0;
  let eggs = 0;
  let unbundled = 0;
  rows.forEach((row) => {
    dates.add(row.date);
    trays += row.trayEq;
    eggs += row.eggs;
    unbundled += row.unbundled;
  });
  const days = dates.size;
  return {
    trays: round(trays),
    eggs: round(eggs),
    unbundled: round(unbundled),
    entries: rows.length,
    days,
    avg: days ? round(trays / days) : 0,
  };
}

export function buildMonthlyReport({ blocks, entries, month, colorByBlock = {} }) {
  const safeMonth = isValidMonth(month) ? month : todayEAT().slice(0, 7);
  const blockList = blocks || [];
  const blockById = new Map(blockList.map((block) => [block.id, block]));
  const all = normalizeEntries(entries);

  const monthTotals = new Map();
  all.forEach((row) => {
    const key = monthOf(row.date);
    if (!key) return;
    if (!monthTotals.has(key)) monthTotals.set(key, []);
    monthTotals.get(key).push(row);
  });
  const summaryByMonth = new Map();
  monthTotals.forEach((rows, key) => summaryByMonth.set(key, summarize(rows)));

  /* Day-to-day movement is always measured against the previous reading for
     the same block, including readings outside the selected month, so the
     first day of a month is not falsely compared to zero. */
  const previousByBlock = new Map();
  const withMovement = all.map((row) => {
    const previous = previousByBlock.get(row.blockId);
    const hasPrevious = previous != null;
    const deltaTrays = hasPrevious ? row.trayEq - previous.trayEq : null;
    const deltaPct = hasPrevious && previous.trayEq > 0
      ? ((row.trayEq - previous.trayEq) / previous.trayEq) * 100
      : null;
    previousByBlock.set(row.blockId, row);
    return { ...row, hasPrevious, deltaTrays, deltaPct };
  });

  const inMonth = withMovement.filter((row) => monthOf(row.date) === safeMonth);
  const totals = summarize(inMonth);

  const recordedDates = new Set(inMonth.map((row) => row.date));
  const today = todayEAT();
  const currentMonth = today.slice(0, 7);
  const calendarDays = daysInMonth(safeMonth);
  let expectedDays = calendarDays;
  if (safeMonth === currentMonth) expectedDays = Number(today.slice(8, 10)) || calendarDays;
  if (safeMonth > currentMonth) expectedDays = 0;
  const displayDates = expectedDays ? monthDates(safeMonth).slice(0, expectedDays) : [];
  const missingDates = displayDates.filter((date) => !recordedDates.has(date));
  const coveragePct = expectedDays ? (recordedDates.size / expectedDays) * 100 : null;

  const byBlockMap = new Map();
  inMonth.forEach((row) => {
    if (!byBlockMap.has(row.blockId)) {
      byBlockMap.set(row.blockId, { rows: [], dates: new Set() });
    }
    const group = byBlockMap.get(row.blockId);
    group.rows.push(row);
    group.dates.add(row.date);
  });
  const byBlock = [...byBlockMap.entries()].map(([blockId, group]) => {
    const block = blockById.get(blockId) || {};
    let trays = 0;
    let eggs = 0;
    let unbundled = 0;
    group.rows.forEach((row) => {
      trays += row.trayEq;
      eggs += row.eggs;
      unbundled += row.unbundled;
    });
    return {
      id: blockId,
      name: block.name || 'Unassigned block',
      color: colorByBlock[blockId] || '#1a5c3e',
      sortOrder: block.sort_order || 0,
      trays: round(trays),
      eggs: round(eggs),
      unbundled: round(unbundled),
      entries: group.rows.length,
      days: group.dates.size,
      avg: round(trays / Math.max(1, group.dates.size)),
      share: totals.trays > 0 ? (trays / totals.trays) * 100 : 0,
    };
  }).sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));

  const daily = [];
  for (let day = 1; day <= expectedDays; day += 1) {
    const date = safeMonth + '-' + pad2(day);
    const rows = inMonth.filter((row) => row.date === date);
    if (!rows.length) continue;
    let trays = 0;
    let eggs = 0;
    const blockRows = rows.map((row) => {
      trays += row.trayEq;
      eggs += row.eggs;
      return {
        id: row.id,
        blockId: row.blockId,
        blockName: (blockById.get(row.blockId) || {}).name || 'Unassigned block',
        trays: round(row.trayEq),
        unbundled: round(row.unbundled),
        eggs: round(row.eggs),
        deltaTrays: row.deltaTrays == null ? null : round(row.deltaTrays),
        deltaPct: row.deltaPct == null ? null : round(row.deltaPct, 1),
      };
    }).sort((a, b) => {
      const aSort = (blockById.get(a.blockId) || {}).sort_order || 0;
      const bSort = (blockById.get(b.blockId) || {}).sort_order || 0;
      return (aSort - bSort) || a.blockName.localeCompare(b.blockName);
    });
    daily.push({
      date,
      day,
      weekday: new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
      trays: round(trays),
      eggs: round(eggs),
      blocks: blockRows,
    });
  }

  let previousRecordedTrays = null;
  daily.forEach((row) => {
    row.deltaTrays = previousRecordedTrays == null ? null : round(row.trays - previousRecordedTrays);
    row.deltaPct = previousRecordedTrays > 0 ? round(((row.trays - previousRecordedTrays) / previousRecordedTrays) * 100, 1) : null;
    previousRecordedTrays = row.trays;
  });

  const prevMonth = addMonths(safeMonth, -1);
  /* Incomplete months are compared on the same reporting days rather than
     against a full previous month, so a missing reading does not masquerade
     as a production decline. */
  const fullPeriod = expectedDays > 0 && expectedDays === calendarDays && missingDates.length === 0;
  const momPartial = !fullPeriod;
  const reportedDays = new Set(inMonth.map((row) => Number(row.date.slice(8, 10))));
  const previous = momPartial
    ? summarize((monthTotals.get(prevMonth) || []).filter((row) => reportedDays.has(Number(row.date.slice(8, 10)))))
    : (summaryByMonth.get(prevMonth) || emptyTotals());
  const momPct = previous.trays > 0 ? ((totals.trays - previous.trays) / previous.trays) * 100 : null;
  const momTrays = previous.trays > 0 ? totals.trays - previous.trays : null;
  const comparisonLabel = momPartial
    ? monthLabel(prevMonth) + ' (same reporting days)'
    : monthLabel(prevMonth);

  const seriesMonths = Array.from({ length: 12 }, (_, index) => addMonths(safeMonth, index - 11));
  const monthlySeries = seriesMonths.map((key) => {
    const summary = summaryByMonth.get(key) || emptyTotals();
    const beforeKey = addMonths(key, -1);
    const before = key === safeMonth ? previous : (summaryByMonth.get(beforeKey) || emptyTotals());
    return {
      month: key,
      label: monthShortLabel(key),
      ...summary,
      momPct: before.trays > 0 ? ((summary.trays - before.trays) / before.trays) * 100 : null,
      selected: key === safeMonth,
    };
  });

  const peak = daily.reduce((best, row) => (!best || row.trays > best.trays ? row : best), null);
  const topBlock = byBlock.reduce((best, row) => (!best || row.trays > best.trays ? row : best), null);
  const contributors = [...byBlock].sort((a, b) => b.trays - a.trays);

  return {
    month: safeMonth,
    label: monthLabel(safeMonth),
    shortLabel: monthShortLabel(safeMonth),
    previousMonth: prevMonth,
    previousLabel: monthLabel(prevMonth),
    comparisonLabel,
    momPartial,
    calendarDays,
    expectedDays,
    coveragePct,
    missingDates,
    displayDates,
    totals,
    previous,
    momPct,
    momTrays,
    byBlock,
    contributors,
    daily,
    monthlySeries,
    peak,
    topBlock,
    blockCount: blockList.length,
    blocksTracked: byBlock.length,
    colorByBlock,
  };
}

export function buildNarrative(report) {
  if (!report.totals.entries) {
    return 'No production has been recorded for ' + report.label + ' yet. Add daily readings in Daily tracking to build this report.';
  }
  const trays = report.totals.trays.toLocaleString('en-US', { maximumFractionDigits: 1 });
  const eggs = report.totals.eggs.toLocaleString('en-US', { maximumFractionDigits: 0 });
  const avg = report.totals.avg.toLocaleString('en-US', { maximumFractionDigits: 1 });
  const blocks = report.blocksTracked;
  const days = report.totals.days;
  const expected = report.expectedDays || report.calendarDays;
  const parts = [
    'In ' + report.label + ', LUK54 recorded ' + trays + ' trays (' + eggs + ' eggs) across '
      + blocks + (blocks === 1 ? ' block' : ' blocks') + ' over ' + days + ' of ' + expected + ' days.',
    'Average output was ' + avg + ' trays per recorded day.',
  ];
  if (report.momPct != null) {
    const magnitude = Math.abs(report.momPct).toFixed(1);
    const direction = report.momPct > 0.05
      ? 'increased by ' + magnitude + '%'
      : report.momPct < -0.05
        ? 'decreased by ' + magnitude + '%'
        : 'was broadly flat';
    parts.push((report.momPartial ? 'Like-for-like production ' : 'Month-over-month production ')
      + direction + ' versus ' + report.comparisonLabel + '.');
  }
  if (report.topBlock && report.topBlock.share > 0) {
    parts.push(report.topBlock.name + ' contributed ' + report.topBlock.share.toFixed(1)
      + '% of the month\'s trays.');
  }
  return parts.join(' ');
}

/* ── Report identity ─────────────────────────────────────────────── */

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').repeat(8);
}

export async function fingerprintReport(report) {
  const canonical = JSON.stringify({
    version: 1,
    month: report.month,
    blocks: report.byBlock.map((block) => [block.id, block.name, round(block.trays, 3), block.days]),
    daily: report.daily.map((day) => [
      day.date,
      day.blocks.map((row) => [row.blockId, round(row.trays, 3), round(row.unbundled, 3)]),
    ]),
  });
  try {
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const bytes = new TextEncoder().encode(canonical);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }
  } catch (error) {
    /* Fall through to the deterministic fallback below. */
  }
  return fnv1a(canonical);
}

export function reportIdFor(month, fingerprint) {
  const code = String(fingerprint || '').slice(0, 10).toUpperCase() || 'PENDING';
  return 'LUK54-PR-' + String(month || '').replace('-', '') + '-' + code;
}

export function formatInTimeZone(date, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date);
}

export function reportTimestamps(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return {
    eat: formatInTimeZone(d, 'Africa/Kampala') + ' EAT',
    utc: formatInTimeZone(d, 'UTC') + ' UTC',
    iso: d.toISOString(),
  };
}

export function reportFileBase(report) {
  return 'LUK54-Production-' + report.month;
}

/* ── CSV ─────────────────────────────────────────────────────────── */

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function csvText(rows) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function dailyCsv(report) {
  const rows = [[
    'Date', 'Weekday', 'Block', 'Trays', 'Unbundled eggs', 'Total eggs',
    'Change (trays)', 'Change (%)', 'Day total trays', 'Day total eggs',
  ]];
  report.daily.forEach((day) => {
    day.blocks.forEach((row) => {
      rows.push([
        day.date,
        day.weekday,
        row.blockName,
        round(row.trays, 2),
        round(row.unbundled, 2),
        round(row.eggs, 2),
        row.deltaTrays == null ? '' : round(row.deltaTrays, 2),
        row.deltaPct == null ? '' : round(row.deltaPct, 2),
        round(day.trays, 2),
        round(day.eggs, 2),
      ]);
    });
  });
  return csvText(rows);
}

export function monthlyCsv(report) {
  const rows = [[
    'Month', 'Trays', 'Total eggs', 'Unbundled eggs', 'Entries',
    'Days recorded', 'Average trays per recorded day', 'Month-over-month (%)',
  ]];
  report.monthlySeries.forEach((row) => {
    rows.push([
      row.month,
      round(row.trays, 2),
      round(row.eggs, 2),
      round(row.unbundled, 2),
      row.entries,
      row.days,
      round(row.avg, 2),
      row.momPct == null ? '' : round(row.momPct, 2),
    ]);
  });
  return csvText(rows);
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadCsv(filename, text) {
  downloadBlob(filename, new Blob([text], { type: 'text/csv;charset=utf-8' }));
}
