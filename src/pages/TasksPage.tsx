import { useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { Approval, Task } from '../types/nexus';

interface TasksPageProps {
  tasks: Task[];
  approvals: Approval[];
  onOpenTask: (taskId: string) => void;
  onRefreshWorkspace: () => Promise<void>;
}

export function TasksPage({
  tasks,
  approvals,
  onOpenTask,
  onRefreshWorkspace,
}: TasksPageProps) {
  const [filter, setFilter] = useState<'all' | 'autonomous' | 'collaborative' | 'awaiting_approval'>('all');
  const [busyApprovalId, setBusyApprovalId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingApprovals = approvals.filter((a) => a.decision === 'pending');

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'awaiting_approval') return t.status === 'awaiting_approval';
    return t.mode === filter;
  });

  async function handleApproval(id: string, decision: 'approved' | 'rejected') {
    setBusyApprovalId(id);
    setError(null);
    try {
      await nexusApi.decideApproval(id, decision);
      await onRefreshWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setBusyApprovalId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Tasks &amp; Approval Queue</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track autonomous executions, collaborative checkpoints, and completed deliverables.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['all', 'autonomous', 'collaborative', 'awaiting_approval'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {key === 'all'
                ? 'All'
                : key === 'awaiting_approval'
                  ? `Pending (${pendingApprovals.length})`
                  : key === 'autonomous'
                    ? 'Autonomous'
                    : 'Collaborative'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
          {error}
        </div>
      )}

      {pendingApprovals.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Pending Collaborative Approvals ({pendingApprovals.length})
            </h2>
            <span className="text-xs text-amber-800">Human checkpoint enforcement active</span>
          </div>
          <div className="divide-y divide-amber-200/70">
            {pendingApprovals.map((app) => (
              <div
                key={app.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900">{app.title}</div>
                  <p className="text-xs text-slate-700">{app.summary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyApprovalId === app.id}
                    onClick={() => handleApproval(app.id, 'approved')}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    Approve &amp; Resume
                  </button>
                  <button
                    type="button"
                    disabled={busyApprovalId === app.id}
                    onClick={() => handleApproval(app.id, 'rejected')}
                    className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTask(app.taskId)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No tasks match this filter yet. Assign a task from the AI Employee workspace.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Assignment</th>
                  <th className="py-3 px-4 font-medium">Mode</th>
                  <th className="py-3 px-4 font-medium">Engine</th>
                  <th className="py-3 px-4 font-medium">Progress</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Created</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTasks.map((t) => {
                  const completedSteps = t.steps?.filter((s) => s.status === 'completed').length ?? 0;
                  const totalSteps = t.steps?.length ?? 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-medium text-slate-900 truncate">{t.title}</div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">{t.description}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                        {t.mode}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 font-mono whitespace-nowrap">
                        {t.reasoningMode === 'gemini' ? 'gemini-4-hydrogen' : 'deterministic'}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {completedSteps} / {totalSteps || 8} steps
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ${
                            t.status === 'completed'
                              ? 'text-emerald-700'
                              : t.status === 'awaiting_approval'
                                ? 'text-amber-700'
                                : t.status === 'failed' || t.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-blue-700'
                          }`}
                        >
                          {t.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : t.status === 'failed' || t.status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {t.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(t.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenTask(t.id)}
                          className="text-xs font-medium text-blue-700 hover:text-blue-800"
                        >
                          Open Workspace
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
