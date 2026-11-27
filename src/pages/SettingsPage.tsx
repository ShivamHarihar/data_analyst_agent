import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Shield, Sparkles } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { AIEmployee, Organization, User, Workspace } from '../types/nexus';

interface SettingsPageProps {
  user: User | null;
  organization: Organization | null;
  workspace: Workspace | null;
  aiEmployee: AIEmployee | null;
  geminiConfigured: boolean;
  onGeminiConfiguredChange: (configured: boolean) => void;
  onEmployeeUpdated: (emp: AIEmployee) => void;
  onOpenAccountModal: (tab: 'register' | 'login' | 'workspace') => void;
}

export function SettingsPage({
  user,
  organization,
  workspace,
  aiEmployee,
  geminiConfigured,
  onGeminiConfiguredChange,
  onEmployeeUpdated,
  onOpenAccountModal,
}: SettingsPageProps) {
  const [name, setName] = useState(aiEmployee?.name ?? 'AnalytixIQ Analyst');
  const [defaultMode, setDefaultMode] = useState<'autonomous' | 'collaborative'>(
    aiEmployee?.configuration.defaultMode ?? 'autonomous'
  );
  const [reasoningEngine, setReasoningEngine] = useState<'gemini' | 'deterministic'>(
    aiEmployee?.configuration.reasoningEngine ?? 'gemini'
  );
  const [requireCleaningApproval, setRequireCleaningApproval] = useState(
    aiEmployee?.configuration.requireCleaningApproval ?? true
  );
  const [requireModelApproval, setRequireModelApproval] = useState(
    aiEmployee?.configuration.requireModelApproval ?? false
  );
  const [requireExternalDeliveryApproval, setRequireExternalDeliveryApproval] = useState(
    aiEmployee?.configuration.requireExternalDeliveryApproval ?? true
  );
  const [maxRowsPerQuery, setMaxRowsPerQuery] = useState(
    aiEmployee?.configuration.maxRowsPerQuery ?? 500
  );
  const [queryTimeoutSeconds, setQueryTimeoutSeconds] = useState(
    aiEmployee?.configuration.queryTimeoutSeconds ?? 15
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-flash-latest');
  const [geminiSaving, setGeminiSaving] = useState(false);
  const [geminiTesting, setGeminiTesting] = useState(false);
  const [geminiStatusMsg, setGeminiStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    nexusApi.health().then((h) => {
      if (h.geminiModel) setGeminiModel(h.geminiModel);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!aiEmployee) return;
    setName(aiEmployee.name);
    setDefaultMode(aiEmployee.configuration.defaultMode);
    setReasoningEngine(aiEmployee.configuration.reasoningEngine);
    setRequireCleaningApproval(aiEmployee.configuration.requireCleaningApproval);
    setRequireModelApproval(aiEmployee.configuration.requireModelApproval);
    setRequireExternalDeliveryApproval(aiEmployee.configuration.requireExternalDeliveryApproval);
    setMaxRowsPerQuery(aiEmployee.configuration.maxRowsPerQuery);
    setQueryTimeoutSeconds(aiEmployee.configuration.queryTimeoutSeconds);
  }, [aiEmployee]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await nexusApi.updateAIEmployee({
        name,
        configuration: {
          defaultMode,
          reasoningEngine,
          requireCleaningApproval,
          requireModelApproval,
          requireExternalDeliveryApproval,
          maxRowsPerQuery,
          queryTimeoutSeconds,
          modelName: 'gemini-4-hydrogen',
        },
      });
      onEmployeeUpdated(res.aiEmployee);
      setSavedMsg('AI Employee configuration updated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveGemini(e: React.FormEvent) {
    e.preventDefault();
    setGeminiSaving(true);
    setGeminiStatusMsg(null);
    try {
      const res = await nexusApi.configureGemini({
        apiKey: geminiApiKey.trim() || undefined,
        model: geminiModel,
      });
      onGeminiConfiguredChange(res.geminiConfigured);
      setGeminiApiKey('');
      setGeminiStatusMsg({
        type: 'success',
        text: res.geminiConfigured
          ? `Gemini connected (${res.geminiModel}).`
          : `Model updated to ${res.geminiModel}. Add a valid API key to enable Gemini.`,
      });
    } catch (err: unknown) {
      setGeminiStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Gemini configuration.',
      });
    } finally {
      setGeminiSaving(false);
    }
  }

  async function handleTestGemini() {
    setGeminiTesting(true);
    setGeminiStatusMsg(null);
    try {
      const res = await nexusApi.testGemini();
      setGeminiStatusMsg({ type: 'success', text: res.message });
    } catch (err: unknown) {
      setGeminiStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gemini connection test failed.',
      });
    } finally {
      setGeminiTesting(false);
    }
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Employee &amp; Workspace Settings</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure working mode policies, Gemini AI connectivity, approval checkpoints, and workspace ownership.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Account Scope + Gemini AI Connection */}
        <div className="lg:col-span-5 space-y-5">
          {/* Workspace & Manager Account Card */}
          <section className="card-3d rounded-2xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200/80">
              <h2 className="text-sm font-semibold text-slate-900">Account &amp; Workspace Scope</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Active manager session and workspace ownership.
              </p>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/50">
                <span className="text-slate-500">Manager</span>
                <span className="font-semibold text-slate-900 text-right">{user?.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/50">
                <span className="text-slate-500">Email</span>
                <span className="font-mono text-slate-700 text-right truncate">{user?.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/50">
                <span className="text-slate-500">Organization</span>
                <span className="text-slate-800 text-right truncate">{organization?.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-slate-500">Workspace</span>
                <span className="font-medium text-indigo-700 text-right truncate">{workspace?.name}</span>
              </div>
            </div>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAccountModal('register')}
                className="flex-1 px-3.5 py-2 text-xs font-medium text-white btn-3d-primary rounded-lg whitespace-nowrap text-center"
              >
                Create Manager Account
              </button>
              <button
                type="button"
                onClick={() => onOpenAccountModal('workspace')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                New Workspace
              </button>
            </div>
          </section>

          {/* Gemini AI Connection Card */}
          <form onSubmit={handleSaveGemini} className="card-3d rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/80">
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Gemini AI Connection</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Persisted to <code className="font-mono bg-white/80 px-1 rounded">.env</code> for planning, synthesis &amp; Q&amp;A.
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                  geminiConfigured
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {geminiConfigured ? 'Connected' : 'Not Configured'}
              </span>
            </div>

            {geminiStatusMsg && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  geminiStatusMsg.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {geminiStatusMsg.text}
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Gemini API Key
                </label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder={geminiConfigured ? '•••••••••••••••• (configured)' : 'AIza...'}
                    className="w-full pl-8 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Gemini Model
                </label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                >
                  <option value="gemini-3.1-flash-lite-preview">gemini-3.1-flash-lite-preview (Fast &amp; Recommended)</option>
                  <option value="gemini-flash-latest">gemini-flash-latest</option>
                  <option value="gemini-pro-latest">gemini-pro-latest (Complex Reasoning)</option>
                  <option value="gemini-3-flash-preview">gemini-3-flash-preview</option>
                  <option value="gemini-3.1-pro-preview">gemini-3.1-pro-preview</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleTestGemini}
                disabled={geminiTesting || !geminiConfigured}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                {geminiTesting ? 'Testing...' : 'Test Connection'}
              </button>
              <button
                type="submit"
                disabled={geminiSaving}
                className="px-4 py-2 text-xs font-medium text-white btn-3d-primary rounded-lg disabled:opacity-50"
              >
                {geminiSaving ? 'Saving...' : 'Save Gemini Settings'}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: AI Employee Governance Policy */}
        <form onSubmit={handleSave} className="lg:col-span-7 card-3d rounded-2xl p-5 space-y-5">
          <div className="pb-3 border-b border-slate-200/80">
            <h2 className="text-sm font-semibold text-slate-900">AI Employee Governance Policy</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Autonomous mode executes safe analytical tools automatically while never modifying raw source data or sending external reports without approval.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                AI Employee Display Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Working Mode
              </label>
              <select
                value={defaultMode}
                onChange={(e) => setDefaultMode(e.target.value as 'autonomous' | 'collaborative')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              >
                <option value="autonomous">Autonomous (Independent execution)</option>
                <option value="collaborative">Collaborative (Approval checkpoints)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Reasoning Engine
              </label>
              <select
                value={reasoningEngine}
                onChange={(e) => setReasoningEngine(e.target.value as 'gemini' | 'deterministic')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              >
                <option value="gemini">Gemini AI ({geminiModel})</option>
                <option value="deterministic">Deterministic Statistical Engine (Offline)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  SQL Row Limit
                </label>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  value={maxRowsPerQuery}
                  onChange={(e) => setMaxRowsPerQuery(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Query Timeout (s)
                </label>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={queryTimeoutSeconds}
                  onChange={(e) => setQueryTimeoutSeconds(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          <div className="pt-1 space-y-2.5 text-xs text-slate-700">
            <div className="font-semibold text-slate-900">Approval Safeguards</div>
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white/75 border border-slate-200/80 cursor-pointer hover:bg-white">
              <input
                type="checkbox"
                checked={requireCleaningApproval}
                onChange={(e) => setRequireCleaningApproval(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>Require manager preview &amp; approval before saving cleaned dataset transformations</span>
            </label>
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white/75 border border-slate-200/80 cursor-pointer hover:bg-white">
              <input
                type="checkbox"
                checked={requireModelApproval}
                onChange={(e) => setRequireModelApproval(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>Require approval before executing predictive modeling in collaborative mode</span>
            </label>
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white/75 border border-slate-200/80 cursor-pointer hover:bg-white">
              <input
                type="checkbox"
                checked={requireExternalDeliveryApproval}
                onChange={(e) => setRequireExternalDeliveryApproval(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>Always require human approval before external report publishing</span>
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200/80 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white btn-3d-primary rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </div>

      {/* Enforced Security Guardrails Summary */}
      <section className="card-3d rounded-2xl p-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200/80">
          <Shield className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            Enforced Platform Security Controls
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 text-xs">
          <div>
            <div className="font-semibold text-slate-900">Workspace-Scoped Authorization</div>
            <div className="text-slate-600 mt-0.5">
              Every task, dataset, SQL table, report, and event is verified against the active organization and workspace session.
            </div>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Predefined Analytical Tools Only</div>
            <div className="text-slate-600 mt-0.5">
              No arbitrary code execution on the host. AI delegates strictly to validated analytical and read-only SQL tools.
            </div>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Encrypted Data Source Configs</div>
            <div className="text-slate-600 mt-0.5">
              Database credentials are encrypted with AES-256-GCM at rest and read-only SQL validation blocks DDL/DML statements.
            </div>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Untrusted Dataset Prompt Defense</div>
            <div className="text-slate-600 mt-0.5">
              Dataset cell text is treated strictly as untrusted data and separated from system orchestration instructions.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
