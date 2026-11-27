import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { Report } from '../types/nexus';

interface ReportsPageProps {
  reports: Report[];
  onNavigate: (page: string) => void;
}

export function ReportsPage({ reports, onNavigate }: ReportsPageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(reports[0]?.id ?? null);
  const selected = reports.find((r) => r.id === selectedId) ?? reports[0] ?? null;

  async function handleDownload(report: Report, format: 'md' | 'html' | 'json') {
    const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);
    await nexusApi.downloadReport(report.id, format, slug);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Executive Reports &amp; Deliverables</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Inspect completed analytical reports and export downloadable Markdown, HTML, or structured JSON artifacts.
        </p>
      </div>

      {reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 mt-3">No reports generated yet</h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Complete an assignment in the AI Employee workspace to compile your first evidence-backed executive report.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('employee')}
            className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            Assign Analytical Task
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900">Generated Reports</h2>
              <span className="text-xs text-slate-500 tabular-nums">{reports.length}</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {reports.map((rep) => {
                const active = rep.id === selected?.id;
                return (
                  <li key={rep.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(rep.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        active ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900">{rep.title}</div>
                      <div className="text-xs text-slate-500 mt-1 font-mono">
                        {rep.reasoningProvider} · {new Date(rep.createdAt).toLocaleDateString()}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {selected && (
            <section className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{selected.title}</h2>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    Synthesized by {selected.reasoningProvider} ·{' '}
                    {new Date(selected.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(selected, 'md')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(selected, 'html')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(selected, 'json')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    JSON
                  </button>
                </div>
              </div>
              <div className="p-6">
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-5 overflow-x-auto">
                  {selected.markdownContent}
                </pre>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
