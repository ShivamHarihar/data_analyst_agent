import { useState } from 'react';
import { Database, FileSpreadsheet } from 'lucide-react';
import { DatasetsPage } from './DatasetsPage';
import { DataSourcesPage } from './DataSourcesPage';
import type { Dataset } from '../types/nexus';

interface DataHubPageProps {
  datasets: Dataset[];
  onRefreshWorkspace: () => Promise<void>;
}

export function DataHubPage({ datasets, onRefreshWorkspace }: DataHubPageProps) {
  const [tab, setTab] = useState<'datasets' | 'sources'>('datasets');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Data Hub</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage uploaded files, cleaning versions, and read-only SQL data sources.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg self-start shadow-2xs">
          <button
            type="button"
            onClick={() => setTab('datasets')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'datasets'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Datasets ({datasets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sources')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'sources'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            SQL Sources &amp; Console
          </button>
        </div>
      </div>

      {tab === 'datasets' ? (
        <DatasetsPage datasets={datasets} onRefreshWorkspace={onRefreshWorkspace} />
      ) : (
        <DataSourcesPage onRefreshWorkspace={onRefreshWorkspace} />
      )}
    </div>
  );
}
