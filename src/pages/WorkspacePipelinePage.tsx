import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import { nexusApi } from '../services/api';
import { ChartsPanel } from '../components/ChartsPanel';
import { PowerBIReportCanvas } from '../components/PowerBIReportCanvas';
import type {
  AIEmployee,
  CleaningOptions,
  CleaningPreview,
  Dataset,
  SQLQueryResult,
  Task,
  TaskResultsBundle,
  WorkingMode,
} from '../types/nexus';

type PipelineStage = 1 | 2 | 3 | 4;

interface WorkspacePipelinePageProps {
  aiEmployee: AIEmployee | null;
  datasets: Dataset[];
  tasks: Task[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onRefreshWorkspace: () => Promise<void>;
  geminiConfigured: boolean;
}

const STAGES: Array<{ id: PipelineStage; label: string; subtitle: string }> = [
  { id: 1, label: 'Data & Audit', subtitle: 'Ingest, schema & clean' },
  { id: 2, label: 'Brief & Mode', subtitle: 'Objective & guardrails' },
  { id: 3, label: 'Agent Trace', subtitle: 'SQL, ML & QC telemetry' },
  { id: 4, label: 'Intelligence', subtitle: 'Executive BI, copilot & export' },
];

function buildDynamicSuggestions(dataset: Dataset | null): Array<{ title: string; prompt: string }> {
  const name = dataset?.displayName || 'this dataset';
  const cols = dataset?.profile?.detectedSemanticColumns;
  const suggestions: Array<{ title: string; prompt: string }> = [];

  if (cols?.revenueColumn || cols?.profitColumn) {
    const parts: string[] = [];
    if (cols.productColumn) parts.push(`top products (${cols.productColumn})`);
    if (cols.dateColumn) parts.push(`monthly trends (${cols.dateColumn})`);
    if (cols.regionColumn) parts.push(`regional breakdown (${cols.regionColumn})`);
    if (cols.profitColumn) parts.push(`margin & profit (${cols.profitColumn})`);
    suggestions.push({
      title: `${name} — Performance & Trend Audit`,
      prompt: `Analyze ${name} and identify ${parts.join(', ') || 'key performance drivers'}, missing values, and anomalies.`,
    });
  }

  suggestions.push({
    title: `${name} — Data Quality & Anomaly Report`,
    prompt: `Audit ${name} for missing values, duplicate records, statistical outliers, and summarize key distributions.`,
  });

  if (cols?.dateColumn && cols?.revenueColumn) {
    suggestions.push({
      title: `${name} — 3-Month Forecast & Growth Drivers`,
      prompt: `Evaluate historical growth in ${name}, build a 3-month revenue projection, and highlight the strongest correlations.`,
    });
  }

  return suggestions;
}

export function WorkspacePipelinePage({
  aiEmployee,
  datasets,
  tasks,
  selectedTaskId,
  onSelectTask,
  onRefreshWorkspace,
  geminiConfigured,
}: WorkspacePipelinePageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stage, setStage] = useState<PipelineStage>(selectedTaskId ? 4 : 1);
  const [dragActive, setDragActive] = useState(false);

  // Stage 1: Data & Audit state
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [datasetDetail, setDatasetDetail] = useState<Dataset | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cleanOpts, setCleanOpts] = useState<CleaningOptions>({
    dropDuplicates: true,
    fillNumericNulls: 'median',
    fillCategoricalNulls: 'unknown',
    standardizeDates: true,
    trimWhitespace: true,
  });
  const [cleanPreview, setCleanPreview] = useState<CleaningPreview | null>(null);
  const [cleaningBusy, setCleaningBusy] = useState(false);
  const [cleanNotice, setCleanNotice] = useState<string | null>(null);

  // Stage 2: Brief & Mode state
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<WorkingMode>(aiEmployee?.configuration.defaultMode ?? 'autonomous');
  const [reasoningMode, setReasoningMode] = useState<'gemini' | 'deterministic'>(
    geminiConfigured ? (aiEmployee?.configuration.reasoningEngine ?? 'gemini') : 'deterministic'
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Stage 3 & 4: Investigation & Results state
  const [bundle, setBundle] = useState<TaskResultsBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [selectedStepSeq, setSelectedStepSeq] = useState<number>(1);
  const [approvalNote, setApprovalNote] = useState('');
  const [decidingApproval, setDecidingApproval] = useState(false);

  // Inline SQL explorer in Stage 3
  const [customSql, setCustomSql] = useState(
    'SELECT region, SUM(revenue) AS total_revenue, SUM(profit) AS total_profit FROM sales_orders GROUP BY region ORDER BY total_revenue DESC LIMIT 10'
  );
  const [sqlResult, setSqlResult] = useState<SQLQueryResult | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [runningSql, setRunningSql] = useState(false);

  // Stage 4: Follow-up Q&A & Markdown toggle
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [askingFollowUp, setAskingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [reportView, setReportView] = useState<'powerbi' | 'narrative'>('powerbi');

  useEffect(() => {
    if (!selectedDatasetId && datasets.length > 0) {
      const sorted = [...datasets].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setSelectedDatasetId(sorted[0].id);
    }
  }, [datasets, selectedDatasetId]);

  useEffect(() => {
    if (!selectedDatasetId) {
      setDatasetDetail(null);
      return;
    }
    let active = true;
    setLoadingDataset(true);
    setCleanPreview(null);
    setCleanNotice(null);
    nexusApi
      .getDataset(selectedDatasetId)
      .then((res) => {
        if (active) setDatasetDetail(res.dataset);
      })
      .finally(() => {
        if (active) setLoadingDataset(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDatasetId]);

  const suggestions = useMemo(() => buildDynamicSuggestions(datasetDetail), [datasetDetail]);

  useEffect(() => {
    if (suggestions.length > 0 && !prompt) {
      setTitle(suggestions[0].title);
      setPrompt(suggestions[0].prompt);
    }
  }, [suggestions, prompt]);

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
        if (!active) return;
        setBundle(res);
        const sem = res.profile?.detectedSemanticColumns;
        const reg = sem?.regionColumn;
        const rev = sem?.revenueColumn;
        if (reg && rev && /^[a-zA-Z0-9_]+$/.test(reg) && /^[a-zA-Z0-9_]+$/.test(rev)) {
          setCustomSql(`SELECT ${reg}, SUM(${rev}) AS total_revenue, COUNT(*) AS orders FROM sales_orders GROUP BY ${reg} ORDER BY total_revenue DESC LIMIT 10`);
        } else {
          setCustomSql('SELECT * FROM sales_orders LIMIT 15');
        }
        setStage(res.task.status === 'completed' ? 4 : 3);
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

  async function processUpload(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const res = await nexusApi.uploadDataset(file);
      onSelectTask(null);
      setBundle(null);
      setStage(1);
      await onRefreshWorkspace();
      setSelectedDatasetId(res.dataset.id);
      setTitle('');
      setPrompt('');
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await processUpload(file);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processUpload(file);
  }

  async function handleCleanPreview() {
    if (!selectedDatasetId) return;
    setCleaningBusy(true);
    setCleanNotice(null);
    try {
      const res = await nexusApi.cleanPreview(selectedDatasetId, cleanOpts);
      setCleanPreview(res.preview);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Cleaning preview failed.');
    } finally {
      setCleaningBusy(false);
    }
  }

  async function handleCleanApply() {
    if (!selectedDatasetId) return;
    setCleaningBusy(true);
    setCleanNotice(null);
    try {
      const res = await nexusApi.cleanApply(selectedDatasetId, cleanOpts);
      await onRefreshWorkspace();
      setSelectedDatasetId(res.dataset.id);
      setCleanPreview(null);
      setCleanNotice(`Cleaned dataset created: "${res.dataset.displayName}" (${res.dataset.rowCount} rows).`);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Cleaning apply failed.');
    } finally {
      setCleaningBusy(false);
    }
  }

  async function executeAnalysis() {
    if (!selectedDatasetId) {
      setSubmitError('Select or upload a dataset first.');
      return;
    }
    if (!prompt.trim()) {
      setSubmitError('Describe what you want the analyst to investigate.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await nexusApi.createTask({
        title: title.trim() || undefined,
        description: prompt.trim(),
        mode,
        datasetIds: [selectedDatasetId],
        reasoningMode,
        autoExecute: true,
      });
      await onRefreshWorkspace();
      onSelectTask(res.task.id);
      if (res.bundle) {
        setBundle(res.bundle);
        setStage(res.task.status === 'completed' ? 4 : 3);
      } else {
        setStage(3);
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to run analysis.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRunAnalysis(e: React.FormEvent) {
    e.preventDefault();
    await executeAnalysis();
  }

  async function handleApprovalDecision(approvalId: string, decision: 'approved' | 'rejected') {
    setDecidingApproval(true);
    try {
      const res = await nexusApi.decideApproval(approvalId, decision, approvalNote.trim() || undefined);
      setApprovalNote('');
      await onRefreshWorkspace();
      setBundle(res.bundle);
      if (res.task.status === 'completed') {
        setStage(4);
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setDecidingApproval(false);
    }
  }

  async function handleRunCustomSql(e: React.FormEvent) {
    e.preventDefault();
    setRunningSql(true);
    setSqlError(null);
    try {
      const res = await nexusApi.runSQL(customSql);
      setSqlResult(res.result);
    } catch (err: unknown) {
      setSqlResult(null);
      setSqlError(err instanceof Error ? err.message : 'SQL execution failed.');
    } finally {
      setRunningSql(false);
    }
  }

  async function submitFollowUp(questionText: string) {
    if (!bundle?.task.id || !questionText.trim()) return;
    setAskingFollowUp(true);
    setFollowUpError(null);
    try {
      await nexusApi.askFollowUp(bundle.task.id, questionText.trim(), reasoningMode);
      setFollowUpQuestion('');
      const refreshed = await nexusApi.getTaskResults(bundle.task.id);
      setBundle(refreshed);
    } catch (err: unknown) {
      setFollowUpError(err instanceof Error ? err.message : 'Follow-up failed.');
    } finally {
      setAskingFollowUp(false);
    }
  }

  async function handleFollowUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitFollowUp(followUpQuestion);
  }

  async function handleDownload(format: 'md' | 'html' | 'json') {
    if (!bundle?.report) return;
    const slug = bundle.report.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);
    await nexusApi.downloadReport(bundle.report.id, format, slug);
  }

  function handleStartNew() {
    onSelectTask(null);
    setBundle(null);
    setTitle('');
    setPrompt('');
    setStage(1);
  }

  const pendingApproval = bundle?.approvals.find((a) => a.decision === 'pending') ?? null;
  const activeStep =
    bundle?.task.steps?.find((s) => s.sequence === selectedStepSeq) ?? bundle?.task.steps?.[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Top Pipeline Command Header + 4-Stage Stepper */}
      <section className="card-3d rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0 mt-0.5">
              <Cpu className="w-4 h-4 text-indigo-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-slate-900 tracking-tight">
                  {aiEmployee?.name ?? 'AnalytixIQ Analyst'}
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-mono rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold">
                  MULTI-AGENT PIPELINE
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                End-to-end analytical runtime: schema audit, deterministic stats, SQL verification, and executive synthesis.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {tasks.length > 0 && (
              <select
                aria-label="Load recent assignment"
                value={selectedTaskId ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) handleStartNew();
                  else onSelectTask(val);
                }}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 max-w-[240px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">+ New Analysis Run</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} [{t.status}]
                  </option>
                ))}
              </select>
            )}
            {bundle && (
              <button
                type="button"
                onClick={handleStartNew}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                New Run
              </button>
            )}
          </div>
        </div>

        {/* 4-Stage Precision Stepper */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {STAGES.map((s) => {
            const isActive = stage === s.id;
            const isReachable = s.id <= 2 || Boolean(bundle);
            return (
              <button
                key={s.id}
                type="button"
                disabled={!isReachable}
                onClick={() => isReachable && setStage(s.id)}
                className={`relative text-left p-2.5 sm:p-3 rounded-lg border transition-all ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-50/70 shadow-2xs'
                    : isReachable
                      ? 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50'
                      : 'border-slate-100 bg-slate-50/40 opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[10px] font-mono tracking-wider font-semibold ${
                      isActive ? 'text-indigo-700' : 'text-slate-500'
                    }`}
                  >
                    STAGE 0{s.id}
                  </span>
                  {s.id < stage && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                </div>
                <div className="text-xs font-semibold text-slate-900 mt-1">{s.label}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{s.subtitle}</div>
              </button>
            );
          })}
        </div>
      </section>

      {submitError && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-mono">
          {submitError}
        </div>
      )}

      <AnimatePresence mode="wait">
        {/* STAGE 1: DATA & AUDIT */}
        {stage === 1 && (
          <motion.div
            key="stage-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
          >
            <section className="xl:col-span-5 card-3d rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">1. Ingest Dataset</h2>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>

              {/* Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-all ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/40'
                }`}
              >
                <Upload className="w-5 h-5 text-indigo-600 mx-auto" />
                <div className="text-xs font-semibold text-slate-800 mt-2">
                  {uploading ? 'Parsing & profiling dataset...' : 'Drop CSV, Excel, or JSON here'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                  or click to browse local files
                </div>
              </div>

              {uploadError && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                  {uploadError}
                </div>
              )}
              {cleanNotice && (
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800">
                  {cleanNotice}
                </div>
              )}

              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {datasets.length === 0 ? (
                  <div className="p-4 text-center rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    No datasets in workspace yet. Upload a file above to start.
                  </div>
                ) : (
                  datasets.map((ds) => {
                    const active = ds.id === selectedDatasetId;
                    return (
                      <button
                        key={ds.id}
                        type="button"
                        onClick={() => {
                          setSelectedDatasetId(ds.id);
                          setTitle('');
                          setPrompt('');
                        }}
                        className={`w-full text-left p-3.5 rounded-lg border transition-all ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            {ds.displayName}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 shrink-0">
                            {ds.rowCount}r × {ds.columnCount}c
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 truncate font-mono">
                          {ds.filename} · {ds.format.toUpperCase()}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            <section className="xl:col-span-7 card-3d rounded-2xl p-5 space-y-5">
              {loadingDataset || !datasetDetail ? (
                <div className="py-16 text-center text-xs text-slate-500 font-mono">
                  {loadingDataset
                    ? 'PROFILING SCHEMA & DISTRIBUTIONS...'
                    : 'SELECT OR UPLOAD A DATASET TO INSPECT TELEMETRY'}
                </div>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Schema &amp; Health Audit — {datasetDetail.displayName}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Automated type inference, null detection, and deduplication preview.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStage(2)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white btn-3d-primary rounded-lg shrink-0"
                    >
                      Continue to Brief
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Telemetry Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Health Score</div>
                      <div className="text-lg font-semibold font-mono text-emerald-600 mt-1">
                        {datasetDetail.profile?.qualityScore ?? '—'}%
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Dimensions</div>
                      <div className="text-lg font-semibold font-mono text-slate-900 mt-1">
                        {datasetDetail.rowCount} × {datasetDetail.columnCount}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Missing Cells</div>
                      <div className="text-lg font-semibold font-mono text-amber-600 mt-1">
                        {datasetDetail.profile?.totalMissingCells ?? 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Duplicates</div>
                      <div className="text-lg font-semibold font-mono text-slate-900 mt-1">
                        {datasetDetail.profile?.duplicateRowCount ?? 0}
                      </div>
                    </div>
                  </div>

                  {/* Detected Column Pills */}
                  {datasetDetail.profile && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider">
                        Inferred Schema ({datasetDetail.profile.columns.length} columns)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {datasetDetail.profile.columns.map((col) => (
                          <span
                            key={col.name}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-mono"
                          >
                            <span className="text-slate-800">{col.name}</span>
                            <span className="text-indigo-600 text-[10px]">{col.inferredType}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inline Cleaning Pipeline */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Inline Cleaning Pipeline</div>
                        <div className="text-[11px] text-slate-500">
                          Simulate transformations or materialize a cleaned snapshot.
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCleanPreview}
                          disabled={cleaningBusy}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                        >
                          Preview Clean
                        </button>
                        <button
                          type="button"
                          onClick={handleCleanApply}
                          disabled={cleaningBusy}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Apply &amp; Use Cleaned
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-indigo-600"
                          checked={cleanOpts.dropDuplicates}
                          onChange={(e) =>
                            setCleanOpts((o) => ({ ...o, dropDuplicates: e.target.checked }))
                          }
                        />
                        Drop duplicates
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-indigo-600"
                          checked={cleanOpts.standardizeDates}
                          onChange={(e) =>
                            setCleanOpts((o) => ({ ...o, standardizeDates: e.target.checked }))
                          }
                        />
                        Standardize dates
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-indigo-600"
                          checked={cleanOpts.trimWhitespace}
                          onChange={(e) =>
                            setCleanOpts((o) => ({ ...o, trimWhitespace: e.target.checked }))
                          }
                        />
                        Trim whitespace
                      </label>
                    </div>

                    {cleanPreview && (
                      <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-2">
                        <div className="font-mono text-emerald-700 font-semibold">
                          DIFF: {cleanPreview.originalRowCount} → {cleanPreview.cleanedRowCount} rows (
                          {cleanPreview.duplicatesRemoved} dupes, {cleanPreview.nullsImputed} nulls,{' '}
                          {cleanPreview.datesStandardized} dates)
                        </div>
                        {cleanPreview.sampleChanges.slice(0, 3).map((ch, idx) => (
                          <div key={idx} className="text-[11px] font-mono text-slate-600">
                            row[{ch.rowIndex}].{ch.column}: &quot;{ch.before}&quot; → &quot;{ch.after}&quot; ({ch.reason})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </motion.div>
        )}

        {/* STAGE 2: BRIEF & MODE */}
        {stage === 2 && (
          <motion.section
            key="stage-2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="bg-white/95 border border-slate-200/90 rounded-xl p-6 max-w-5xl mx-auto shadow-2xs space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">2. Brief Your Data Analyst</h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  TARGET: <span className="text-indigo-700 font-semibold">{datasetDetail?.displayName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStage(1)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                ← Change Dataset
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                Schema-Aware Prompts
              </div>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setTitle(sug.title);
                      setPrompt(sug.prompt);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg hover:border-indigo-400 hover:bg-indigo-50 text-slate-700 transition-colors"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    {sug.title}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleRunAnalysis} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Assignment Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Q3 Revenue & Margin Investigation"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">Analytical Objective</label>
                  <span className="text-[10px] font-mono text-slate-400">Ctrl / ⌘ + Enter to run</span>
                </div>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      executeAnalysis();
                    }
                  }}
                  placeholder="What should NEXUS investigate in this dataset?"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Execution Mode</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['autonomous', 'collaborative'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={`p-3 text-left rounded-lg border text-xs transition-all ${
                          mode === m
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="capitalize">{m}</div>
                        <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                          {m === 'autonomous' ? 'Runs end-to-end' : 'Human checkpoint'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Reasoning Engine</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!geminiConfigured}
                      onClick={() => setReasoningMode('gemini')}
                      className={`p-3 text-left rounded-lg border text-xs disabled:opacity-45 transition-all ${
                        reasoningMode === 'gemini'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div>Gemini AI</div>
                      <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                        {geminiConfigured ? 'LLM synthesis' : 'Key not set'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReasoningMode('deterministic')}
                      className={`p-3 text-left rounded-lg border text-xs transition-all ${
                        reasoningMode === 'deterministic'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div>Deterministic</div>
                      <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                        Offline stats engine
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 shadow-xs"
                >
                  <Play className="w-3.5 h-3.5" />
                  {submitting ? 'Executing Pipeline...' : 'Run Investigation'}
                </button>
              </div>
            </form>
          </motion.section>
        )}

        {/* STAGE 3: AGENT TRACE */}
        {stage === 3 && (
          <motion.div
            key="stage-3"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="space-y-6"
          >
            {loadingBundle || !bundle ? (
              <div className="bg-white/95 border border-slate-200 rounded-xl p-12 text-center text-xs font-mono text-slate-500">
                LOADING AGENT EXECUTION TRACE...
              </div>
            ) : (
              <>
                {pendingApproval && (
                  <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-amber-800 font-semibold">
                          Human Checkpoint — Approval Required
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 mt-1">{pendingApproval.title}</h3>
                        <p className="text-xs text-slate-700 mt-1">{pendingApproval.summary}</p>
                      </div>
                      <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
                    </div>
                    <ul className="text-xs text-slate-700 list-disc pl-5 space-y-1">
                      {pendingApproval.proposedDetails.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                    <div className="flex flex-col sm:flex-row gap-2 pt-2">
                      <input
                        type="text"
                        value={approvalNote}
                        onChange={(e) => setApprovalNote(e.target.value)}
                        placeholder="Optional manager note..."
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={decidingApproval}
                        onClick={() => handleApprovalDecision(pendingApproval.id, 'approved')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Continue
                      </button>
                      <button
                        type="button"
                        disabled={decidingApproval}
                        onClick={() => handleApprovalDecision(pendingApproval.id, 'rejected')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </section>
                )}

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  {/* Left: Agent Execution Trace */}
                  <section className="xl:col-span-5 bg-white/95 border border-slate-200/90 rounded-xl overflow-hidden shadow-2xs">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-xs font-semibold font-mono uppercase tracking-wider text-slate-800">
                        Execution Trace
                      </h2>
                      <span className="text-[11px] font-mono text-indigo-700 font-semibold uppercase">{bundle.task.status}</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(bundle.task.steps ?? []).map((step) => {
                        const isSel = activeStep?.sequence === step.sequence;
                        return (
                          <button
                            key={step.id}
                            type="button"
                            onClick={() => setSelectedStepSeq(step.sequence)}
                            className={`w-full text-left p-4 flex items-start justify-between gap-3 transition-colors ${
                              isSel ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono text-slate-400">0{step.sequence}</span>
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {step.stepName}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-indigo-600 mt-0.5">
                                {step.agentName}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {step.status === 'completed' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              ) : step.status === 'awaiting_approval' ? (
                                <AlertTriangle className="w-4 h-4 text-amber-500" />
                              ) : (
                                <Clock className="w-4 h-4 text-slate-400" />
                              )}
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Right: Evidence Inspector */}
                  <section className="xl:col-span-7 card-3d rounded-2xl p-5 space-y-5">
                    {activeStep && (
                      <>
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                          <div>
                            <div className="text-[11px] font-mono text-indigo-600 font-semibold">{activeStep.agentName}</div>
                            <h3 className="text-base font-semibold text-slate-900">{activeStep.stepName}</h3>
                          </div>
                          {bundle.task.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => setStage(4)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
                            >
                              View Intelligence
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">{activeStep.description}</p>
                        {activeStep.outputSummary && (
                          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                            <span className="font-mono text-emerald-700 font-semibold mr-1.5">OUTPUT &gt;</span>
                            {activeStep.outputSummary}
                          </div>
                        )}

                        {bundle.toolExecutions.filter((t) => t.agentName === activeStep.agentName).length > 0 && (
                          <div className="space-y-2">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Terminal className="w-3.5 h-3.5 text-indigo-600" />
                              Tool Telemetry
                            </div>
                            {bundle.toolExecutions
                              .filter((t) => t.agentName === activeStep.agentName)
                              .map((t) => (
                                <div
                                  key={t.id}
                                  className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between font-mono">
                                    <span className="font-semibold text-indigo-700">{t.toolName}</span>
                                    <span className="text-slate-500">{t.durationMs}ms</span>
                                  </div>
                                  <div className="text-slate-600 font-mono text-[11px] break-all">
                                    {t.inputSummary}
                                  </div>
                                  <div className="text-slate-800">{t.outputSummary}</div>
                                </div>
                              ))}
                          </div>
                        )}

                        {activeStep.agentName === 'SQL Analyst' && (
                          <div className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                              <Database className="w-3.5 h-3.5 text-indigo-600" />
                              Read-Only SQL Verification Console
                            </div>
                            <form onSubmit={handleRunCustomSql} className="space-y-2">
                              <textarea
                                rows={3}
                                value={customSql}
                                onChange={(e) => setCustomSql(e.target.value)}
                                className="w-full p-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                              <button
                                type="submit"
                                disabled={runningSql}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
                              >
                                {runningSql ? 'Executing...' : 'Execute SQL'}
                              </button>
                            </form>
                            {sqlError && <div className="text-xs font-mono text-red-600">{sqlError}</div>}
                            {sqlResult && (
                              <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                                <table className="w-full text-xs text-left">
                                  <thead className="bg-slate-50 border-b border-slate-200">
                                    <tr>
                                      {sqlResult.columns.map((c) => (
                                        <th key={c} className="px-3 py-2 font-mono font-semibold text-slate-700">
                                          {c}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {sqlResult.rows.slice(0, 8).map((row, idx) => (
                                      <tr key={idx}>
                                        {sqlResult.columns.map((c) => (
                                          <td key={c} className="px-3 py-1.5 font-mono text-slate-700">
                                            {String(row[c] ?? '')}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}

                        {activeStep.agentName === 'ML Analyst' && bundle.mlModel && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <div className="text-[10px] font-mono text-slate-500">R² FIT</div>
                              <div className="text-sm font-semibold font-mono text-emerald-600 mt-0.5">
                                {bundle.mlModel.metrics.r2.toFixed(3)}
                              </div>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <div className="text-[10px] font-mono text-slate-500">MOM GROWTH</div>
                              <div className="text-sm font-semibold font-mono text-slate-900 mt-0.5">
                                {bundle.mlModel.metrics.monthlyGrowthRatePct.toFixed(1)}%
                              </div>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <div className="text-[10px] font-mono text-slate-500">RMSE</div>
                              <div className="text-sm font-semibold font-mono text-slate-900 mt-0.5">
                                {bundle.mlModel.metrics.rmse.toFixed(0)}
                              </div>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <div className="text-[10px] font-mono text-slate-500">MAE</div>
                              <div className="text-sm font-semibold font-mono text-slate-900 mt-0.5">
                                {bundle.mlModel.metrics.mae.toFixed(0)}
                              </div>
                            </div>
                          </div>
                        )}

                        {activeStep.agentName === 'Quality Control' && bundle.evaluations.length > 0 && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-slate-50 border-b border-slate-200">
                                <tr>
                                  <th className="px-3 py-2 font-semibold text-slate-700">Check</th>
                                  <th className="px-3 py-2 font-semibold text-slate-700">Status</th>
                                  <th className="px-3 py-2 font-semibold text-slate-700">Actual</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {bundle.evaluations.map((ev) => (
                                  <tr key={ev.id}>
                                    <td className="px-3 py-2 text-slate-800">{ev.metricName}</td>
                                    <td className="px-3 py-2 font-mono uppercase text-emerald-700 font-semibold">
                                      {ev.status}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-slate-600">{ev.actualValue}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                </div>
              </>
            )}
          </motion.div>
        )}

        {/* STAGE 4: INTELLIGENCE, POWER BI, COPILOT & EXPORT */}
        {stage === 4 && bundle && (
          <motion.div
            key="stage-4"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <section className="bg-white/95 border border-slate-200/90 rounded-xl p-3.5 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-mono text-emerald-700 font-semibold uppercase tracking-wider">
                  Verified Intelligence Deliverable
                </div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 mt-0.5 truncate">
                  {bundle.report?.title ?? bundle.task.title}
                </h2>
              </div>
              {bundle.report && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {bundle.analysisRun && (
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg mr-1">
                      <button
                        type="button"
                        onClick={() => setReportView('powerbi')}
                        className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                          reportView === 'powerbi'
                            ? 'bg-amber-500 text-white font-semibold shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Executive BI (16:9)
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportView('narrative')}
                        className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                          reportView === 'narrative'
                            ? 'bg-indigo-600 text-white font-semibold shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Brief &amp; Copilot
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload('md')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('html')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('json')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </button>
                </div>
              )}
            </section>

            {reportView === 'powerbi' && bundle.analysisRun ? (
              <PowerBIReportCanvas
                reportTitle={bundle.report?.title ?? bundle.task.title}
                analysisRun={bundle.analysisRun}
                mlModel={bundle.mlModel}
                profile={bundle.profile}
                evaluations={bundle.evaluations}
                report={bundle.report}
              />
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-8 space-y-6">
                  {bundle.findings.length > 0 && (
                    <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {bundle.findings.map((f) => (
                        <div
                          key={f.id}
                          className="bg-white/95 border border-slate-200/90 rounded-xl p-4 shadow-2xs space-y-1.5"
                        >
                          <div className="text-[10px] font-mono uppercase text-indigo-600 font-semibold">{f.category}</div>
                          <div className="text-sm font-semibold text-slate-900">{f.title}</div>
                          <p className="text-xs text-slate-600 leading-relaxed">{f.description}</p>
                        </div>
                      ))}
                    </section>
                  )}

                  {bundle.visualizations.length > 0 && (
                    <ChartsPanel
                      visualizations={bundle.visualizations}
                      currencySymbol={bundle.profile?.detectedSemanticColumns?.currencySymbol ?? '$'}
                    />
                  )}

                  {bundle.report && (
                    <section className="bg-white/95 border border-slate-200/90 rounded-xl p-5 shadow-2xs space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Executive Summary &amp; Recommendations
                        </h3>
                        <button
                          type="button"
                          onClick={() => setShowRawMarkdown((v) => !v)}
                          className="text-xs font-mono text-indigo-600 hover:text-indigo-700"
                        >
                          {showRawMarkdown ? 'Hide Markdown' : 'View Markdown'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{bundle.report.executiveSummary}</p>
                      <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                        {bundle.report.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                      {showRawMarkdown && (
                        <pre className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono whitespace-pre-wrap text-slate-800 max-h-[400px] overflow-y-auto">
                          {bundle.report.markdownContent}
                        </pre>
                      )}
                    </section>
                  )}
                </div>

                {/* Right: AI Copilot Q&A */}
                <aside className="xl:col-span-4 bg-white/95 border border-slate-200/90 rounded-xl p-5 shadow-2xs space-y-4 sticky top-20">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      <h3 className="text-sm font-semibold text-slate-900">Analyst Copilot</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ask follow-up questions grounded in this run&apos;s computed metrics.
                    </p>
                  </div>

                  <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                    {(bundle.task.messages ?? []).length === 0 ? (
                      <div className="space-y-2 py-2">
                        <div className="text-[11px] font-mono text-slate-400">QUICK QUERIES</div>
                        {[
                          'Which region has the highest profit margin?',
                          'What are the top 3 revenue drivers?',
                          'Summarize any data quality risks.',
                        ].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => submitFollowUp(q)}
                            className="w-full text-left px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-xs text-slate-700 transition-colors"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    ) : (
                      (bundle.task.messages ?? []).map((msg) => (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-lg text-xs leading-relaxed ${
                            msg.role === 'manager'
                              ? 'bg-indigo-50 border border-indigo-200 text-slate-900 ml-4'
                              : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
                          }`}
                        >
                          <div className="text-[10px] font-mono text-slate-500 mb-1">
                            {msg.role === 'manager' ? 'YOU' : 'NEXUS'}
                          </div>
                          {msg.content}
                        </div>
                      ))
                    )}
                  </div>

                  {followUpError && <div className="text-xs font-mono text-red-600">{followUpError}</div>}

                  <form onSubmit={handleFollowUpSubmit} className="flex gap-2">
                    <input
                      type="text"
                      value={followUpQuestion}
                      onChange={(e) => setFollowUpQuestion(e.target.value)}
                      placeholder="Ask a follow-up question..."
                      className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={askingFollowUp || !followUpQuestion.trim()}
                      className="px-3 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </aside>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
