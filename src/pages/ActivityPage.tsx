import { useEffect, useState } from 'react';
import { nexusApi } from '../services/api';
import type { AgentEvent, ToolExecution } from '../types/nexus';

export function ActivityPage() {
  const [tab, setTab] = useState<'events' | 'tools'>('events');
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [toolExecutions, setToolExecutions] = useState<ToolExecution[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    nexusApi
      .getActivity()
      .then((res) => {
        if (active) {
          setEvents(res.events);
          setToolExecutions(res.toolExecutions);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Agent Activity &amp; Audit Trail</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Immutable workspace log of multi-agent decisions, checkpoints, and bounded tool executions.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'events' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Agent Events ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('tools')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'tools' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Tool Executions ({toolExecutions.length})
          </button>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading audit history...</div>
        ) : tab === 'events' ? (
          events.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No agent events recorded yet. Run an assignment in the AI Employee workspace.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 font-medium">Timestamp</th>
                    <th className="py-2.5 px-4 font-medium">Agent Role</th>
                    <th className="py-2.5 px-4 font-medium">Event</th>
                    <th className="py-2.5 px-4 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((evt) => (
                    <tr key={evt.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(evt.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {evt.agentName}
                      </td>
                      <td
                        className={`py-3 px-4 font-medium capitalize whitespace-nowrap ${
                          evt.eventType === 'error'
                            ? 'text-red-700'
                            : evt.eventType === 'checkpoint'
                              ? 'text-amber-700'
                              : evt.eventType === 'delivery' || evt.eventType === 'validation'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                        }`}
                      >
                        {evt.eventType}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{evt.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : toolExecutions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No tool executions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Agent</th>
                  <th className="py-2.5 px-4 font-medium">Tool</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                  <th className="py-2.5 px-4 font-medium">Output Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {toolExecutions.map((tool) => (
                  <tr key={tool.id}>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(tool.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {tool.agentName}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-800 whitespace-nowrap">
                      {tool.toolName}
                    </td>
                    <td
                      className={`py-3 px-4 font-medium capitalize whitespace-nowrap ${
                        tool.status === 'completed' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tool.status}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                      {tool.durationMs} ms
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-md truncate">
                      {tool.outputSummary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
