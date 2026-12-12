/* Styled Excel workbook for the monthly production report.
   Loaded on demand so the ExcelJS bundle is never part of the main app. */

import { EGGS_PER_TRAY, downloadBlob, reportFileBase } from './productionReport.js';

const BRAND = 'FF1A5C3E';
const BRAND_DARK = 'FF0F2E22';
const GOLD = 'FFA16207';
const CREAM = 'FFFAF8F5';
const SUBTLE = 'FFF2EDE6';
const INK = 'FF141916';
const MUTED = 'FF6B7280';
const BORDER = 'FFD7CBBC';
const SELECTED = 'FFEAF4EE';
const WHITE = 'FFFFFFFF';

const FONT = 'Calibri';
const numFmt = '#,##0.0';
const intFmt = '#,##0';
const pctFmt = '0.0"%"';
const shareFmt = '0.0%';

function fill(color) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
}

function box(cell, color = BORDER) {
  const side = { style: 'thin', color: { argb: color } };
  cell.border = { top: side, left: side, bottom: side, right: side };
}

function title(sheet, range, text, options = {}) {
  sheet.mergeCells(range);
  const cell = sheet.getCell(range.split(':')[0]);
  cell.value = text;
  cell.font = {
    name: FONT,
    size: options.size || 16,
    bold: true,
    color: { argb: options.color || WHITE },
  };
  cell.fill = fill(options.background || BRAND);
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(cell.row).height = options.height || 30;
}

function section(sheet, range, text) {
  sheet.mergeCells(range);
  const cell = sheet.getCell(range.split(':')[0]);
  cell.value = text;
  cell.font = { name: FONT, size: 10, bold: true, color: { argb: BRAND } };
  cell.fill = fill(SUBTLE);
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(cell.row).height = 20;
}

function headerRow(sheet, rowNumber, headers, widths) {
  const row = sheet.getRow(rowNumber);
  headers.forEach((label, index) => {
    const cell = row.getCell(index + 1);
    cell.value = label;
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: WHITE } };
    cell.fill = fill(BRAND);
    cell.alignment = {
      vertical: 'middle',
      horizontal: index === 0 ? 'left' : 'right',
      wrapText: true,
    };
    box(cell, BRAND);
  });
  row.height = 28;
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
}

function bodyRow(sheet, rowNumber, values, options = {}) {
  const row = sheet.getRow(rowNumber);
  values.forEach((value, index) => {
    const cell = row.getCell(index + 1);
    cell.value = value;
    cell.font = {
      name: FONT,
      size: 10,
      bold: Boolean(options.bold),
      color: { argb: options.color || INK },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: index === 0 ? 'left' : 'right',
      wrapText: false,
    };
    box(cell);
    if (options.fill) cell.fill = fill(options.fill);
  });
  return row;
}

function dataRowStyle(row, formats) {
  formats.forEach((format, index) => {
    if (format) row.getCell(index + 1).numFmt = format;
  });
  row.height = 20;
}

function setupPage(sheet, area, titleRows) {
  sheet.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: area,
    printTitlesRow: titleRows,
    margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.2, footer: 0.2 },
  };
  sheet.headerFooter.oddFooter = '&L&8LUK54 · Monthly Egg Production Report&R&8Page &P of &N';
}

function reportDetails(sheet, startRow, meta) {
  const rows = [
    ['Report ID', meta.reportId],
    ['Report month', meta.monthLabel],
    ['Generated (EAT)', meta.generatedEAT],
    ['Generated (UTC)', meta.generatedUTC],
    ['Prepared by', meta.preparedBy],
    ['Role', meta.roleLabel],
    ['Data source', 'LUK54 live records · growth_rate_entries'],
    ['SHA-256 fingerprint', meta.fingerprint || 'Pending'],
  ];
  rows.forEach(([label, value], index) => {
    const rowNumber = startRow + index;
    const labelCell = sheet.getCell('A' + rowNumber);
    labelCell.value = label;
    labelCell.font = { name: FONT, size: 10, bold: true, color: { argb: MUTED } };
    labelCell.alignment = { vertical: 'top' };
    sheet.mergeCells('B' + rowNumber + ':F' + rowNumber);
    const valueCell = sheet.getCell('B' + rowNumber);
    valueCell.value = value;
    valueCell.font = { name: FONT, size: 10, color: { argb: INK } };
    valueCell.alignment = { vertical: 'top', wrapText: true };
    box(labelCell);
    box(valueCell);
    sheet.getRow(rowNumber).height = label === 'SHA-256 fingerprint' ? 30 : 19;
  });
}

export async function downloadProductionWorkbook(report, meta) {
  const module = await import('exceljs');
  const ExcelJS = module.default || module;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LUK54 · Jalo Dream Farm';
  workbook.lastModifiedBy = meta.preparedBy || 'LUK54';
  workbook.created = meta.generatedAt instanceof Date ? meta.generatedAt : new Date();
  workbook.modified = workbook.created;
  workbook.properties.title = 'Monthly Egg Production Report';
  workbook.properties.subject = report.label;
  workbook.properties.description = 'Production report generated from LUK54 live records.';
  if (workbook.calcProperties) workbook.calcProperties.fullCalcOnLoad = true;

  /* ── Report sheet ─────────────────────────────────────────────── */
  const reportSheet = workbook.addWorksheet('Report', {
    properties: { tabColor: { argb: BRAND }, defaultRowHeight: 19 },
  });
  [28, 22, 20, 20, 18, 18, 18].forEach((width, index) => {
    reportSheet.getColumn(index + 1).width = width;
  });
  title(reportSheet, 'A1:F1', 'LUK54  ·  JALO DREAM FARM', { size: 16 });
  title(reportSheet, 'A2:F2', 'MONTHLY EGG PRODUCTION REPORT', {
    size: 11, background: CREAM, color: BRAND, height: 24,
  });
  reportSheet.mergeCells('A3:F3');
  const subtitle = reportSheet.getCell('A3');
  subtitle.value = report.label + '  ·  ' + report.blocksTracked + ' blocks  ·  '
    + report.totals.days + ' recorded days';
  subtitle.font = { name: FONT, size: 10, italic: true, color: { argb: MUTED } };
  subtitle.alignment = { vertical: 'middle', indent: 1 };

  section(reportSheet, 'A5:F5', 'EXECUTIVE SUMMARY');
  reportSheet.mergeCells('A6:F7');
  const narrative = reportSheet.getCell('A6');
  narrative.value = meta.narrative;
  narrative.font = { name: FONT, size: 10, color: { argb: INK } };
  narrative.alignment = { vertical: 'top', wrapText: true, indent: 1 };
  box(narrative);
  reportSheet.getRow(6).height = 24;
  reportSheet.getRow(7).height = 24;

  section(reportSheet, 'A9:F9', 'KEY METRICS');
  headerRow(reportSheet, 10, ['Metric', 'Value', 'Unit', 'Detail'], [28, 22, 20, 20, 18, 18, 18]);

  const metrics = [
    ['Total production', Number(report.totals.trays.toFixed(2)), 'trays',
      Number(report.totals.eggs.toFixed(0)).toLocaleString('en-US') + ' eggs'],
    ['Average per recorded day', Number(report.totals.avg.toFixed(2)), 'trays',
      report.totals.days + ' recorded days'],
    [report.momPartial ? 'Like-for-like change' : 'Month-over-month change',
      report.momPct == null ? '—' : Number(report.momPct.toFixed(2)), '%',
      report.momPct == null ? 'No previous month data' : 'vs ' + report.comparisonLabel],
    ['Blocks tracked', report.blocksTracked, 'blocks',
      report.contributors.map((block) => block.name).join(' · ') || 'None'],
    ['Data coverage', report.coveragePct == null ? '—' : Number(report.coveragePct.toFixed(1)), '%',
      report.totals.days + ' of ' + (report.expectedDays || report.calendarDays) + ' days recorded'],
    ['Peak production day', report.peak ? report.peak.day : '—', report.peak ? 'day' : '',
      report.peak ? Number(report.peak.trays.toFixed(1)).toLocaleString('en-US') + ' trays' : 'No readings'],
  ];
  metrics.forEach((values, index) => {
    const row = bodyRow(reportSheet, 11 + index, values);
    if (index % 2 === 1) {
      row.eachCell((cell) => { cell.fill = fill(CREAM); });
    }
    dataRowStyle(row, [null, numFmt, null, null]);
  });

  section(reportSheet, 'A18:F18', 'REPORT DETAILS');
  reportDetails(reportSheet, 19, meta);

  section(reportSheet, 'A29:F29', 'DATA COMPLETENESS');
  reportSheet.mergeCells('A30:F30');
  const completeness = reportSheet.getCell('A30');
  completeness.value = report.missingDates.length
    ? 'Missing readings: ' + report.missingDates.join(', ')
      + (report.missingDates.length > 15 ? ' …' : '')
    : (report.expectedDays ? 'Every day in the reporting period has at least one reading.' : 'No reporting days yet for this month.');
  completeness.font = { name: FONT, size: 10, color: { argb: INK } };
  completeness.alignment = { vertical: 'top', wrapText: true, indent: 1 };
  box(completeness);
  reportSheet.getRow(30).height = Math.min(60, 18 + report.missingDates.length * 2);

  section(reportSheet, 'A32:F32', 'AUTHENTICITY & VERIFICATION');
  reportSheet.mergeCells('A33:F33');
  const verification = reportSheet.getCell('A33');
  verification.value = 'This report was generated directly from LUK54 production records. The report ID and '
    + 'SHA-256 fingerprint change whenever the underlying month data changes. Scan the QR code to open LUK54.';
  verification.font = { name: FONT, size: 9, italic: true, color: { argb: MUTED } };
  verification.alignment = { vertical: 'top', wrapText: true, indent: 1 };

  if (meta.qrDataUrl) {
    try {
      const base64 = String(meta.qrDataUrl).replace(/^data:image\/png;base64,/, '');
      const imageId = workbook.addImage({ base64, extension: 'png' });
      reportSheet.addImage(imageId, {
        tl: { col: 5.4, row: 17.2 },
        ext: { width: 108, height: 108 },
      });
      reportSheet.getCell('G18').value = 'Scan to open LUK54';
      reportSheet.getCell('G18').font = { name: FONT, size: 8, color: { argb: MUTED } };
    } catch (error) {
      /* A QR image is a nice-to-have; never fail the export for it. */
    }
  }

  setupPage(reportSheet, 'A1:G34', '1:3');
  reportSheet.views = [{ state: 'frozen', ySplit: 3 }];

  /* ── Monthly Summary ──────────────────────────────────────────── */
  const monthly = workbook.addWorksheet('Monthly Summary', {
    properties: { tabColor: { argb: 'FF2563EB' }, defaultRowHeight: 19 },
  });
  title(monthly, 'A1:G1', 'MONTHLY PRODUCTION SUMMARY', { size: 13 });
  monthly.mergeCells('A2:G2');
  monthly.getCell('A2').value = 'Rolling 12 months ending ' + report.label + '  ·  Trays include unbundled eggs at 30 eggs per tray.'
    + (report.momPartial ? '  ·  Incomplete months compare the same reporting days.' : '');
  monthly.getCell('A2').font = { name: FONT, size: 9, italic: true, color: { argb: MUTED } };
  monthly.getCell('A2').alignment = { indent: 1 };

  headerRow(monthly, 4, [
    'Month', 'Trays', 'Total eggs', 'Entries', 'Days recorded', 'Avg trays / day', 'Month-over-month',
  ], [18, 16, 16, 12, 15, 18, 18]);

  report.monthlySeries.forEach((row, index) => {
    const rowNumber = 5 + index;
    const values = [
      row.label,
      Number(row.trays.toFixed(2)),
      Number(row.eggs.toFixed(0)),
      row.entries,
      row.days,
      { formula: 'IF(E' + rowNumber + '>0,B' + rowNumber + '/E' + rowNumber + ',0)' },
      index === 0
        ? (row.momPct == null ? '—' : Number((row.momPct / 100).toFixed(6)))
        : { formula: 'IF(B' + (rowNumber - 1) + '>0,(B' + rowNumber + '-B' + (rowNumber - 1) + ')/B' + (rowNumber - 1) + ',"")' },
    ];
    const styled = bodyRow(monthly, rowNumber, values, { bold: row.selected, fill: row.selected ? SELECTED : null });
    dataRowStyle(styled, [null, numFmt, intFmt, intFmt, intFmt, numFmt, shareFmt]);
  });

  const totalRowNumber = 5 + report.monthlySeries.length;
  const totalStyled = bodyRow(monthly, totalRowNumber, [
    'Total',
    { formula: 'SUM(B5:B' + (totalRowNumber - 1) + ')' },
    { formula: 'SUM(C5:C' + (totalRowNumber - 1) + ')' },
    { formula: 'SUM(D5:D' + (totalRowNumber - 1) + ')' },
    { formula: 'SUM(E5:E' + (totalRowNumber - 1) + ')' },
    { formula: 'IF(E' + totalRowNumber + '>0,B' + totalRowNumber + '/E' + totalRowNumber + ',0)' },
    '',
  ], { bold: true, fill: CREAM });
  dataRowStyle(totalStyled, [null, numFmt, intFmt, intFmt, intFmt, numFmt, shareFmt]);

  monthly.autoFilter = 'A4:G' + (totalRowNumber - 1);
  monthly.views = [{ state: 'frozen', ySplit: 4 }];
  setupPage(monthly, 'A1:G' + totalRowNumber, '1:4');

  /* ── Block Breakdown ──────────────────────────────────────────── */
  const blocksSheet = workbook.addWorksheet('Block Breakdown', {
    properties: { tabColor: { argb: 'FFA16207' }, defaultRowHeight: 19 },
  });
  title(blocksSheet, 'A1:G1', 'BLOCK PERFORMANCE  ·  ' + report.label.toUpperCase(), { size: 13 });
  blocksSheet.mergeCells('A2:G2');
  blocksSheet.getCell('A2').value = 'Blocks without readings in this month are excluded. Share is calculated against the month total.';
  blocksSheet.getCell('A2').font = { name: FONT, size: 9, italic: true, color: { argb: MUTED } };
  blocksSheet.getCell('A2').alignment = { indent: 1 };

  headerRow(blocksSheet, 4, [
    'Block', 'Trays', 'Unbundled eggs', 'Total eggs', 'Days recorded', 'Avg trays / day', 'Share of month',
  ], [24, 16, 18, 16, 15, 18, 16]);

  report.byBlock.forEach((block, index) => {
    const rowNumber = 5 + index;
    const styled = bodyRow(blocksSheet, rowNumber, [
      block.name,
      Number(block.trays.toFixed(2)),
      Number(block.unbundled.toFixed(0)),
      Number(block.eggs.toFixed(0)),
      block.days,
      { formula: 'IF(E' + rowNumber + '>0,B' + rowNumber + '/E' + rowNumber + ',0)' },
      { formula: 'IF($B$' + (5 + report.byBlock.length) + '>0,B' + rowNumber + '/$B$' + (5 + report.byBlock.length) + ',0)' },
    ]);
    dataRowStyle(styled, [null, numFmt, intFmt, intFmt, intFmt, numFmt, shareFmt]);
  });

  const blockTotalRow = 5 + report.byBlock.length;
  const blockTotal = bodyRow(blocksSheet, blockTotalRow, [
    'Total',
    { formula: 'SUM(B5:B' + (blockTotalRow - 1) + ')' },
    { formula: 'SUM(C5:C' + (blockTotalRow - 1) + ')' },
    { formula: 'SUM(D5:D' + (blockTotalRow - 1) + ')' },
    { formula: 'SUM(E5:E' + (blockTotalRow - 1) + ')' },
    { formula: 'IF(E' + blockTotalRow + '>0,B' + blockTotalRow + '/E' + blockTotalRow + ',0)' },
    { formula: 'IF(B' + blockTotalRow + '>0,1,0)' },
  ], { bold: true, fill: CREAM });
  dataRowStyle(blockTotal, [null, numFmt, intFmt, intFmt, intFmt, numFmt, shareFmt]);

  blocksSheet.autoFilter = report.byBlock.length ? 'A4:G' + (blockTotalRow - 1) : undefined;
  blocksSheet.views = [{ state: 'frozen', ySplit: 4 }];
  setupPage(blocksSheet, 'A1:G' + blockTotalRow, '1:4');

  /* ── Daily Detail ─────────────────────────────────────────────── */
  const dailySheet = workbook.addWorksheet('Daily Detail', {
    properties: { tabColor: { argb: 'FF7C3AED' }, defaultRowHeight: 18 },
  });
  title(dailySheet, 'A1:H1', 'DAILY PRODUCTION DETAIL  ·  ' + report.label.toUpperCase(), { size: 13 });
  dailySheet.mergeCells('A2:H2');
  dailySheet.getCell('A2').value = 'One row per block reading. Change is measured against the previous reading for the same block.';
  dailySheet.getCell('A2').font = { name: FONT, size: 9, italic: true, color: { argb: MUTED } };
  dailySheet.getCell('A2').alignment = { indent: 1 };

  headerRow(dailySheet, 4, [
    'Date', 'Weekday', 'Block', 'Trays', 'Unbundled eggs', 'Total eggs', 'Change (trays)', 'Change (%)',
  ], [13, 11, 24, 12, 16, 14, 15, 12]);

  const detailRows = report.daily.flatMap((day) => day.blocks.map((block) => ({ day, block })));
  detailRows.forEach(({ day, block }, index) => {
    const rowNumber = 5 + index;
    const styled = bodyRow(dailySheet, rowNumber, [
      day.date,
      day.weekday,
      block.blockName,
      Number(block.trays.toFixed(2)),
      Number(block.unbundled.toFixed(0)),
      { formula: 'D' + rowNumber + '*' + EGGS_PER_TRAY + '+E' + rowNumber },
      block.deltaTrays == null ? '' : Number(block.deltaTrays.toFixed(2)),
      block.deltaPct == null ? '' : Number((block.deltaPct / 100).toFixed(6)),
    ]);
    dataRowStyle(styled, [null, null, null, numFmt, intFmt, intFmt, numFmt, shareFmt]);
  });

  if (detailRows.length) {
    const detailTotalRow = 5 + detailRows.length;
    const detailTotal = bodyRow(dailySheet, detailTotalRow, [
      'Total', '', '',
      { formula: 'SUM(D5:D' + (detailTotalRow - 1) + ')' },
      { formula: 'SUM(E5:E' + (detailTotalRow - 1) + ')' },
      { formula: 'SUM(F5:F' + (detailTotalRow - 1) + ')' },
      '', '',
    ], { bold: true, fill: CREAM });
    dataRowStyle(detailTotal, [null, null, null, numFmt, intFmt, intFmt, numFmt, shareFmt]);
    dailySheet.autoFilter = 'A4:H' + (detailTotalRow - 1);
  } else {
    dailySheet.mergeCells('A5:H5');
    dailySheet.getCell('A5').value = 'No production readings were recorded in this month.';
    dailySheet.getCell('A5').font = { name: FONT, size: 10, italic: true, color: { argb: MUTED } };
    dailySheet.getCell('A5').alignment = { indent: 1 };
  }

  dailySheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 4 }];
  const lastRow = 5 + Math.max(1, detailRows.length);
  setupPage(dailySheet, 'A1:H' + lastRow, '1:4');

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(reportFileBase(report) + '.xlsx', new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
}
