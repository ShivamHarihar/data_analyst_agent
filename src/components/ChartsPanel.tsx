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

function formatTickValue(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(0)}k`;
  return `$${val}`;
}

function formatTooltipValue(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val ?? '');
  return `$${num.toLocaleString()}`;
}

interface ChartsPanelProps {
  visualizations: Visualization[];
  compact?: boolean;
}

export function ChartsPanel({ visualizations, compact = false }: ChartsPanelProps) {
  if (visualizations.length === 0) {
    return (
      <div className="border border-slate-200 bg-white rounded-lg p-8 text-center">
        <p className="text-sm font-medium text-slate-900">No charts generated yet</p>
        <p className="text-xs text-slate-500 mt-1">
          Assign an analytical task to generate monthly trends, top product rankings, regional breakdowns, and forecasts.
        </p>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 ${compact ? 'xl:grid-cols-2' : 'lg:grid-cols-2'} gap-5`}>
      {visualizations.map((viz) => (
        <section
          key={viz.id}
          className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col"
        >
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">{viz.title}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{viz.subtitle}</p>
          </div>
          <div className="w-full h-64 min-h-[256px]">
            <ResponsiveContainer width="100%" height="100%">
              {viz.chartType === 'composed' ? (
                <ComposedChart data={viz.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatTickValue}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={formatTooltipValue}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatTickValue}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={formatTooltipValue}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey={viz.xKey}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 14)}...` : v)}
                  />
                  <YAxis
                    tickFormatter={formatTickValue}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={formatTooltipValue}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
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
