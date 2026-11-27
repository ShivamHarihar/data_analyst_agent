import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import type { OverviewPayload } from '../types/nexus';

interface OverviewPageProps {
  overview: OverviewPayload | null;
  onNavigate: (page: string) => void;
  onOpenTask: (taskId: string) => void;
}

export function OverviewPage({ overview, onNavigate, onOpenTask }: OverviewPageProps) {
  if (!overview) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        Loading workspace overview...
      </div>
    );
  }

  const completedCriteria = overview.milestoneChecklist.filter((m) => m.completed).length;
  const totalCriteria = overview.milestoneChecklist.length;
  const pct = Math.round((completedCriteria / Math.max(totalCriteria, 1)) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Workspace Overview</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {overview.workspace.name} · {overview.workspace.industry} · Default mode:{' '}
            <span className="capitalize font-medium text-slate-800">
              {overview.aiEmployee.configuration.defaultMode}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('employee')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap self-start"
        >
          Assign New Task
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* KPI Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Completed Assignments</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {overview.stats.completedTasks} / {overview.stats.totalTasks}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {overview.stats.pendingApprovals} pending approval(s)
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Active Datasets</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {overview.stats.totalDatasets}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {overview.stats.totalDataSources} SQL data source(s)
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Published Reports</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {overview.stats.totalReports}
          </div>
          <div className="text-xs text-slate-500 mt-1">Markdown, HTML &amp; JSON</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Audited Tool Runs</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {overview.stats.totalToolExecutions}
          </div>
          <div className="text-xs text-slate-500 mt-1">Deterministic + AI synthesis</div>
        </div>
      </section>

      {/* Two-Column Milestone 01 Tracker + Recent Assignments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Milestone 01 — Foundation Acceptance Criteria
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live verification progress across your workspace workflow
              </p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <div className="text-sm font-semibold text-slate-900">
                {completedCriteria} / {totalCriteria}
              </div>
              <div className="text-xs text-blue-700">{pct}%</div>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-4">
            <div
              className="h-full bg-blue-700 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <ul className="mt-5 divide-y divide-slate-100">
            {overview.milestoneChecklist.map((item) => (
              <li key={item.id} className="py-2.5 flex items-center gap-3 text-sm">
                {item.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                )}
                <span className={item.completed ? 'text-slate-900' : 'text-slate-500'}>
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="xl:col-span-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Recent Assignments</h2>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                View All Tasks
              </button>
            </div>
            {overview.recentTasks.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-slate-600">No assignments executed yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('employee')}
                  className="mt-3 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  Run Milestone 01 Assignment
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {overview.recentTasks.map((task) => (
                  <li key={task.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenTask(task.id)}
                        className="text-sm font-medium text-slate-900 hover:text-blue-700 truncate block text-left"
                      >
                        {task.title}
                      </button>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="capitalize">{task.mode}</span> ·{' '}
                        <span className="capitalize">{task.status.replace('_', ' ')}</span> ·{' '}
                        {new Date(task.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenTask(task.id)}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Agent Architecture</h2>
              <span className="text-xs text-slate-500">8 specialized roles</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 pt-4 text-xs">
              <div>
                <div className="font-semibold text-slate-900">Orchestrator</div>
                <div className="text-slate-500">Plans workflows and enforces approval policies</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Data Engineer</div>
                <div className="text-slate-500">Profiles schemas, cleans nulls &amp; duplicates</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Data Analyst</div>
                <div className="text-slate-500">Descriptive stats, aggregations &amp; IQR outliers</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">SQL Analyst</div>
                <div className="text-slate-500">Read-only validated SQL with table allowlists</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">ML Analyst</div>
                <div className="text-slate-500">OLS forecasting &amp; Pearson correlations</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">BI &amp; Reporting Analysts</div>
                <div className="text-slate-500">Interactive charts &amp; downloadable reports</div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
