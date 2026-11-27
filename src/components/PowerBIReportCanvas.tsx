import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Filter,
  Lightbulb,
  Maximize2,
  Minimize2,
  Printer,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import type {
  AnalysisRun,
  DataProfile,
  EvaluationCheck,
  MLModelResult,
  Report,
} from '../types/nexus';

interface PowerBIReportCanvasProps {
  reportTitle: string;
  analysisRun: AnalysisRun;
  mlModel: MLModelResult | null;
  profile: DataProfile | null;
  evaluations: EvaluationCheck[];
  report: Report | null;
}

const PIE_COLORS = ['#2563eb', '#0d9488', '#f59e0b', '#7c3aed', '#e11d48', '#0284c7'];

function fmtCurrency(val: number, sym = '$'): string {
  if (Math.abs(val) >= 1_000_000) return `${sym}${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `${sym}${(val / 1_000).toFixed(1)}k`;
  return `${sym}${val.toLocaleString()}`;
}

export function PowerBIReportCanvas({
  reportTitle,
  analysisRun,
  mlModel,
  profile,
  evaluations,
  report,
}: PowerBIReportCanvasProps) {
  const m = analysisRun.metricsSummary;
  const detected = profile?.detectedSemanticColumns;
  const currencySym = useMemo(() => {
    if (detected?.currencySymbol) return detected.currencySymbol;
    const cols = profile?.columns?.map((c) => c.name.toLowerCase()).join(' ') ?? '';
    if (cols.includes('inr') || cols.includes('₹')) return '₹';
    return '$';
  }, [detected?.currencySymbol, profile?.columns]);
  const revLabel = detected?.revenueColumn ? `Total Revenue (${detected.revenueColumn})` : 'Total Revenue';
  const [selectedRegion, setSelectedRegion] = useState<string>('ALL');
  const [periodWindow, setPeriodWindow] = useState<'ALL' | 'RECENT_6' | 'FIRST_6'>('ALL');
  const [metricFocus, setMetricFocus] = useState<'revenue' | 'profit'>('revenue');
  const [fullscreen, setFullscreen] = useState(false);

  const normalizedRegions = useMemo(() => {
    const typoMap: Record<string, string> = {
      noth: 'North',
      nrth: 'North',
      nroth: 'North',
      soth: 'South',
      sout: 'South',
      esat: 'East',
      est: 'East',
      wset: 'West',
      wst: 'West',
      centrl: 'Central',
      cntral: 'Central',
    };
    const grouped = new Map<string, { region: string; revenue: number; profit: number; orders: number }>();
    for (const r of m.regionalPerformance) {
      const raw = r.region.trim().replace(/\s+/g, ' ');
      const lower = raw.toLowerCase();
      const key = typoMap[lower] ?? lower.replace(/\b\w/g, (c) => c.toUpperCase());
      const cur = grouped.get(key) ?? { region: key, revenue: 0, profit: 0, orders: 0 };
      cur.revenue += r.revenue;
      cur.profit += r.profit;
      cur.orders += r.orders;
      grouped.set(key, cur);
    }
    return Array.from(grouped.values())
      .map((r) => ({
        ...r,
        marginPct: r.revenue > 0 ? (r.profit / r.revenue) * 100 : 0,
        sharePct: m.totalRevenue > 0 ? (r.revenue / m.totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [m.regionalPerformance, m.totalRevenue]);

  const regions = useMemo(
    () => normalizedRegions.map((r) => r.region),
    [normalizedRegions]
  );

  const regionRow = useMemo(
    () => normalizedRegions.find((r) => r.region === selectedRegion) ?? null,
    [normalizedRegions, selectedRegion]
  );

  const regionScale = useMemo(() => {
    if (!regionRow || m.totalRevenue <= 0) return 1;
    return regionRow.revenue / m.totalRevenue;
  }, [regionRow, m.totalRevenue]);

  const kpis = useMemo(() => {
    if (regionRow) {
      const orders = Math.max(1, regionRow.orders);
      return {
        revenue: regionRow.revenue,
        profit: regionRow.profit,
        marginPct: regionRow.marginPct,
        unitsOrOrders: orders,
        unitsLabel: 'Region Orders',
        aov: regionRow.revenue / orders,
        sharePct: regionRow.sharePct,
      };
    }
    return {
      revenue: m.totalRevenue,
      profit: m.totalProfit,
      marginPct: m.profitMarginPct,
      unitsOrOrders: m.totalUnits,
      unitsLabel: 'Total Units',
      aov: m.averageOrderValue,
      sharePct: 100,
    };
  }, [m, regionRow]);

  const trendData = useMemo(() => {
    let base = m.monthlyTrends;
    if (periodWindow === 'RECENT_6') base = base.slice(-6);
    else if (periodWindow === 'FIRST_6') base = base.slice(0, 6);

    const actuals = base.map((pt) => ({
      period: pt.month,
      revenue: Math.round(pt.revenue * regionScale),
      profit: Math.round(pt.profit * regionScale),
      forecast: null as number | null,
    }));

    if (mlModel?.forecast?.length && periodWindow !== 'FIRST_6') {
      const fPoints = mlModel.forecast.map((f) => ({
        period: f.period,
        revenue: null as number | null,
        profit: null as number | null,
        forecast: Math.round(f.predictedRevenue * regionScale),
      }));
      return [...actuals, ...fPoints];
    }
    return actuals;
  }, [m.monthlyTrends, mlModel, periodWindow, regionScale]);

  const topProductsChartData = useMemo(
    () =>
      m.topProducts.slice(0, 5).map((p) => ({
        name: p.product.length > 15 ? `${p.product.slice(0, 14)}…` : p.product,
        fullName: p.product,
        value: metricFocus === 'revenue' ? p.revenue : p.profit,
        marginPct: p.marginPct,
        sharePct: p.sharePct,
      })),
    [m.topProducts, metricFocus]
  );

  const hasNonZeroMargin = useMemo(
    () => normalizedRegions.some((r) => Math.abs(r.marginPct) > 0.01),
    [normalizedRegions]
  );

  const clearInsights = useMemo(() => {
    const list: Array<{ tag: string; badgeClass: string; bgClass: string; text: string }> = [];
    const topProd = m.topProducts[0];
    if (topProd) {
      list.push({
        tag: 'TOP PRODUCT',
        badgeClass: 'bg-blue-100 text-blue-700',
        bgClass: 'bg-blue-50/70 border-blue-200/80',
        text: `${topProd.product} leads with ${fmtCurrency(topProd.revenue, currencySym)} (${topProd.sharePct.toFixed(1)}% share, ${topProd.marginPct.toFixed(1)}% margin).`,
      });
    }
    const bestMarginReg = [...normalizedRegions].sort((a, b) => b.marginPct - a.marginPct)[0];
    if (bestMarginReg) {
      list.push({
        tag: 'BEST MARGIN',
        badgeClass: 'bg-emerald-100 text-emerald-700',
        bgClass: 'bg-emerald-50/70 border-emerald-200/80',
        text: `${bestMarginReg.region} leads profitability at ${bestMarginReg.marginPct.toFixed(1)}% (${fmtCurrency(bestMarginReg.profit, currencySym)} profit).`,
      });
    }
    if (mlModel) {
      const dir = mlModel.metrics.monthlyGrowthRatePct >= 0 ? 'upward' : 'downward';
      list.push({
        tag: 'FORECAST',
        badgeClass: 'bg-amber-100 text-amber-800',
        bgClass: 'bg-amber-50/70 border-amber-200/80',
        text: `OLS trend is ${dir} at ${mlModel.metrics.monthlyGrowthRatePct >= 0 ? '+' : ''}${mlModel.metrics.monthlyGrowthRatePct.toFixed(1)}%/mo (R² = ${mlModel.metrics.r2.toFixed(2)}).`,
      });
    }
    list.push({
      tag: 'DATA HEALTH',
      badgeClass: 'bg-teal-100 text-teal-800',
      bgClass: 'bg-teal-50/70 border-teal-200/80',
      text: `${m.outlierCount} outlier(s) & ${m.missingCellsCount} missing cells (${profile ? `${profile.qualityScore}% quality` : 'audited'}).`,
    });
    return list;
  }, [m, mlModel, profile]);

  const qcPassed = evaluations.filter((e) => e.status === 'passed').length;

  function resetSlicers() {
    setSelectedRegion('ALL');
    setPeriodWindow('ALL');
    setMetricFocus('revenue');
  }

  return (
    <div
      className={`${fullscreen
        ? 'fixed inset-0 z-50 app-canvas-bg p-3 flex flex-col h-screen overflow-hidden text-slate-900'
        : 'rounded-2xl card-3d text-slate-900 flex flex-col overflow-x-hidden'
        }`}
    >
      {/* Executive BI Light Ribbon & Interactive Slicers */}
      <div className="shrink-0 bg-[#e8effe]/90 backdrop-blur-md border-b border-indigo-200/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="px-2.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[10px] font-mono font-bold tracking-wide shrink-0 shadow-xs">
            ANALYTIXIQ BI · 16:9
          </span>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[260px] sm:max-w-md">
            {reportTitle}
          </h3>
          <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
            QC {qcPassed}/{evaluations.length} Passed
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#e3ebfc] border border-slate-200 text-xs">
            <Filter className="w-3 h-3 text-blue-600" />
            <select
              aria-label="Filter by region"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="bg-transparent text-slate-800 text-[11px] font-semibold focus:outline-none"
            >
              <option value="ALL">All Regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#dbe5fa] border border-slate-200 text-[11px] font-mono">
            {(
              [
                ['ALL', 'Full'],
                ['FIRST_6', 'H1'],
                ['RECENT_6', '6M'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriodWindow(key)}
                className={`px-2 py-0.5 rounded-md font-medium transition-colors ${periodWindow === key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#dbe5fa] border border-slate-200 text-[11px] font-mono">
            {(['revenue', 'profit'] as const).map((mKey) => (
              <button
                key={mKey}
                type="button"
                onClick={() => setMetricFocus(mKey)}
                className={`px-2 py-0.5 rounded-md capitalize font-medium transition-colors ${metricFocus === mKey
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                {mKey}
              </button>
            ))}
          </div>

          {(selectedRegion !== 'ALL' || periodWindow !== 'ALL' || metricFocus !== 'revenue') && (
            <button
              type="button"
              onClick={resetSlicers}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-slate-700 bg-[#edf2ff] border border-slate-200 rounded-lg hover:bg-[#e3ebfc]"
              title="Reset slicers"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-medium text-slate-700 bg-[#edf2ff] border border-slate-200 rounded-lg hover:bg-[#e3ebfc]"
            title="Print Landscape PDF"
          >
            <Printer className="w-3 h-3 text-slate-600" />
            PDF
          </button>

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-xs"
          >
            {fullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            {fullscreen ? 'Exit' : 'Fullscreen'}
          </button>
        </div>
      </div>

      {/* Single-Frame 16:9 Light Landscape Grid */}
      <div className={fullscreen ? 'flex-1 min-h-0 p-3 grid grid-rows-[auto_minmax(0,1.1fr)_minmax(0,1fr)] gap-3' : 'p-3 space-y-3'}>
        {/* Row 1: 5 Vibrant 3D Executive KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 shrink-0">
          <div className="card-3d card-3d-hover rounded-xl px-3.5 py-2.5 border-t-3 border-t-blue-600">
            <div className="text-[10px] font-mono font-semibold uppercase text-slate-500 truncate" title={revLabel}>
              {revLabel}
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {fmtCurrency(kpis.revenue, currencySym)}
              </span>
              <span className="text-[11px] font-mono font-semibold text-blue-600">
                {kpis.sharePct.toFixed(0)}%
              </span>
            </div>
          </div>

          <div className="card-3d card-3d-hover rounded-xl px-3.5 py-2.5 border-t-3 border-t-emerald-600">
            <div className="text-[10px] font-mono font-semibold uppercase text-slate-500">Net Profit</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-600">
                {fmtCurrency(kpis.profit, currencySym)}
              </span>
              <span className="text-[11px] font-mono font-semibold text-slate-500">
                {kpis.marginPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="card-3d card-3d-hover rounded-xl px-3.5 py-2.5 border-t-3 border-t-teal-600">
            <div className="text-[10px] font-mono font-semibold uppercase text-slate-500">Profit Margin</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {kpis.marginPct.toFixed(1)}%
              </span>
              <span className="text-[11px] font-mono font-semibold text-teal-600">Net/Gross</span>
            </div>
          </div>

          <div className="card-3d card-3d-hover rounded-xl px-3.5 py-2.5 border-t-3 border-t-amber-500">
            <div className="text-[10px] font-mono font-semibold uppercase text-slate-500">{kpis.unitsLabel}</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {kpis.unitsOrOrders.toLocaleString()}
              </span>
              <span className="text-[11px] font-mono font-semibold text-amber-600">
                AOV {fmtCurrency(kpis.aov, currencySym)}
              </span>
            </div>
          </div>

          <div className="card-3d card-3d-hover rounded-xl px-3.5 py-2.5 border-t-3 border-t-violet-600 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-mono font-semibold uppercase text-slate-500 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-violet-600" />
              OLS Growth
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {mlModel
                  ? `${mlModel.metrics.monthlyGrowthRatePct >= 0 ? '+' : ''}${mlModel.metrics.monthlyGrowthRatePct.toFixed(1)}%`
                  : '—'}
              </span>
              <span className={`text-[11px] font-mono font-semibold ${mlModel && mlModel.metrics.r2 < 0.25 ? 'text-amber-600' : 'text-violet-600'}`}>
                {mlModel ? (mlModel.metrics.r2 < 0.25 ? `Low R² ${mlModel.metrics.r2.toFixed(2)}` : `R² ${mlModel.metrics.r2.toFixed(2)}`) : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Row 2 (Primary Importance): 8-Col Trend + Forecast Combo | 4-Col Regional Donut */}
        <div className="min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3">
          <section className="md:col-span-8 card-3d rounded-xl p-3.5 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-1.5 shrink-0">
              <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider">
                1. Monthly {metricFocus === 'revenue' ? 'Revenue' : 'Profit'} &amp; 3M OLS Forecast
              </h4>
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-mono font-semibold">
                {selectedRegion === 'ALL' ? 'All Regions' : selectedRegion}
              </span>
            </div>
            <div className={fullscreen ? 'flex-1 min-h-[160px]' : 'h-[210px] xl:h-[235px]'}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#000000' }} minTickGap={24} interval="preserveStartEnd" tickLine={false} axisLine={{ stroke: '#94a3b8' }} />
                  <YAxis
                    tickFormatter={(v) => fmtCurrency(Number(v), currencySym)}
                    tick={{ fontSize: 11, fill: '#000000' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={(v: unknown) => fmtCurrency(Number(v), currencySym)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#000000' }} />
                  <Area
                    type="monotone"
                    dataKey={metricFocus}
                    name={metricFocus === 'revenue' ? 'Revenue' : 'Profit'}
                    fill="rgba(37, 99, 235, 0.14)"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                  />
                  <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="3M Forecast"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 3.5, fill: '#f59e0b' }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="md:col-span-4 card-3d rounded-xl p-3.5 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-1 shrink-0">
              <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider">
                2. Regional Revenue Share
              </h4>
              <span className="text-[10px] font-mono text-slate-500">
                {selectedRegion === 'ALL' ? 'CLICK TO FILTER' : `FILTERED: ${selectedRegion.toUpperCase()}`}
              </span>
            </div>
            <div className={fullscreen ? 'flex-1 min-h-[160px]' : 'h-[210px] xl:h-[235px]'}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={normalizedRegions}
                    dataKey="revenue"
                    nameKey="region"
                    innerRadius="42%"
                    outerRadius="70%"
                    paddingAngle={3}
                    onClick={(_data, idx) => {
                      const reg = normalizedRegions[idx]?.region;
                      if (reg) {
                        setSelectedRegion((prev) => (prev === reg ? 'ALL' : reg));
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {normalizedRegions.map((entry, idx) => (
                      <Cell
                        key={entry.region}
                        fill={PIE_COLORS[idx % PIE_COLORS.length]}
                        opacity={selectedRegion === 'ALL' || selectedRegion === entry.region ? 1 : 0.45}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: unknown) => fmtCurrency(Number(v), currencySym)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#000000' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        {/* Row 3: 4-Col Top Products Bar | 4-Col Regional Margin % | 4-Col Clear Insights */}
        <div className="min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3">
          <section className="md:col-span-4 card-3d rounded-xl p-3.5 flex flex-col min-h-0">
            <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider mb-1.5 shrink-0">
              3. Top 5 Products ({metricFocus})
            </h4>
            <div className={fullscreen ? 'flex-1 min-h-[140px]' : 'h-[190px] xl:h-[210px]'}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topProductsChartData}
                  layout="vertical"
                  margin={{ top: 2, right: 14, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => fmtCurrency(Number(v), currencySym)}
                    tick={{ fontSize: 11, fill: '#000000' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#000000' }}
                    width={108}
                    interval={0}
                  />
                  <Tooltip
                    formatter={(v: unknown) => fmtCurrency(Number(v), currencySym)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Bar dataKey="value" name={metricFocus === 'revenue' ? 'Revenue' : 'Profit'} radius={[0, 4, 4, 0]} maxBarSize={16}>
                    {topProductsChartData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="md:col-span-4 card-3d rounded-xl p-3.5 flex flex-col min-h-0">
            <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider mb-1.5 shrink-0">
              {hasNonZeroMargin ? '4. Regional Profit Margin (%)' : '4. Regional Order Volume'}
            </h4>
            <div className={fullscreen ? 'flex-1 min-h-[140px]' : 'h-[190px] xl:h-[210px]'}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={normalizedRegions} margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#000000' }} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => (hasNonZeroMargin ? `${v}%` : `${v}`)}
                    tick={{ fontSize: 11, fill: '#000000' }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    formatter={(v: unknown) =>
                      hasNonZeroMargin ? `${Number(v).toFixed(1)}%` : `${Number(v).toLocaleString()} orders`
                    }
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Bar
                    dataKey={hasNonZeroMargin ? 'marginPct' : 'orders'}
                    name={hasNonZeroMargin ? 'Margin %' : 'Orders'}
                    fill={hasNonZeroMargin ? '#0d9488' : '#7c3aed'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className={`md:col-span-4 card-3d rounded-xl p-3.5 flex flex-col justify-between min-h-0 ${fullscreen ? '' : 'max-h-[260px]'}`}>
            <div className="flex items-center gap-1.5 mb-2 shrink-0">
              <Lightbulb className="w-4 h-4 text-amber-500" />
              <h4 className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wider">
                Key Executive Insights
              </h4>
            </div>
            <div className="space-y-1.5 overflow-y-auto pr-1 flex-1">
              {clearInsights.map((ins, i) => (
                <div
                  key={i}
                  className={`p-2 rounded-lg border text-xs leading-snug ${ins.bgClass}`}
                >
                  <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-mono font-bold mr-1.5 ${ins.badgeClass}`}>
                    {ins.tag}
                  </span>
                  <span className="text-slate-800">{ins.text}</span>
                </div>
              ))}
              {report?.recommendations?.[0] && (
                <div className="p-2 rounded-lg bg-violet-50 border border-violet-200 text-xs leading-snug text-slate-800">
                  <span className="inline-block px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[9px] font-mono font-bold mr-1.5">
                    ACTION
                  </span>
                  {report.recommendations[0]}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
