import React, { useEffect, useState } from 'react';
import { Database, Lock, Play, Plus, RefreshCw } from 'lucide-react';
import { nexusApi } from '../services/api';
import type { DataSource, SQLQueryResult } from '../types/nexus';

interface DataSourcesPageProps {
  onRefreshWorkspace: () => Promise<void>;
}

const SAMPLE_QUERIES = [
  {
    label: 'Regional Revenue & Profit',
    sql: 'SELECT region, SUM(revenue) AS total_revenue, SUM(profit) AS total_profit, COUNT(*) AS orders FROM sales_orders GROUP BY region ORDER BY total_revenue DESC LIMIT 10',
  },
  {
    label: 'Top 5 Products',
    sql: 'SELECT product, SUM(revenue) AS total_revenue, SUM(units) AS total_units FROM sales_orders GROUP BY product ORDER BY total_revenue DESC LIMIT 5',
  },
  {
    label: 'High-Value Orders (> $50k)',
    sql: 'SELECT order_id, order_date, product, region, revenue, profit FROM sales_orders WHERE revenue > 50000 ORDER BY revenue DESC LIMIT 15',
  },
  {
    label: 'Test Write-Block Security (Blocked)',
    sql: 'DROP TABLE sales_orders',
  },
];

export function DataSourcesPage({ onRefreshWorkspace }: DataSourcesPageProps) {
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [availableTables, setAvailableTables] = useState<
    Array<{ tableName: string; rowCount: number; columns: string[] }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add data source form
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<'postgresql_readonly' | 'mysql_readonly'>('postgresql_readonly');
  const [host, setHost] = useState('analytics-ro.internal');
  const [port, setPort] = useState(5432);
  const [databaseName, setDatabaseName] = useState('company_warehouse');
  const [readOnlyAccount, setReadOnlyAccount] = useState('nexus_reader_ro');
  const [password, setPassword] = useState('');
  const [allowedTables, setAllowedTables] = useState('sales_orders, customers, products');
  const [savingSource, setSavingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);

  // SQL Runner
  const [sql, setSql] = useState(SAMPLE_QUERIES[0].sql);
  const [runningSql, setRunningSql] = useState(false);
  const [sqlResult, setSqlResult] = useState<SQLQueryResult | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);

  async function loadSources() {
    setLoading(true);
    try {
      const res = await nexusApi.listDataSources();
      setDataSources(res.dataSources);
      setAvailableTables(res.availableTables);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSources();
  }, []);

  async function handleCreateSource(e: React.FormEvent) {
    e.preventDefault();
    setSavingSource(true);
    setSourceError(null);
    try {
      await nexusApi.createDataSource({
        name,
        sourceType,
        host,
        port,
        databaseName,
        readOnlyAccount,
        password,
        allowedTables,
        queryTimeoutSeconds: 15,
        rowLimit: 500,
      });
      setName('');
      setPassword('');
      setShowAddForm(false);
      await loadSources();
      await onRefreshWorkspace();
    } catch (err: unknown) {
      setSourceError(err instanceof Error ? err.message : 'Failed to register data source.');
    } finally {
      setSavingSource(false);
    }
  }

  async function handleTestSource(id: string) {
    await nexusApi.testDataSource(id);
    await loadSources();
  }

  async function handleRunSql(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setRunningSql(true);
    setSqlError(null);
    try {
      const res = await nexusApi.runSQL(sql);
      setSqlResult(res.result);
    } catch (err: unknown) {
      setSqlResult(null);
      setSqlError(err instanceof Error ? err.message : 'SQL execution failed.');
    } finally {
      setRunningSql(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Data Sources &amp; Read-Only SQL Adapter
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Common data source contract enforcing encrypted credentials, read-only SQL accounts, table allowlists, and row limits.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap self-start"
        >
          <Plus className="w-4 h-4" />
          Register SQL Source
        </button>
      </div>

      {showAddForm && (
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Register Read-Only Database Connection
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              Credentials encrypted at rest (AES-256-GCM)
            </span>
          </div>
          {sourceError && (
            <div className="mt-4 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
              {sourceError}
            </div>
          )}
          <form onSubmit={handleCreateSource} className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Connection Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Production Replica (Read-Only)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Engine</label>
              <select
                value={sourceType}
                onChange={(e) =>
                  setSourceType(e.target.value as 'postgresql_readonly' | 'mysql_readonly')
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="postgresql_readonly">PostgreSQL (Read-Only)</option>
                <option value="mysql_readonly">MySQL (Read-Only)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Database Name</label>
              <input
                required
                value={databaseName}
                onChange={(e) => setDatabaseName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Host</label>
              <input
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Port</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Read-Only Username
              </label>
              <input
                required
                value={readOnlyAccount}
                onChange={(e) => setReadOnlyAccount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Encrypted before storage"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Table Allowlist (comma-separated)
              </label>
              <input
                value={allowedTables}
                onChange={(e) => setAllowedTables(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSource}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                {savingSource ? 'Saving...' : 'Save Encrypted Connection'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Registered Sources Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Connected Data Sources</h2>
          <span className="text-xs text-slate-500 tabular-nums">{dataSources.length} configured</span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading data sources...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Adapter</th>
                  <th className="py-2.5 px-4 font-medium">Host / Database</th>
                  <th className="py-2.5 px-4 font-medium">Allowlisted Tables</th>
                  <th className="py-2.5 px-4 font-medium">Limits</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {dataSources.map((src) => (
                  <tr key={src.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{src.name}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{src.sourceType}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {src.hostDisplay}/{src.databaseName}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {src.allowedTables.join(', ')}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {src.rowLimit} rows · {src.queryTimeoutSeconds}s
                    </td>
                    <td className="py-3 px-4 font-medium text-emerald-700 capitalize">
                      {src.status}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleTestSource(src.id)}
                        className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800 font-medium"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Test
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live Read-Only SQL Query Workbench */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Read-Only SQL Analyst Workbench
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All queries pass through strict read-only SQL validation (blocks DDL/DML/multi-statements) and workspace table allowlists.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 font-mono">
            <Database className="w-3.5 h-3.5 text-slate-400" />
            Tables: {availableTables.map((t) => `${t.tableName} (${t.rowCount})`).join(', ')}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SAMPLE_QUERIES.map((sq) => (
            <button
              key={sq.label}
              type="button"
              onClick={() => setSql(sq.sql)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors"
            >
              {sq.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleRunSql} className="space-y-3">
          <textarea
            rows={3}
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            className="w-full p-3.5 text-xs font-mono bg-slate-900 text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Supports SELECT, WHERE, GROUP BY, SUM/AVG/COUNT/MIN/MAX, ORDER BY, LIMIT
            </span>
            <button
              type="submit"
              disabled={runningSql}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {runningSql ? 'Executing...' : 'Run Read-Only Query'}
            </button>
          </div>
        </form>

        {sqlError && (
          <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-mono">
            {sqlError}
          </div>
        )}

        {sqlResult && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
              <span>
                Table: {sqlResult.tableName} · {sqlResult.rowCount} row(s)
                {sqlResult.truncated ? ' (capped by row limit)' : ''}
              </span>
              <span>{sqlResult.executionMs} ms</span>
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-white text-slate-500">
                    {sqlResult.columns.map((col) => (
                      <th key={col} className="py-2 px-3 font-medium font-mono">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {sqlResult.rows.map((row, idx) => (
                    <tr key={idx}>
                      {sqlResult.columns.map((col) => (
                        <td key={col} className="py-2 px-3 text-slate-800 whitespace-nowrap">
                          {row[col] === null || row[col] === undefined ? 'NULL' : String(row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
