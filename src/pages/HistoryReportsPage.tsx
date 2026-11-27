import { useState } from 'react';
import { CheckSquare, FileText } from 'lucide-react';
import { TasksPage } from './TasksPage';
import { ReportsPage } from './ReportsPage';
import type { Approval, OverviewPayload, Report, Task } from '../types/nexus';

interface HistoryReportsPageProps {
  overview: OverviewPayload | null;
  tasks: Task[];
  approvals: Approval[];
  reports: Report[];
  onOpenTask: (taskId: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onNavigate: (page: string) => void;
}

export function HistoryReportsPage({
  overview,
  tasks,
  approvals,
  reports,
  onOpenTask,
  onRefreshWorkspace,
  onNavigate,
}: HistoryReportsPageProps) {
  const [tab, setTab] = useState<'tasks' | 'reports'>('tasks');
  const pendingCount = approvals.filter((a) => a.decision === 'pending').length;

  return (
    <div className="space-y-6">
      {overview && (
        <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 shadow-2xs">
          <div className="p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">Completed Runs</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {overview.stats.completedTasks} / {overview.stats.totalTasks}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">Active Datasets</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {overview.stats.totalDatasets}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">Published Reports</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {overview.stats.totalReports}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">Tool Executions</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-600 mt-1">
              {overview.stats.totalToolExecutions}
            </div>
          </div>
        </section>
      )}

      <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg shadow-2xs">
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            tab === 'tasks'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5" />
          Assignments &amp; Approvals ({tasks.length})
          {pendingCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-[10px] font-mono bg-amber-100 text-amber-800 rounded">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            tab === 'reports'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Executive Reports ({reports.length})
        </button>
      </div>

      {tab === 'tasks' ? (
        <TasksPage
          tasks={tasks}
          approvals={approvals}
          onOpenTask={onOpenTask}
          onRefreshWorkspace={onRefreshWorkspace}
        />
      ) : (
        <ReportsPage reports={reports} onNavigate={onNavigate} />
      )}
    </div>
  );
}
