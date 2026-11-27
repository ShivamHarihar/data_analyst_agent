import React, { useEffect, useState } from 'react';
import { CheckCircle2, Shield } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { AIEmployee, Organization, User, Workspace } from '../types/nexus';

interface SettingsPageProps {
  user: User | null;
  organization: Organization | null;
  workspace: Workspace | null;
  aiEmployee: AIEmployee | null;
  onEmployeeUpdated: (emp: AIEmployee) => void;
  onOpenAccountModal: (tab: 'register' | 'login' | 'workspace') => void;
}

export function SettingsPage({
  user,
  organization,
  workspace,
  aiEmployee,
  onEmployeeUpdated,
  onOpenAccountModal,
}: SettingsPageProps) {
  const [name, setName] = useState(aiEmployee?.name ?? 'NEXUS Analyst');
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

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Employee &amp; Workspace Settings</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure working mode policies, approval checkpoints, query execution limits, and workspace ownership.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      {/* Workspace & Manager Account Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Account &amp; Workspace Scope</h2>
          <p className="text-xs text-slate-600 mt-1">
            Manager: <strong className="text-slate-900">{user?.name}</strong> ({user?.email})
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Organization: {organization?.name} · Workspace: {workspace?.name}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenAccountModal('register')}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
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

      {/* AI Employee Policy Form */}
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="pb-3 border-b border-slate-200">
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
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Default Working Mode
            </label>
            <select
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as 'autonomous' | 'collaborative')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="autonomous">Autonomous (Independent analytical execution)</option>
              <option value="collaborative">Collaborative (Approval checkpoints enabled)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Reasoning Engine
            </label>
            <select
              value={reasoningEngine}
              onChange={(e) => setReasoningEngine(e.target.value as 'gemini' | 'deterministic')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="gemini">Gemini AI (gemini-4-hydrogen)</option>
              <option value="deterministic">Deterministic Statistical Engine (Offline Fallback)</option>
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
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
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
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>
        </div>

        <div className="pt-2 space-y-2.5 text-xs text-slate-700">
          <div className="font-semibold text-slate-900">Approval Safeguards</div>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={requireCleaningApproval}
              onChange={(e) => setRequireCleaningApproval(e.target.checked)}
              className="rounded border-slate-300"
            />
            Require manager preview &amp; approval before saving cleaned dataset transformations
          </label>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={requireModelApproval}
              onChange={(e) => setRequireModelApproval(e.target.checked)}
              className="rounded border-slate-300"
            />
            Require approval before executing predictive modeling in collaborative mode
          </label>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={requireExternalDeliveryApproval}
              onChange={(e) => setRequireExternalDeliveryApproval(e.target.checked)}
              className="rounded border-slate-300"
            />
            Always require human approval before external report publishing
          </label>
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* Enforced Security Guardrails Summary */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
          <Shield className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            Enforced Platform Security Controls
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 text-xs">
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
