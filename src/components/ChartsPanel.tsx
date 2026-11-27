import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Visualization } from '../types/nexus';

function formatTickValue(val: number, sym = '$'): string {
  if (Math.abs(val) >= 1_000_000) return `${sym}${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `${sym}${(val / 1_000).toFixed(0)}k`;
  return `${sym}${val}`;
}

function formatTooltipValue(val: unknown, sym = '$'): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val ?? '');
  return `${sym}${num.toLocaleString()}`;
}

interface ChartsPanelProps {
  visualizations: Visualization[];
  compact?: boolean;
  currencySymbol?: string;
}

export function ChartsPanel({ visualizations, compact = false, currencySymbol = '$' }: ChartsPanelProps) {
  if (visualizations.length === 0) {
    return (
      <div className="border border-slate-200 bg-white rounded-xl p-8 text-center shadow-2xs">
        <p className="text-sm font-medium text-slate-900">No charts generated yet</p>
        <p className="text-xs text-slate-500 mt-1">
          Run an analytical investigation to synthesize trend, product, regional, and forecast charts.
        </p>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 ${compact ? 'xl:grid-cols-2' : 'lg:grid-cols-2'} gap-5`}>
      {visualizations.map((viz) => (
        <section
          key={viz.id}
          className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col shadow-2xs"
        >
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">{viz.title}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{viz.subtitle}</p>
          </div>
          <div className="w-full h-64 min-h-[256px]">
            <ResponsiveContainer width="100%" height="100%">
              {viz.chartType === 'composed' ? (
                <ComposedChart data={viz.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatTickValue(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={(v: unknown) => formatTooltipValue(v, currencySymbol)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: '#334155' }} />
                  {viz.series[0] && (
                    <Bar
                      dataKey={viz.series[0].key}
                      name={viz.series[0].label}
                      fill={viz.series[0].color}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                  )}
                  {viz.series[1] && (
                    <Line
                      type="monotone"
                      dataKey={viz.series[1].key}
                      name={viz.series[1].label}
                      stroke={viz.series[1].color}
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: viz.series[1].color }}
                    />
                  )}
                </ComposedChart>
              ) : viz.chartType === 'line' ? (
                <LineChart data={viz.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatTickValue(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={(v: unknown) => formatTooltipValue(v, currencySymbol)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: '#334155' }} />
                  {viz.series.map((s, idx) => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={2.5}
                      strokeDasharray={idx === 1 ? '6 4' : undefined}
                      dot={{ r: 3.5, fill: s.color }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              ) : (
                <BarChart data={viz.data} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 14)}...` : v)}
                  />
                  <YAxis
                    tickFormatter={(v) => formatTickValue(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={(v: unknown) => formatTooltipValue(v, currencySymbol)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#0f172a',
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: '#334155' }} />
                  {viz.series.map((s) => (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.label}
                      fill={s.color}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      ))}
    </div>
  );
}
