import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
import { supabase } from '../../lib/supabaseClient.js';
import { audit } from '../../lib/audit.js';
import { formatDate, formatNumber, todayEAT } from '../../lib/format.js';
import { Badge, EmptyState, useToast } from '../../components/ui.jsx';
import { Icon } from '../../components/shell.jsx';
import {
  addMonths,
  buildMonthlyReport,
  buildNarrative,
  dailyCsv,
  downloadCsv,
  fingerprintReport,
  latestMonthWithData,
  monthlyCsv,
  reportFileBase,
  reportIdFor,
  reportTimestamps,
} from '../../lib/productionReport.js';
import { downloadProductionWorkbook } from '../../lib/productionExcel.js';

Chart.register(...registerables);

const ROLE_LABEL = {
  admin: 'Administrator',
  operating_partner: 'Operating Partner',
  investment_partner: 'Investment Partner',
};

const traysText = (value, digits = 1) => formatNumber(value, digits);
const eggsText = (value) => formatNumber(value, 0);
const signedPct = (value, digits = 1) => {
  if (value == null) return '—';
  return (value > 0 ? '+' : '') + Number(value).toFixed(digits) + '%';
};
const plainPct = (value, digits = 1) => (value == null ? '—' : Number(value).toFixed(digits) + '%');
const trendClass = (value) => (value == null ? 'flat' : value > 0.05 ? 'up' : value < -0.05 ? 'down' : 'flat');

function shortDateList(dates) {
  if (!dates.length) return '';
  const shown = dates.slice(0, 8).map((date) => formatDate(date).replace(/ \d{4}$/, ''));
  return shown.join(', ') + (dates.length > shown.length ? ' +' + (dates.length - shown.length) + ' more' : '');
}

function useChartColors() {
  return useCallback(() => {
    const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return {
      accent: css('--color-accent') || '#1a5c3e',
      text: css('--color-text') || '#141916',
      muted: css('--color-text-secondary') || '#4d5650',
      border: css('--color-border') || '#e8e0d6',
      elevated: css('--color-bg-elevated') || '#ffffff',
      subtle: css('--color-bg-subtle') || '#f2ede6',
    };
  }, []);
}

export function ProductionReport({ blocks, entries, role, colorByBlock }) {
  const toast = useToast();
  const colors = useChartColors();
  const fallbackMonth = todayEAT().slice(0, 7);
  const latestMonth = useMemo(() => latestMonthWithData(entries) || fallbackMonth, [entries, fallbackMonth]);
  const [month, setMonth] = useState(latestMonth);
  const [fingerprint, setFingerprint] = useState('');
  const [generatedAt, setGeneratedAt] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [user, setUser] = useState({ email: '', name: '' });
  const [busy, setBusy] = useState('');

  const report = useMemo(
    () => buildMonthlyReport({ blocks, entries, month, colorByBlock }),
    [blocks, entries, month, colorByBlock],
  );

  const trendRef = useRef(null);
  const trendInstance = useRef(null);
  const dailyRef = useRef(null);
  const dailyInstance = useRef(null);

  useEffect(() => {
    document.body.classList.add('report-mode');
    return () => document.body.classList.remove('report-mode');
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const account = data && data.user;
      if (!account) return;
      const metadata = account.user_metadata || {};
      setUser({
        email: account.email || '',
        name: metadata.full_name || metadata.name || '',
      });
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    setFingerprint('');
    setGeneratedAt(null);
    fingerprintReport(report).then((value) => {
      if (!alive) return;
      setFingerprint(value);
      setGeneratedAt(new Date());
    });
    return () => { alive = false; };
  }, [report]);

  const reportId = fingerprint ? reportIdFor(report.month, fingerprint) : '';
  const timestamps = generatedAt ? reportTimestamps(generatedAt) : null;
  const roleLabel = ROLE_LABEL[role] || role || 'User';
  const preparedBy = user.name ? user.name + ' <' + user.email + '>' : (user.email || 'Authenticated user');

  useEffect(() => {
    if (!reportId) {
      setQrDataUrl('');
      return undefined;
    }
    let alive = true;
    (async () => {
      try {
        const module = await import('qrcode');
        const QRCode = module.default || module;
        const target = window.location.origin + window.location.pathname + '#luk54-production-report/' + reportId;
        const url = await QRCode.toDataURL(target, {
          errorCorrectionLevel: 'M',
          margin: 1,
          width: 220,
          color: { dark: '#0f2e22', light: '#ffffff' },
        });
        if (alive) setQrDataUrl(url);
      } catch (error) {
        if (alive) setQrDataUrl('');
      }
    })();
    return () => { alive = false; };
  }, [reportId]);

  /* ── Charts ───────────────────────────────────────────────────── */

  useEffect(() => {
    if (trendInstance.current) {
      trendInstance.current.destroy();
      trendInstance.current = null;
    }
    const canvas = trendRef.current;
    if (!canvas) return undefined;
    const palette = colors();
    const trendRows = report.monthlySeries.filter((row) => row.entries > 0 || row.selected);
    const labels = trendRows.map((row) => row.label);
    const values = trendRows.map((row) => Number(row.trays.toFixed(2)));
    trendInstance.current = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Trays',
          data: values,
          backgroundColor: trendRows.map((row) => (row.selected ? palette.accent : palette.accent + '38')),
          borderColor: trendRows.map((row) => (row.selected ? palette.accent : palette.accent + '70')),
          borderWidth: 1,
          borderRadius: 5,
          borderSkipped: false,
          maxBarThickness: 42,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: palette.elevated,
            titleColor: palette.text,
            bodyColor: palette.muted,
            borderColor: palette.border,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: (item) => traysText(item.parsed.y) + ' trays',
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: palette.border },
            border: { display: false },
            title: { display: true, text: 'Trays', color: palette.muted },
            ticks: { precision: 1 },
          },
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: { maxRotation: 0, autoSkip: false, color: palette.muted, font: { size: 10 } },
          },
        },
      },
    });
    return () => {
      if (trendInstance.current) {
        trendInstance.current.destroy();
        trendInstance.current = null;
      }
    };
  }, [report, colors]);

  useEffect(() => {
    if (dailyInstance.current) {
      dailyInstance.current.destroy();
      dailyInstance.current = null;
    }
    const canvas = dailyRef.current;
    if (!canvas) return undefined;
    const palette = colors();
    const byDate = new Map(report.daily.map((row) => [row.date, row]));
    const labels = report.displayDates.map((date) => String(Number(date.slice(8, 10))));
    const datasets = report.byBlock.map((block) => ({
      label: block.name,
      data: labels.map((label, index) => {
        const day = byDate.get(report.displayDates[index]);
        const row = day && day.blocks.find((item) => item.blockId === block.id);
        return row ? Number(row.trays.toFixed(2)) : 0;
      }),
      backgroundColor: block.color + 'CC',
      borderColor: block.color,
      borderWidth: 1,
      borderRadius: 3,
      stack: 'production',
      maxBarThickness: 34,
    }));
    dailyInstance.current = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: report.byBlock.length > 1,
            position: 'top',
            align: 'end',
            labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 14, color: palette.muted },
          },
          tooltip: {
            backgroundColor: palette.elevated,
            titleColor: palette.text,
            bodyColor: palette.muted,
            borderColor: palette.border,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              title: (items) => {
                const value = items.length ? report.displayDates[items[0].dataIndex] : '';
                return value ? formatDate(value) : '';
              },
              label: (item) => item.dataset.label + ': ' + traysText(item.parsed.y) + ' trays',
              footer: (items) => 'Day total: ' + traysText(items.reduce((sum, item) => sum + (item.parsed.y || 0), 0)) + ' trays',
            },
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            border: { display: false },
            title: { display: true, text: 'Day of ' + report.label, color: palette.muted },
            ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 16, color: palette.muted, font: { size: 10 } },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            grid: { color: palette.border },
            border: { display: false },
            title: { display: true, text: 'Trays', color: palette.muted },
            ticks: { precision: 1 },
          },
        },
      },
    });
    return () => {
      if (dailyInstance.current) {
        dailyInstance.current.destroy();
        dailyInstance.current = null;
      }
    };
  }, [report, colors]);

  /* ── Exports ──────────────────────────────────────────────────── */

  const exportMeta = () => ({
    reportId,
    fingerprint,
    generatedAt: generatedAt || new Date(),
    generatedEAT: timestamps ? timestamps.eat : '',
    generatedUTC: timestamps ? timestamps.utc : '',
    preparedBy,
    roleLabel,
    qrDataUrl,
    monthLabel: report.label,
    narrative: buildNarrative(report),
  });

  const canExport = report.totals.entries > 0 && Boolean(fingerprint) && !busy;

  async function logExport(kind) {
    await audit('EXPORT', 'growth_rate_entries', reportId, kind + ' — monthly production report ' + report.label);
  }

  async function handlePrint() {
    if (!canExport) return;
    setBusy('print');
    try {
      await logExport('Print / PDF');
    } finally {
      setBusy('');
    }
    window.print();
  }

  async function handleExcel() {
    if (!canExport) return;
    setBusy('excel');
    try {
      await downloadProductionWorkbook(report, exportMeta());
      await logExport('Excel');
      toast('success', 'Excel workbook downloaded');
    } catch (error) {
      console.error(error);
      toast('error', 'Could not build the Excel workbook.');
    } finally {
      setBusy('');
    }
  }

  async function handleCsv(kind) {
    if (!canExport) return;
    setBusy(kind);
    try {
      if (kind === 'monthly') {
        downloadCsv(reportFileBase(report) + '-monthly.csv', monthlyCsv(report));
        await logExport('CSV monthly summary');
      } else {
        downloadCsv(reportFileBase(report) + '-daily.csv', dailyCsv(report));
        await logExport('CSV daily detail');
      }
      toast('success', 'CSV downloaded');
    } finally {
      setBusy('');
    }
  }

  /* ── Derived display data ─────────────────────────────────────── */

  const narrative = buildNarrative(report);
  const dailyByDate = useMemo(() => new Map(report.daily.map((row) => [row.date, row])), [report.daily]);
  const contributors = report.contributors;
  const hasData = report.totals.entries > 0;
  const monthTrend = trendClass(report.momPct);

  return (
    <div className="report-doc">
      <div className="report-toolbar report-no-print">
        <div className="report-month-nav">
          <button
            type="button"
            className="btn btn-secondary btn-sm report-month-arrow"
            onClick={() => setMonth(addMonths(report.month, -1))}
            title="Previous month"
            aria-label="Previous month"
          >
            {Icon.chevronLeft}
          </button>
          <label className="report-month-field">
            <span>Report month</span>
            <input
              type="month"
              className="form-input report-month-input"
              value={report.month}
              onChange={(event) => {
                if (event.target.value) setMonth(event.target.value);
              }}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary btn-sm report-month-arrow"
            onClick={() => setMonth(addMonths(report.month, 1))}
            title="Next month"
            aria-label="Next month"
          >
            {Icon.chevronRight}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={report.month === latestMonth}
            onClick={() => setMonth(latestMonth)}
          >
            Latest
          </button>
        </div>
        <div className="report-export-actions">
          <span className="report-export-label">Export</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canExport} onClick={handlePrint}>
            <span className="btn-icon">{Icon.printer}</span>
            {busy === 'print' ? 'Preparing…' : 'Print / PDF'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canExport} onClick={handleExcel}>
            <span className="btn-icon">{Icon.download}</span>
            {busy === 'excel' ? 'Building…' : 'Excel'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canExport} onClick={() => handleCsv('daily')}>
            <span className="btn-icon">{Icon.fileText}</span>
            CSV
          </button>
        </div>
      </div>

      <div className="report-hint report-no-print">
        <span>{Icon.info}</span>
        <p>
          Production is measured in trays, with unbundled eggs converted at {30} eggs per tray.
          The report ID and SHA-256 fingerprint are recalculated whenever this month&apos;s readings change.
          Use <strong>Print / PDF</strong> and choose &ldquo;Save as PDF&rdquo; for a stamped copy.
        </p>
      </div>

      <section className="report-masthead">
        <div className="report-brand">
          <span className="report-brand-mark">L</span>
          <span className="report-brand-copy">
            <strong>LUK54</strong>
            <small>Jalo Dream Farm</small>
          </span>
        </div>
        <div className="report-title">
          <span className="report-eyebrow">Production report</span>
          <h1>Monthly Egg Production</h1>
          <p>{report.label} &middot; {report.blocksTracked} {report.blocksTracked === 1 ? 'block' : 'blocks'} &middot; {report.totals.days} recorded {report.totals.days === 1 ? 'day' : 'days'}</p>
        </div>
        <div className="report-stamp">
          <div>
            <span>Report ID</span>
            <strong>{reportId || 'Generating…'}</strong>
          </div>
          <div>
            <span>Generated</span>
            <strong>{timestamps ? timestamps.eat : 'Generating…'}</strong>
          </div>
        </div>
      </section>

      <section className="report-exec report-section">
        <div className="report-section-head">
          <div className="report-section-title">
            <span className="report-section-icon">{Icon.target}</span>
            <div>
              <h2>Executive summary</h2>
              <p>Month at a glance, calculated from live production records.</p>
            </div>
          </div>
          <Badge tone={hasData ? 'positive' : 'neutral'}>{hasData ? 'Live data' : 'No readings'}</Badge>
        </div>

        <p className="report-narrative">{narrative}</p>

        <div className="report-kpi-grid">
          <div className="report-kpi">
            <span className="report-kpi-label">Total production</span>
            <strong className="report-kpi-value">{traysText(report.totals.trays)}<small>trays</small></strong>
            <span className="report-kpi-foot">{eggsText(report.totals.eggs)} eggs</span>
          </div>
          <div className="report-kpi">
            <span className="report-kpi-label">Average output</span>
            <strong className="report-kpi-value">{traysText(report.totals.avg)}<small>trays / day</small></strong>
            <span className="report-kpi-foot">{report.totals.days} recorded {report.totals.days === 1 ? 'day' : 'days'}</span>
          </div>
          <div className="report-kpi">
            <span className="report-kpi-label">Month over month</span>
            <strong className={'report-kpi-value report-trend ' + monthTrend}>{signedPct(report.momPct)}</strong>
            <span className="report-kpi-foot">
              {report.momTrays == null ? 'No previous month data' : (report.momTrays > 0 ? '+' : '') + traysText(report.momTrays) + ' trays vs ' + report.comparisonLabel}
            </span>
          </div>
          <div className="report-kpi">
            <span className="report-kpi-label">Data coverage</span>
            <strong className="report-kpi-value">{plainPct(report.coveragePct)}</strong>
            <span className="report-kpi-foot">
              {report.totals.days} of {report.expectedDays || report.calendarDays} days recorded
            </span>
          </div>
          <div className="report-kpi">
            <span className="report-kpi-label">Blocks tracked</span>
            <strong className="report-kpi-value">{report.blocksTracked}<small>of {report.blockCount}</small></strong>
            <span className="report-kpi-foot">{contributors.map((block) => block.name).join(' · ') || 'None this month'}</span>
          </div>
          <div className="report-kpi">
            <span className="report-kpi-label">Leading block</span>
            <strong className="report-kpi-value report-kpi-text">{report.topBlock ? report.topBlock.name : '—'}</strong>
            <span className="report-kpi-foot">
              {report.topBlock ? traysText(report.topBlock.trays) + ' trays · ' + plainPct(report.topBlock.share) + ' share' : 'No readings'}
            </span>
          </div>
        </div>

        <div className={'report-completeness ' + (report.coveragePct != null && report.coveragePct >= 100 ? 'is-complete' : '')}>
          <div className="report-completeness-text">
            <strong>{report.coveragePct != null && report.coveragePct >= 100 ? 'Complete reporting period' : 'Data completeness'}</strong>
            <span>
              {report.expectedDays === 0
                ? 'This month has not started yet — no reporting days to verify.'
                : report.missingDates.length
                  ? 'Missing readings: ' + shortDateList(report.missingDates)
                  : 'Every day in the reporting period has at least one reading.'}
            </span>
          </div>
          <div className="report-meter" role="img" aria-label={'Data coverage ' + plainPct(report.coveragePct)}>
            <span style={{ width: Math.max(0, Math.min(100, report.coveragePct || 0)) + '%' }} />
          </div>
        </div>
      </section>

      <div className="report-chart-grid">
        <section className="card report-card report-chart-card">
          <div className="card-header">
            <div className="growth-card-title">
              <span className="growth-card-icon">{Icon.barChart}</span>
              <div>
                <h3>Monthly production trend</h3>
                <p>Trays per month in the rolling 12-month window ending {report.label}.</p>
              </div>
            </div>
          </div>
          <div className="card-body">
            {hasData ? (
              <div className="report-chart"><canvas ref={trendRef} /></div>
            ) : (
              <EmptyState title="No monthly trend yet" desc="Record daily production to build the trend." />
            )}
          </div>
        </section>

        <section className="card report-card report-contrib-card">
          <div className="card-header">
            <div className="growth-card-title">
              <span className="growth-card-icon">{Icon.pieChart}</span>
              <div>
                <h3>Block contribution</h3>
                <p>Share of the month&apos;s tray production.</p>
              </div>
            </div>
          </div>
          <div className="card-body">
            {contributors.length ? (
              <div className="report-contrib-list">
                {contributors.map((block) => (
                  <div key={block.id} className="report-contrib-row">
                    <div className="report-contrib-head">
                      <span className="report-contrib-name">
                        <span className="growth-block-dot" style={{ background: block.color }} />
                        {block.name}
                      </span>
                      <span className="report-contrib-value">{traysText(block.trays)} <small>trays</small></span>
                    </div>
                    <div className="report-contrib-bar">
                      <span style={{ width: Math.max(1, Math.min(100, block.share)) + '%', background: block.color }} />
                    </div>
                    <div className="report-contrib-foot">
                      <span>{plainPct(block.share)} of month</span>
                      <span>{block.days} {block.days === 1 ? 'day' : 'days'}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No block contribution" desc="Readings for this month will appear here." />
            )}
          </div>
        </section>
      </div>

      <section className="card report-card report-chart-card">
        <div className="card-header">
          <div className="growth-card-title">
            <span className="growth-card-icon">{Icon.activity}</span>
            <div>
              <h3>Daily production by block</h3>
              <p>Stacked trays for each day in {report.label}.</p>
            </div>
          </div>
        </div>
        <div className="card-body">
          {hasData ? (
            <div className="report-chart report-chart-tall"><canvas ref={dailyRef} /></div>
          ) : (
            <EmptyState title="No daily production yet" desc="Daily readings for this month will appear here." />
          )}
        </div>
      </section>

      <section className="card report-card report-table-card">
        <div className="card-header">
          <div className="growth-card-title">
            <span className="growth-card-icon">{Icon.calendar}</span>
            <div>
              <h3>Daily production detail</h3>
              <p>Trays per block for each reporting day. Unbundled eggs are included in tray totals.</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm report-no-print"
            disabled={!canExport}
            onClick={() => handleCsv('daily')}
          >
            <span className="btn-icon">{Icon.download}</span>
            CSV
          </button>
        </div>
        <div className="card-body">
          {report.displayDates.length > 0 && hasData ? (
            <div className="table-wrap">
              <table className="data-table report-table report-daily-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Day</th>
                    {report.byBlock.map((block) => (
                      <th key={block.id} className="report-num">{block.name}</th>
                    ))}
                    <th className="report-num">Total trays</th>
                    <th className="report-num">Total eggs</th>
                    <th className="report-num">Day change</th>
                  </tr>
                </thead>
                <tbody>
                  {report.displayDates.map((date) => {
                    const day = dailyByDate.get(date);
                    const dayTrend = trendClass(day ? day.deltaPct : null);
                    return (
                      <tr key={date} className={!day ? 'report-row-missing' : undefined}>
                        <td className="report-date-cell">{formatDate(date)}</td>
                        <td className="u-text-muted">{day ? day.weekday : '—'}</td>
                        {report.byBlock.map((block) => {
                          const row = day && day.blocks.find((item) => item.blockId === block.id);
                          return (
                            <td key={block.id} className="report-num">
                              {row ? traysText(row.trays) : <span className="u-text-muted">—</span>}
                            </td>
                          );
                        })}
                        <td className="report-num report-strong">{day ? traysText(day.trays) : '—'}</td>
                        <td className="report-num">{day ? eggsText(day.eggs) : '—'}</td>
                        <td className={'report-num report-trend ' + dayTrend}>
                          {day && day.deltaTrays != null
                            ? (day.deltaTrays > 0 ? '+' : '') + traysText(day.deltaTrays)
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="report-total-row">
                    <td colSpan={2}>Month total</td>
                    {report.byBlock.map((block) => (
                      <td key={block.id} className="report-num">{traysText(block.trays)}</td>
                    ))}
                    <td className="report-num report-strong">{traysText(report.totals.trays)}</td>
                    <td className="report-num">{eggsText(report.totals.eggs)}</td>
                    <td className="report-num">—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No daily detail"
              desc={report.expectedDays === 0 ? 'This month has not started yet.' : 'No production readings were recorded in this month.'}
            />
          )}
        </div>
      </section>

      <section className="card report-card report-table-card">
        <div className="card-header">
          <div className="growth-card-title">
            <span className="growth-card-icon">{Icon.trendUp}</span>
            <div>
              <h3>Monthly summary</h3>
              <p>
                Rolling 12 months with averages and month-over-month movement.
                {report.momPartial ? ' Incomplete months compare the same reporting days.' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm report-no-print"
            disabled={!canExport}
            onClick={() => handleCsv('monthly')}
          >
            <span className="btn-icon">{Icon.download}</span>
            CSV
          </button>
        </div>
        <div className="card-body">
          <div className="table-wrap">
            <table className="data-table report-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="report-num">Trays</th>
                  <th className="report-num">Total eggs</th>
                  <th className="report-num">Days</th>
                  <th className="report-num">Avg / day</th>
                  <th className="report-num">MoM</th>
                </tr>
              </thead>
              <tbody>
                {report.monthlySeries.map((row, index) => (
                  <tr key={row.month} className={row.selected ? 'report-row-selected' : undefined}>
                    <td>
                      <span className="report-month-cell">
                        {row.label}
                        {row.selected && <Badge tone="positive">Selected</Badge>}
                      </span>
                    </td>
                    <td className="report-num report-strong">{traysText(row.trays)}</td>
                    <td className="report-num">{eggsText(row.eggs)}</td>
                    <td className="report-num">{row.days}</td>
                    <td className="report-num">{traysText(row.avg)}</td>
                    <td className={'report-num report-trend ' + trendClass(row.momPct)}>{signedPct(row.momPct)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="report-total-row">
                  <td>12-month total</td>
                  <td className="report-num report-strong">
                    {traysText(report.monthlySeries.reduce((sum, row) => sum + row.trays, 0))}
                  </td>
                  <td className="report-num">
                    {eggsText(report.monthlySeries.reduce((sum, row) => sum + row.eggs, 0))}
                  </td>
                  <td className="report-num">
                    {report.monthlySeries.reduce((sum, row) => sum + row.days, 0)}
                  </td>
                  <td className="report-num">—</td>
                  <td className="report-num">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      <section className="card report-card report-table-card">
        <div className="card-header">
          <div className="growth-card-title">
            <span className="growth-card-icon">{Icon.layers}</span>
            <div>
              <h3>Block performance</h3>
              <p>Production, coverage and share for each block with readings this month.</p>
            </div>
          </div>
        </div>
        <div className="card-body">
          {report.byBlock.length ? (
            <div className="table-wrap">
              <table className="data-table report-table">
                <thead>
                  <tr>
                    <th>Block</th>
                    <th className="report-num">Trays</th>
                    <th className="report-num">Unbundled eggs</th>
                    <th className="report-num">Total eggs</th>
                    <th className="report-num">Days</th>
                    <th className="report-num">Avg / day</th>
                    <th className="report-share-col">Share of month</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byBlock.map((block) => (
                    <tr key={block.id}>
                      <td>
                        <span className="report-block-cell">
                          <span className="growth-block-dot" style={{ background: block.color }} />
                          {block.name}
                        </span>
                      </td>
                      <td className="report-num report-strong">{traysText(block.trays)}</td>
                      <td className="report-num">{eggsText(block.unbundled)}</td>
                      <td className="report-num">{eggsText(block.eggs)}</td>
                      <td className="report-num">{block.days}</td>
                      <td className="report-num">{traysText(block.avg)}</td>
                      <td>
                        <div className="report-share-cell">
                          <span className="report-share-bar">
                            <span style={{ width: Math.max(1, Math.min(100, block.share)) + '%', background: block.color }} />
                          </span>
                          <span className="report-share-value">{plainPct(block.share)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                  <tr className="report-total-row">
                    <td>Total</td>
                    <td className="report-num report-strong">{traysText(report.totals.trays)}</td>
                    <td className="report-num">{eggsText(report.totals.unbundled)}</td>
                    <td className="report-num">{eggsText(report.totals.eggs)}</td>
                    <td className="report-num">{report.totals.days}</td>
                    <td className="report-num">{traysText(report.totals.avg)}</td>
                    <td className="report-num">100.0%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No block performance" desc="Block figures appear after the first reading of the month." />
          )}
        </div>
      </section>

      <footer className="report-footer">
        <div className="report-footer-qr">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="QR code linking to LUK54" width="104" height="104" />
          ) : (
            <div className="report-qr-placeholder">{Icon.shield}</div>
          )}
          <span>Scan to open LUK54</span>
        </div>
        <div className="report-footer-meta">
          <h3>Report authenticity</h3>
          <div className="report-footer-grid">
            <div>
              <span>Report ID</span>
              <strong>{reportId || 'Generating…'}</strong>
            </div>
            <div>
              <span>Generated (EAT)</span>
              <strong>{timestamps ? timestamps.eat : 'Generating…'}</strong>
            </div>
            <div>
              <span>Generated (UTC)</span>
              <strong>{timestamps ? timestamps.utc : 'Generating…'}</strong>
            </div>
            <div>
              <span>Prepared by</span>
              <strong>{preparedBy}</strong>
            </div>
            <div>
              <span>Role</span>
              <strong>{roleLabel}</strong>
            </div>
            <div>
              <span>Source</span>
              <strong>LUK54 live production records</strong>
            </div>
          </div>
          <p className="report-fingerprint">
            <span>SHA-256 fingerprint</span>
            <code>{fingerprint || 'Calculating…'}</code>
          </p>
          <p className="report-footer-note">
            The fingerprint changes whenever this month&apos;s underlying readings change. Compare it with the
            live report in LUK54 to confirm this document has not been altered.
          </p>
        </div>
        <div className="report-footer-brand">
          <span className="report-brand-mark small">L</span>
          <strong>LUK54</strong>
          <small>Jalo Dream Farm<br />Production records</small>
        </div>
      </footer>

      <div className="report-print-footer" aria-hidden="true">
        <span>LUK54 · Monthly Egg Production · {report.label}</span>
        <span>{reportId}</span>
      </div>
    </div>
  );
}
