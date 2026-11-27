import { useEffect, useState } from 'react';
import { nexusApi } from '../services/api';
import { ChartsPanel } from '../components/ChartsPanel';
import type { Task, TaskResultsBundle } from '../types/nexus';

interface AnalyticsPageProps {
  tasks: Task[];
  selectedTaskId: string | null;
  onSelectTask: (id: string) => void;
  onNavigate: (page: string) => void;
}

export function AnalyticsPage({
  tasks,
  selectedTaskId,
  onSelectTask,
  onNavigate,
}: AnalyticsPageProps) {
  const completedTasks = tasks.filter((t) => t.status === 'completed' || t.status === 'awaiting_approval');
  const activeId = selectedTaskId ?? completedTasks[0]?.id ?? null;

  const [bundle, setBundle] = useState<TaskResultsBundle | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeId) {
      setBundle(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    nexusApi
      .getTaskResults(activeId)
      .then((res) => {
        if (mounted) setBundle(res);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeId]);

  if (!activeId || (!loading && !bundle?.analysisRun)) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Analytics &amp; Predictive Modeling</h1>
        <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
          Run an analytical assignment from the AI Employee page to populate interactive charts, product/regional tables, correlations, outliers, and OLS forecasts.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('employee')}
          className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
        >
          Go to AI Employee
        </button>
      </div>
    );
  }

  const metrics = bundle?.analysisRun?.metricsSummary;
  const ml = bundle?.mlModel;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Analytics, Correlations &amp; ML Forecasting
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Deterministic computations, BI visualizations, OLS trend projections, and IQR outlier diagnostics.
          </p>
        </div>
        {completedTasks.length > 0 && (
          <select
            value={activeId}
            onChange={(e) => onSelectTask(e.target.value)}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white max-w-xs"
          >
            {completedTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading || !metrics ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
          Loading analytical artifacts...
        </div>
      ) : (
        <>
          <ChartsPanel visualizations={bundle?.visualizations ?? []} />

          {/* Top Products & Regional Tables */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Top Products Performance</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Product</th>
                      <th className="py-2.5 px-4 font-medium text-right">Revenue</th>
                      <th className="py-2.5 px-4 font-medium text-right">Profit</th>
                      <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                      <th className="py-2.5 px-4 font-medium text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {metrics.topProducts.slice(0, 8).map((p) => (
                      <tr key={p.product}>
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-900">
                          {p.product}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-900">
                          ${p.revenue.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-emerald-700">
                          ${p.profit.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-700">{p.marginPct}%</td>
                        <td className="py-2.5 px-4 text-right text-slate-500">{p.sharePct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Regional Performance</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Region</th>
                      <th className="py-2.5 px-4 font-medium text-right">Revenue</th>
                      <th className="py-2.5 px-4 font-medium text-right">Profit</th>
                      <th className="py-2.5 px-4 font-medium text-right">Orders</th>
                      <th className="py-2.5 px-4 font-medium text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {metrics.regionalPerformance.map((r) => (
                      <tr key={r.region}>
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-900">
                          {r.region}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-900">
                          ${r.revenue.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-emerald-700">
                          ${r.profit.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-700">{r.orders}</td>
                        <td className="py-2.5 px-4 text-right text-slate-500">{r.sharePct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* ML Model Evaluation + Correlations + Outliers */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {ml && (
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    ML Analyst — Forecast Model Evaluation
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{ml.algorithm}</p>
                </div>
                <div className="grid grid-cols-3 gap-4 py-3 border-y border-slate-200 font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">R-Squared (R²)</div>
                    <div className="text-base font-semibold text-slate-900 mt-0.5">
                      {ml.metrics.r2.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">RMSE</div>
                    <div className="text-base font-semibold text-slate-900 mt-0.5">
                      ${ml.metrics.rmse.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Monthly Slope</div>
                    <div className="text-base font-semibold text-blue-700 mt-0.5">
                      {ml.metrics.slopePerPeriod >= 0 ? '+' : ''}$
                      {ml.metrics.slopePerPeriod.toLocaleString()}
                    </div>
                  </div>
                </div>
                {ml.forecast.length > 0 && (
                  <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-sans">
                        <th className="py-2 font-medium">Forecast Period</th>
                        <th className="py-2 text-right font-medium">Projected Revenue</th>
                        <th className="py-2 text-right font-medium">Confidence Interval</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ml.forecast.map((f) => (
                        <tr key={f.period}>
                          <td className="py-2 text-slate-900">{f.period}</td>
                          <td className="py-2 text-right font-semibold text-blue-700">
                            ${f.predictedRevenue.toLocaleString()}
                          </td>
                          <td className="py-2 text-right text-slate-500">
                            ${f.lowerBound.toLocaleString()} – ${f.upperBound.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            )}

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Pearson Correlations &amp; IQR Outliers
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Numeric feature relationships and statistical anomalies flagged above 1.5x IQR
                </p>
              </div>
              {ml && ml.featureCorrelations.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">Top Numeric Correlations</h3>
                  <div className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                    {ml.featureCorrelations.slice(0, 5).map((c) => (
                      <div key={`${c.featureA}-${c.featureB}`} className="py-1.5 flex justify-between">
                        <span className="text-slate-700">
                          {c.featureA} vs {c.featureB}
                        </span>
                        <span
                          className={
                            Math.abs(c.pearsonR) >= 0.7
                              ? 'text-blue-700 font-semibold'
                              : 'text-slate-600'
                          }
                        >
                          r = {c.pearsonR.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  Flagged High-Value Outliers ({metrics.outliers.length})
                </h3>
                {metrics.outliers.length === 0 ? (
                  <p className="text-xs text-slate-500">No statistical outliers detected.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                    {metrics.outliers.slice(0, 5).map((o) => (
                      <div key={o.rowIndex} className="py-1.5 flex justify-between gap-2">
                        <span className="text-slate-700 truncate">
                          Row #{o.rowIndex} ({o.label})
                        </span>
                        <span className="text-amber-700 font-medium whitespace-nowrap">
                          ${o.value.toLocaleString()} (fence ${o.thresholdHigh.toLocaleString()})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
