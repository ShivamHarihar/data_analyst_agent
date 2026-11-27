import { useEffect, useState } from 'react';
import { BarChart3, ArrowRight } from 'lucide-react';
import { nexusApi } from '../services/api';
import { PowerBIReportCanvas } from '../components/PowerBIReportCanvas';
import type { Task, TaskResultsBundle } from '../types/nexus';

interface PowerBIPageProps {
  tasks: Task[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onNavigateWorkspace: () => void;
}

export function PowerBIPage({
  tasks,
  selectedTaskId,
  onSelectTask,
  onNavigateWorkspace,
}: PowerBIPageProps) {
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const activeTaskId =
    (selectedTaskId && completedTasks.some((t) => t.id === selectedTaskId)
      ? selectedTaskId
      : completedTasks[0]?.id) ?? null;

  const [bundle, setBundle] = useState<TaskResultsBundle | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeTaskId) {
      setBundle(null);
      return;
    }
    let active = true;
    setLoading(true);
    nexusApi
      .getTaskResults(activeTaskId)
      .then((res) => {
        if (active) setBundle(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTaskId]);

  if (completedTasks.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3 shadow-xs">
        <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
          <BarChart3 className="w-5 h-5 text-amber-600" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">No Power BI Report Ready Yet</h2>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Upload a dataset and complete an investigation in the Analyst Workspace to generate an interactive 16:9 Power BI landscape report.
        </p>
        <button
          type="button"
          onClick={onNavigateWorkspace}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          Go to Analyst Workspace
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-sm font-bold text-slate-900 truncate">Power BI Executive Report</h1>
          <span className="hidden sm:inline text-xs text-slate-500 truncate">
            Single-frame 16:9 landscape view
          </span>
        </div>
        <select
          aria-label="Select completed analysis"
          value={activeTaskId ?? ''}
          onChange={(e) => onSelectTask(e.target.value)}
          className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 max-w-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          {completedTasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </div>

      {loading || !bundle?.analysisRun ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs font-mono text-slate-500">
          LOADING POWER BI LANDSCAPE CANVAS...
        </div>
      ) : (
        <PowerBIReportCanvas
          reportTitle={bundle.report?.title ?? bundle.task.title}
          analysisRun={bundle.analysisRun}
          mlModel={bundle.mlModel}
          profile={bundle.profile}
          evaluations={bundle.evaluations}
          report={bundle.report}
        />
      )}
    </div>
  );
}
