import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';

interface LandingPageProps {
  onLaunchWorkspace: (initialPage?: 'workspace' | 'powerbi' | 'data-hub') => void;
  onOpenAuth: () => void;
  datasetCount: number;
  taskCount: number;
  geminiConfigured: boolean;
}

const PIPELINE_STEPS = [
  {
    num: '01',
    title: 'Data & Audit',
    desc: 'Drop CSV, Excel, or JSON. Instant schema inference, missing-cell detection, and 1-click cleaning diffs.',
    icon: FileSpreadsheet,
    accent: 'text-blue-600 bg-blue-50 border-blue-200',
  },
  {
    num: '02',
    title: 'Brief & Guardrails',
    desc: 'Schema-aware prompt suggestions with Autonomous execution or Collaborative human-approval checkpoints.',
    icon: Sparkles,
    accent: 'text-indigo-600 bg-indigo-50 border-indigo-200',
  },
  {
    num: '03',
    title: 'SQL, ML & QC Trace',
    desc: 'Inspect every agent step: read-only SQL verification, OLS 3-month forecast, and automated QC reconciliation.',
    icon: Terminal,
    accent: 'text-teal-600 bg-teal-50 border-teal-200',
  },
  {
    num: '04',
    title: 'Executive BI & Copilot',
    desc: 'Single-frame 16:9 interactive BI landscape dashboard with live slicers, follow-up Q&A, and Markdown/HTML/JSON export.',
    icon: BarChart3,
    accent: 'text-amber-600 bg-amber-50 border-amber-200',
  },
];

export function LandingPage({
  onLaunchWorkspace,
  onOpenAuth,
  datasetCount,
  taskCount,
  geminiConfigured,
}: LandingPageProps) {
  return (
    <div className="min-h-screen app-canvas-bg text-slate-900 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 h-16 bg-white/80 backdrop-blur-xl border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center shadow-sm shadow-indigo-500/25">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              Analytix<span className="text-indigo-600 font-mono text-xs">IQ</span>
            </span>
            <span className="hidden sm:inline-flex px-2 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              v2.0
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-600">
            <a href="#pipeline" className="hover:text-slate-900 transition-colors">
              4-Stage Pipeline
            </a>
            <a href="#powerbi-preview" className="hover:text-slate-900 transition-colors">
              Executive BI
            </a>
            <a href="#architecture" className="hover:text-slate-900 transition-colors">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onLaunchWorkspace('workspace')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 shadow-sm shadow-indigo-500/25 transition-all"
            >
              Launch Workspace
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200/80 text-indigo-700 text-[11px] font-mono font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                AUTONOMOUS DATA ANALYST · {geminiConfigured ? 'GEMINI + DETERMINISTIC' : 'DETERMINISTIC ENGINE'}
              </div>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1]">
                Turn raw spreadsheets into{' '}
                <span className="bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 bg-clip-text text-transparent">
                  verified executive intelligence.
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                AnalytixIQ acts as your dedicated data analyst employee. Upload any CSV, Excel, or JSON dataset—it profiles schema health, cleans anomalies, verifies metrics with read-only SQL &amp; OLS forecasting, and renders a 16:9 interactive BI dashboard.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onLaunchWorkspace('workspace')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white btn-3d-primary rounded-xl"
                >
                  <Play className="w-4 h-4" />
                  Start Analyzing
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchWorkspace('powerbi')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 card-3d card-3d-hover rounded-xl"
                >
                  <BarChart3 className="w-4 h-4 text-amber-500" />
                  Open Executive BI
                </button>
              </div>

              <div className="pt-3 flex flex-wrap items-center gap-5 text-xs text-slate-500 font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Zero-Hallucination Math
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  8-Role Agent Trace
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {datasetCount} Datasets · {taskCount} Runs
                </span>
              </div>
            </motion.div>

            {/* Right Interactive Product Preview Card */}
            <motion.div
              id="powerbi-preview"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-200/90 bg-white/95 shadow-xl shadow-slate-900/5 overflow-hidden">
                {/* Mock Window Chrome */}
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    nexus-ai · executive-bi-16x9
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                    QC 6/6 PASSED
                  </span>
                </div>

                {/* Mock Telemetry Preview */}
                <div className="p-5 space-y-4 bg-[#f4f6fb]">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl p-3 border-t-3 border-t-blue-600">
                      <div className="text-[10px] font-mono text-slate-500">REVENUE</div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">$2.48M</div>
                      <div className="text-[10px] font-mono text-blue-600 mt-0.5">+14.2% MoM</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3 border-t-3 border-t-emerald-600">
                      <div className="text-[10px] font-mono text-slate-500">NET MARGIN</div>
                      <div className="text-base font-bold font-mono text-emerald-600 mt-0.5">31.4%</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">Verified SQL</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3 border-t-3 border-t-violet-600">
                      <div className="text-[10px] font-mono text-slate-500">OLS FIT</div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">R² 0.94</div>
                      <div className="text-[10px] font-mono text-violet-600 mt-0.5">3M Forecast</div>
                    </div>
                  </div>

                  {/* Mini Visual Bars */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono font-semibold text-slate-700">
                      <span>AGENT EXECUTION PIPELINE</span>
                      <span className="text-indigo-600">142ms</span>
                    </div>
                    <div className="space-y-2">
                      {[
                        { role: 'Data Engineer', detail: 'Profiled schema & standardized dates', pct: '100%', color: 'bg-blue-600' },
                        { role: 'SQL Analyst', detail: 'Executed read-only regional aggregation', pct: '100%', color: 'bg-teal-600' },
                        { role: 'ML Analyst', detail: 'Fitted OLS trend + Pearson correlations', pct: '100%', color: 'bg-violet-600' },
                        { role: 'Quality Control', detail: 'Reconciled totals & outlier bounds', pct: '100%', color: 'bg-emerald-600' },
                      ].map((row) => (
                        <div key={row.role} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-800">{row.role}</span>
                            <span className="text-slate-500 font-mono">{row.detail}</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full ${row.color} rounded-full`} style={{ width: row.pct }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 4-Stage Story Section */}
        <section id="pipeline" className="max-w-7xl mx-auto px-5 sm:px-8 py-14 border-t border-slate-200/80">
          <div className="max-w-2xl mb-8">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-indigo-600">
              End-to-End Analyst Story
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mt-1">
              One connected pipeline from messy file to executive decision
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PIPELINE_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="card-3d card-3d-hover rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${step.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-400">STAGE {step.num}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{step.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Engineering Architecture Strip */}
        <section id="architecture" className="max-w-7xl mx-auto px-5 sm:px-8 py-14 border-t border-slate-200/80">
          <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-2xs grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-indigo-600">
                <Cpu className="w-4 h-4" />
                DUAL REASONING ENGINE
              </div>
              <h3 className="text-sm font-bold text-slate-900">Gemini AI + Deterministic Stats</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Runs full profiling, IQR outlier detection, and OLS forecasting deterministically—never trusting an LLM to do raw arithmetic.
              </p>
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-teal-600">
                <Database className="w-4 h-4" />
                FASTAPI + REACT 19
              </div>
              <h3 className="text-sm font-bold text-slate-900">Typed Full-Stack Architecture</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Python FastAPI + Pydantic v2 backend paired with a React 19, TypeScript, Tailwind v4, and Recharts landscape UI.
              </p>
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-600">
                <ShieldCheck className="w-4 h-4" />
                SECURITY &amp; GOVERNANCE
              </div>
              <h3 className="text-sm font-bold text-slate-900">Read-Only SQL &amp; Human Checkpoints</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                PBKDF2-SHA256 auth, AES-GCM encrypted configs, write-blocked SQL validation, and collaborative approval gates.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white/70 py-6">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-mono">
            <Lock className="w-3.5 h-3.5 text-emerald-600" />
            AnalytixIQ — Autonomous Data Analyst Platform
          </div>
          <button
            type="button"
            onClick={() => onLaunchWorkspace('workspace')}
            className="font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Enter Workspace →
          </button>
        </div>
      </footer>
    </div>
  );
}
