import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Play,
  Send,
  ShieldCheck,
  XCircle,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import { nexusApi } from '../services/api';
import { ChartsPanel } from '../components/ChartsPanel';
import type {
  AIEmployee,
  Dataset,
  Task,
  TaskResultsBundle,
  WorkingMode,
} from '../types/nexus';

const MILESTONE_PROMPT =
  'Analyze this sales dataset and identify the top five products, monthly revenue trends, total profit, missing values, and regional performance.';

interface AIEmployeePageProps {
  aiEmployee: AIEmployee | null;
  datasets: Dataset[];
  tasks: Task[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onNavigate: (page: string) => void;
  geminiConfigured: boolean;
}

export function AIEmployeePage({
  aiEmployee,
  datasets,
  tasks,
  selectedTaskId,
  onSelectTask,
  onRefreshWorkspace,
  onNavigate,
  geminiConfigured,
}: AIEmployeePageProps) {
  const [prompt, setPrompt] = useState(MILESTONE_PROMPT);
  const [title, setTitle] = useState('FY2025 Sales Performance & Quality Audit');
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [mode, setMode] = useState<WorkingMode>(aiEmployee?.configuration.defaultMode ?? 'autonomous');
  const [reasoningMode, setReasoningMode] = useState<'gemini' | 'deterministic'>(
    geminiConfigured ? (aiEmployee?.configuration.reasoningEngine ?? 'gemini') : 'deterministic'
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [bundle, setBundle] = useState<TaskResultsBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);

  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [approvalNote, setApprovalNote] = useState('');
  const [decidingApproval, setDecidingApproval] = useState(false);

  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [askingFollowUp, setAskingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDatasetId && datasets.length > 0) {
      const sorted = [...datasets].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSelectedDatasetId(sorted[0].id);
    }
  }, [datasets, selectedDatasetId]);

  useEffect(() => {
    if (!selectedTaskId) {
      setBundle(null);
      return;
    }
    let active = true;
    setLoadingBundle(true);
    nexusApi
      .getTaskResults(selectedTaskId)
      .then((res) => {
        if (active) setBundle(res);
      })
      .catch((err) => {
        if (active) setSubmitError(err instanceof Error ? err.message : 'Failed to load task.');
      })
      .finally(() => {
        if (active) setLoadingBundle(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTaskId]);

  async function handleAssignTask(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const targetDs = selectedDatasetId || datasets[0]?.id;
      const res = await nexusApi.createTask({
        title: title.trim() || undefined,
        description: prompt.trim(),
        mode,
        datasetIds: targetDs ? [targetDs] : [],
        deliverables: ['business_analysis', 'visualizations', 'ml_forecast', 'executive_report'],
        reasoningMode,
        autoExecute: true,
      });
      if (res.bundle) {
        setBundle(res.bundle);
      }
      onSelectTask(res.task.id);
      if (res.reasoningError) {
        setSubmitError(res.reasoningError);
      }
      await onRefreshWorkspace();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to assign task.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryDeterministic(taskId: string) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await nexusApi.executeTask(taskId, { reasoningMode: 'deterministic' });
      setBundle(res.bundle);
      setReasoningMode('deterministic');
      await onRefreshWorkspace();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprovalDecision(approvalId: string, decision: 'approved' | 'rejected') {
    setDecidingApproval(true);
    setSubmitError(null);
    try {
      const res = await nexusApi.decideApproval(approvalId, decision, approvalNote || undefined);
      setBundle(res.bundle);
      setApprovalNote('');
      if (res.reasoningError) {
        setSubmitError(res.reasoningError);
      }
      await onRefreshWorkspace();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Approval update failed.');
    } finally {
      setDecidingApproval(false);
    }
  }

  async function handleFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !followUpQuestion.trim()) return;
    setAskingFollowUp(true);
    setFollowUpError(null);
    try {
      const res = await nexusApi.askFollowUp(
        bundle.task.id,
        followUpQuestion.trim(),
        reasoningMode
      );
      setBundle((prev) =>
        prev ? { ...prev, task: { ...prev.task, messages: res.messages } } : prev
      );
      setFollowUpQuestion('');
    } catch (err: unknown) {
      setFollowUpError(err instanceof Error ? err.message : 'Follow-up query failed.');
    } finally {
      setAskingFollowUp(false);
    }
  }

  async function handleDownload(format: 'md' | 'html' | 'json') {
    if (!bundle?.report) return;
    const slug = bundle.report.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);
    await nexusApi.downloadReport(bundle.report.id, format, slug);
  }

  const pendingApproval = bundle?.approvals.find((a) => a.decision === 'pending') ?? null;
  const metrics = bundle?.analysisRun?.metricsSummary ?? null;

  return (
    <div className="space-y-6">
      {/* Assignment Composer */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {aiEmployee?.name ?? 'NEXUS Analyst'} Workspace
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Upload your data, describe what you want to analyze, and get charts, findings, and a report — all in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setAdvancedOpen(!advancedOpen)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              {advancedOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              {advancedOpen ? 'Hide Options' : 'Show Options'}
            </button>
          </div>
        </div>

        {advancedOpen && (
          <div className="pt-5 space-y-4 border-t border-slate-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Working mode">
                <button
                  type="button"
                  onClick={() => setMode('autonomous')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'autonomous'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Autonomous Mode
                </button>
                <button
                  type="button"
                  onClick={() => setMode('collaborative')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'collaborative'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Collaborative Mode
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Reasoning engine">
                <button
                  type="button"
                  onClick={() => setReasoningMode('gemini')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    reasoningMode === 'gemini'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gemini AI
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningMode('deterministic')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    reasoningMode === 'deterministic'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Deterministic Engine
                </button>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleAssignTask} className="pt-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Assignment Title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 Revenue & Product Mix Performance"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Dataset
              </label>
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {datasets
                  .slice()
                  .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                  .map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.displayName} ({ds.rowCount.toLocaleString()} rows · {ds.format.toUpperCase()})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                What do you want to analyze?
              </label>
              <button
                type="button"
                onClick={() => {
                  setTitle('Sales Performance Audit');
                  setPrompt(MILESTONE_PROMPT);
                }}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                Load Example Prompt
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Which region had the highest profit margin? Find top products by revenue and flag any data quality issues."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              NEXUS will profile your data, calculate metrics, generate charts, run quality checks, and write an executive report automatically.
            </p>
            <button
              type="submit"
              disabled={submitting || datasets.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              {submitting ? 'Analyzing Data...' : 'Start Analysis'}
            </button>
          </div>
        </form>

        {submitError && (
          <div className="mt-4 p-4 rounded-lg border border-red-200 bg-red-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <div className="text-xs text-red-800">
                <p className="font-semibold">AI Reasoning Notice</p>
                <p className="mt-0.5">{submitError}</p>
              </div>
            </div>
            {bundle?.task && (
              <button
                type="button"
                onClick={() => handleRetryDeterministic(bundle.task.id)}
                className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Run with Deterministic Engine
              </button>
            )}
          </div>
        )}
      </section>

      {/* Recent Assignment Switcher Strip */}
      {tasks.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0 mr-1">
            Assignments:
          </span>
          {tasks.slice(0, 6).map((t) => {
            const active = t.id === selectedTaskId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTask(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.title.length > 32 ? `${t.title.slice(0, 32)}...` : t.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Task Execution & Deliverables */}
      {loadingBundle ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
          Loading analytical workspace...
        </div>
      ) : !bundle ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">Ready for your first assignment</h2>
          <p className="text-sm text-slate-600 mt-1 max-w-xl mx-auto">
            Click <strong>Assign &amp; Run Analysis</strong> above to run the Milestone 01 sales evaluation on the pre-loaded FY2025 Enterprise Sales Dataset, or upload your own CSV/Excel workbook in Datasets.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Collaborative Approval Checkpoint Banner */}
          {pendingApproval && (
            <section className="bg-amber-50 border border-amber-300 rounded-lg p-6">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-2 max-w-3xl">
                  <div className="text-xs font-semibold text-amber-800">
                    Collaborative Checkpoint · Action Required
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {pendingApproval.title}
                  </h2>
                  <p className="text-sm text-slate-700">{pendingApproval.summary}</p>
                  <ul className="space-y-1.5 pt-2">
                    {pendingApproval.proposedDetails.map((detail, i) => (
                      <li key={i} className="text-xs text-slate-800 font-mono">
                        {i + 1}. {detail}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="w-full lg:w-80 space-y-2.5 shrink-0">
                  <input
                    value={approvalNote}
                    onChange={(e) => setApprovalNote(e.target.value)}
                    placeholder="Optional approval or revision note..."
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={decidingApproval}
                      onClick={() => handleApprovalDecision(pendingApproval.id, 'approved')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve &amp; Continue
                    </button>
                    <button
                      type="button"
                      disabled={decidingApproval}
                      onClick={() => handleApprovalDecision(pendingApproval.id, 'rejected')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Assignment Header + KPI Strip */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700 capitalize">
                    {bundle.task.mode} Mode
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Status:{' '}
                    <strong
                      className={
                        bundle.task.status === 'completed'
                          ? 'text-emerald-700'
                          : bundle.task.status === 'awaiting_approval'
                            ? 'text-amber-700'
                            : bundle.task.status === 'failed' || bundle.task.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-blue-700'
                      }
                    >
                      {bundle.task.status.replace('_', ' ')}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Engine:{' '}
                    {bundle.analysisRun?.reasoningProvider ??
                      (bundle.task.reasoningMode === 'gemini'
                        ? 'gemini-4-hydrogen'
                        : 'deterministic-engine')}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900 mt-1">{bundle.task.title}</h2>
                {bundle.task.interpretedObjective && (
                  <p className="text-sm text-slate-600 mt-0.5">{bundle.task.interpretedObjective}</p>
                )}
              </div>

              {bundle.report && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload('md')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Report (.md)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('html')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('json')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    JSON
                  </button>
                </div>
              )}
            </div>

            {metrics && (
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <div className="text-xs text-slate-500">Total Revenue</div>
                  <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                    ${metrics.totalRevenue.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    Avg order ${metrics.averageOrderValue.toLocaleString()}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Total Profit</div>
                  <div className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-1">
                    ${metrics.totalProfit.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    Net margin {metrics.profitMarginPct}%
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Top Product</div>
                  <div className="text-base font-semibold text-slate-900 mt-1.5 truncate">
                    {metrics.topProducts[0]?.product ?? 'N/A'}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {metrics.topProducts[0]
                      ? `$${metrics.topProducts[0].revenue.toLocaleString()} (${metrics.topProducts[0].sharePct}% share)`
                      : 'No product column'}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Data Quality Findings</div>
                  <div className="text-2xl font-semibold text-amber-700 font-mono tabular-nums mt-1">
                    {metrics.missingCellsCount} nulls
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {metrics.duplicateRowsCount} duplicates · {metrics.outlierCount} outliers
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Two-Column Execution Plan + Evidence-Backed Findings */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Multi-Agent Execution Plan */}
            <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Multi-Agent Workflow Plan
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {bundle.task.steps?.filter((s) => s.status === 'completed').length ?? 0} /{' '}
                  {bundle.task.steps?.length ?? 0} steps
                </span>
              </div>
              <ol className="divide-y divide-slate-100 mt-1">
                {(bundle.task.steps ?? []).map((step) => (
                  <li key={step.id} className="py-3.5 flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {step.status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : step.status === 'awaiting_approval' ? (
                        <Clock className="w-4 h-4 text-amber-600" />
                      ) : step.status === 'failed' ? (
                        <XCircle className="w-4 h-4 text-red-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {step.sequence}. {step.stepName}
                        </span>
                        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                          {step.agentName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {step.outputSummary ?? step.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Evidence-Backed Findings & Quality Control */}
            <section className="xl:col-span-7 space-y-6">
              {bundle.report && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <h3 className="text-sm font-semibold text-slate-900">Executive Summary</h3>
                  <p className="text-sm text-slate-700 leading-relaxed mt-2">
                    {bundle.report.executiveSummary}
                  </p>
                  {bundle.report.recommendations.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100">
                      <h4 className="text-xs font-semibold text-slate-900 mb-2">
                        Recommended Actions
                      </h4>
                      <ul className="space-y-1.5">
                        {bundle.report.recommendations.map((rec, i) => (
                          <li key={i} className="text-xs text-slate-700 leading-relaxed">
                            {i + 1}. {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Evidence-Backed Analytical Findings
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('analytics')}
                    className="text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    Open Full Analytics
                  </button>
                </div>
                {bundle.findings.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Findings will appear once the analytical execution stage completes.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {bundle.findings.map((finding) => (
                      <article key={finding.id} className="py-4">
                        <div className="flex items-center justify-between gap-3">
                          <h4 className="text-sm font-semibold text-slate-900">
                            {finding.title}
                          </h4>
                          <span
                            className={`text-xs font-medium capitalize shrink-0 ${
                              finding.severity === 'positive'
                                ? 'text-emerald-700'
                                : finding.severity === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {finding.category.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed mt-1">
                          {finding.description}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-500 tabular-nums">
                          {Object.entries(finding.evidence).map(([k, v], idx) => (
                            <span key={k}>
                              {idx > 0 && <span className="mr-3 text-slate-300">/</span>}
                              <span className="text-slate-400">{k}:</span>{' '}
                              <span className="text-slate-800">{String(v)}</span>
                            </span>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {bundle.evaluations.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Quality Control Reconciliation Audit
                    </h3>
                  </div>
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 pr-4 font-medium">Verification Check</th>
                          <th className="py-2 pr-4 font-medium">Status</th>
                          <th className="py-2 pr-4 font-medium">Actual</th>
                          <th className="py-2 font-medium">Audit Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {bundle.evaluations.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2.5 pr-4 font-medium text-slate-900">
                              {ev.metricName}
                            </td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={`font-medium capitalize ${
                                  ev.status === 'passed'
                                    ? 'text-emerald-700'
                                    : ev.status === 'warning'
                                      ? 'text-amber-700'
                                      : 'text-red-700'
                                }`}
                              >
                                {ev.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-700">
                              {ev.actualValue}
                            </td>
                            <td className="py-2.5 text-slate-600">{ev.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Interactive Charts Deliverable */}
          {bundle.visualizations.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Generated Visualizations</h3>
              <ChartsPanel visualizations={bundle.visualizations} compact />
            </div>
          )}

          {/* Grounded Follow-Up Q&A */}
          {bundle.analysisRun && (
            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Ask NEXUS Analyst About These Results
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Follow-up answers are grounded strictly in the verified metrics and model output from this run.
              </p>

              {(bundle.task.messages ?? []).length > 0 && (
                <div className="mt-4 space-y-3 max-h-72 overflow-y-auto pr-1">
                  {(bundle.task.messages ?? []).map((msg) => (
                    <div
                      key={msg.id}
                      className={`p-3.5 rounded-lg border text-xs leading-relaxed ${
                        msg.role === 'manager'
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-blue-50/40 border-blue-200/70 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                        <span className="font-semibold text-slate-700">
                          {msg.role === 'manager' ? 'Manager' : 'NEXUS Analyst'}
                        </span>
                        <span>{msg.provider ?? ''}</span>
                      </div>
                      <div className="whitespace-pre-line">{msg.content}</div>
                    </div>
                  ))}
                </div>
              )}

              {followUpError && (
                <div className="mt-3 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                  {followUpError}
                </div>
              )}

              <form onSubmit={handleFollowUp} className="mt-4 flex items-center gap-2">
                <input
                  value={followUpQuestion}
                  onChange={(e) => setFollowUpQuestion(e.target.value)}
                  placeholder="Ask e.g. 'Which region has the lowest margin?' or 'Summarize the 3-month forecast'"
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={askingFollowUp || !followUpQuestion.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {askingFollowUp ? 'Answering...' : 'Ask'}
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
