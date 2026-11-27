import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Sparkles, Trash2, Upload } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { CleaningOptions, CleaningPreview, Dataset } from '../types/nexus';

interface DatasetsPageProps {
  datasets: Dataset[];
  onRefreshWorkspace: () => Promise<void>;
}

export function DatasetsPage({ datasets, onRefreshWorkspace }: DatasetsPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(datasets[0]?.id ?? null);
  const [detail, setDetail] = useState<Dataset | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [cleanOpts, setCleanOpts] = useState<CleaningOptions>({
    dropDuplicates: true,
    fillNumericNulls: 'median',
    fillCategoricalNulls: 'unknown',
    standardizeDates: true,
    trimWhitespace: true,
  });
  const [preview, setPreview] = useState<CleaningPreview | null>(null);
  const [cleaningBusy, setCleaningBusy] = useState(false);
  const [cleanNotice, setCleanNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && datasets.length > 0) {
      const sorted = [...datasets].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSelectedId(sorted[0].id);
    }
  }, [datasets, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    setPreview(null);
    setCleanNotice(null);
    nexusApi
      .getDataset(selectedId)
      .then((res) => {
        if (active) setDetail(res.dataset);
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const res = await nexusApi.uploadDataset(file);
      await onRefreshWorkspace();
      setSelectedId(res.dataset.id);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handlePreviewClean() {
    if (!selectedId) return;
    setCleaningBusy(true);
    setCleanNotice(null);
    try {
      const res = await nexusApi.cleanPreview(selectedId, cleanOpts);
      setPreview(res.preview);
    } finally {
      setCleaningBusy(false);
    }
  }

  async function handleApplyClean() {
    if (!selectedId) return;
    setCleaningBusy(true);
    try {
      const res = await nexusApi.cleanApply(selectedId, cleanOpts);
      await onRefreshWorkspace();
      setSelectedId(res.dataset.id);
      setPreview(null);
      setCleanNotice(
        `Saved non-destructive cleaned dataset "${res.dataset.displayName}" (${res.preview.duplicatesRemoved} duplicates removed, ${res.preview.nullsImputed} nulls imputed, ${res.preview.datesStandardized} dates standardized).`
      );
    } finally {
      setCleaningBusy(false);
    }
  }

  async function handleDelete(id: string) {
    await nexusApi.deleteDataset(id);
    await onRefreshWorkspace();
    const remaining = datasets.filter((d) => d.id !== id);
    setSelectedId(remaining[0]?.id ?? null);
  }

  const profile = detail?.profile ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Datasets, Profiling &amp; Data Cleaning
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Upload CSV, Excel (.xlsx/.xls), or JSON files to inspect column profiles and apply non-destructive cleaning pipelines.
          </p>
        </div>
        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.json"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading & Profiling...' : 'Upload CSV / Excel'}
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
          {uploadError}
        </div>
      )}

      {cleanNotice && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {cleanNotice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Dataset List */}
        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900">Workspace Datasets</h2>
            <span className="text-xs text-slate-500 tabular-nums">{datasets.length}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {datasets.map((ds) => {
              const active = ds.id === selectedId;
              return (
                <li
                  key={ds.id}
                  className={`p-4 flex items-start justify-between gap-2 transition-colors ${
                    active ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(ds.id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {ds.displayName}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      {ds.rowCount.toLocaleString()} rows · {ds.columnCount} cols ·{' '}
                      {ds.format.toUpperCase()}
                    </div>
                    {ds.profile && (
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        Quality {ds.profile.qualityScore}/100 · {ds.profile.totalMissingCells} nulls ·{' '}
                        {ds.profile.duplicateRowCount} dupes
                      </div>
                    )}
                  </button>
                  {!ds.isSample && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ds.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                      aria-label={`Delete ${ds.displayName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Dataset Profiler + Cleaner + Sample Preview */}
        <div className="xl:col-span-8 space-y-6">
          {loadingDetail || !detail || !profile ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
              Select a dataset to view its automated data profile.
            </div>
          ) : (
            <>
              {/* Profile Summary Strip */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{detail.displayName}</h2>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {detail.filename} · {(detail.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    Quality Score:{' '}
                    <strong className="text-slate-900">{profile.qualityScore}/100</strong>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Rows</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {profile.rowCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Columns</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {profile.columnCount}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Missing Cells</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
                      {profile.totalMissingCells} ({profile.missingCellPct}%)
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Duplicate Rows</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
                      {profile.duplicateRowCount}
                    </div>
                  </div>
                </div>
              </section>

              {/* Column Schema & Statistical Profile */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Column Schema &amp; Distribution Profile
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4 font-medium">Column</th>
                        <th className="py-2.5 px-4 font-medium">Type</th>
                        <th className="py-2.5 px-4 font-medium text-right">Missing</th>
                        <th className="py-2.5 px-4 font-medium text-right">Unique</th>
                        <th className="py-2.5 px-4 font-medium">Distribution / Samples</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profile.columns.map((col) => (
                        <tr key={col.name}>
                          <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                            {col.name}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600">{col.inferredType}</td>
                          <td
                            className={`py-2.5 px-4 font-mono tabular-nums text-right ${
                              col.missingCount > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {col.missingCount} ({col.missingPct}%)
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-700">
                            {col.uniqueCount}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600">
                            {col.inferredType === 'number'
                              ? `min ${col.min} · med ${col.median} · mean ${col.mean} · max ${col.max}`
                              : col.sampleValues.join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Non-Destructive Data Cleaner */}
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Data Engineer — Cleaning Pipeline
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Preview transformations first. Applying saves a new cleaned dataset and never overwrites raw source data.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={cleanOpts.dropDuplicates}
                      onChange={(e) =>
                        setCleanOpts((o) => ({ ...o, dropDuplicates: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    Remove exact duplicate rows
                  </label>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={cleanOpts.standardizeDates}
                      onChange={(e) =>
                        setCleanOpts((o) => ({ ...o, standardizeDates: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    Standardize dates to ISO YYYY-MM-DD
                  </label>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={cleanOpts.trimWhitespace}
                      onChange={(e) =>
                        setCleanOpts((o) => ({ ...o, trimWhitespace: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    Trim leading/trailing whitespace
                  </label>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Numeric Missing Values
                    </label>
                    <select
                      value={cleanOpts.fillNumericNulls}
                      onChange={(e) =>
                        setCleanOpts((o) => ({
                          ...o,
                          fillNumericNulls: e.target.value as CleaningOptions['fillNumericNulls'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                    >
                      <option value="median">Impute with Median</option>
                      <option value="mean">Impute with Mean</option>
                      <option value="zero">Fill with 0</option>
                      <option value="none">Leave as NULL</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Categorical Missing Values
                    </label>
                    <select
                      value={cleanOpts.fillCategoricalNulls}
                      onChange={(e) =>
                        setCleanOpts((o) => ({
                          ...o,
                          fillCategoricalNulls: e.target.value as CleaningOptions['fillCategoricalNulls'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                    >
                      <option value="unknown">Fill with &quot;Unknown&quot;</option>
                      <option value="none">Leave as NULL</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={cleaningBusy}
                    onClick={handlePreviewClean}
                    className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Preview Cleaning Diff
                  </button>
                  <button
                    type="button"
                    disabled={cleaningBusy}
                    onClick={handleApplyClean}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Apply &amp; Save Cleaned Copy
                  </button>
                </div>

                {preview && (
                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <div className="text-xs text-slate-700 font-mono tabular-nums">
                      Rows: {preview.originalRowCount} → {preview.cleanedRowCount} · Duplicates removed:{' '}
                      {preview.duplicatesRemoved} · Nulls imputed: {preview.nullsImputed} · Dates standardized:{' '}
                      {preview.datesStandardized}
                    </div>
                    {preview.sampleChanges.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs font-mono">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <th className="py-2 px-3">Row</th>
                              <th className="py-2 px-3">Column</th>
                              <th className="py-2 px-3">Before</th>
                              <th className="py-2 px-3">After</th>
                              <th className="py-2 px-3">Rule</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {preview.sampleChanges.map((ch, idx) => (
                              <tr key={idx}>
                                <td className="py-1.5 px-3 tabular-nums">{ch.rowIndex}</td>
                                <td className="py-1.5 px-3">{ch.column}</td>
                                <td className="py-1.5 px-3 text-red-700">{ch.before}</td>
                                <td className="py-1.5 px-3 text-emerald-700">{ch.after}</td>
                                <td className="py-1.5 px-3 text-slate-500 font-sans">{ch.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Sample Rows Preview */}
              {detail.previewRows && detail.previewRows.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Sample Records (First 25 Rows)
                    </h3>
                  </div>
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          {detail.columns.map((c) => (
                            <th key={c} className="py-2 px-3 font-medium whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.previewRows.map((row, idx) => (
                          <tr key={idx}>
                            {detail.columns.map((c) => (
                              <td
                                key={c}
                                className={`py-2 px-3 whitespace-nowrap ${
                                  row[c] === null || row[c] === undefined
                                    ? 'text-amber-700 italic'
                                    : 'text-slate-800'
                                }`}
                              >
                                {row[c] === null || row[c] === undefined ? 'NULL' : String(row[c])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
