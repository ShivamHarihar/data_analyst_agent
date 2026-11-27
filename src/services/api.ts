import type {
  AIEmployee,
  AgentEvent,
  Approval,
  CleaningOptions,
  CleaningPreview,
  DataSource,
  Dataset,
  Organization,
  OverviewPayload,
  Report,
  SQLQueryResult,
  Task,
  TaskChatMessage,
  TaskResultsBundle,
  ToolExecution,
  User,
  WorkingMode,
  Workspace,
} from '../types/nexus';

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected server response.' };
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (typeof data === 'object' && data !== null) {
      if ('detail' in data && (data as { detail: unknown }).detail) {
        msg = String((data as { detail: unknown }).detail);
      } else if ('error' in data && (data as { error: unknown }).error) {
        msg = String((data as { error: unknown }).error);
      }
    }
    throw new Error(msg);
  }
  return data as T;
}

export interface SessionResponse {
  token: string;
  user: User;
  organization: Organization;
  workspace: Workspace;
  workspaces: Workspace[];
  aiEmployee: AIEmployee;
}

export const nexusApi = {
  health: () =>
    apiFetch<{ application: string; status: string; geminiConfigured: boolean; geminiModel?: string; maxUploadMb: number }>(
      '/api/v1/health'
    ),

  demoSession: () =>
    apiFetch<SessionResponse>('/api/v1/auth/demo-session', { method: 'POST' }),

  register: (body: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    workspaceName: string;
    industry: string;
  }) =>
    apiFetch<SessionResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    apiFetch<SessionResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createWorkspace: (body: { name: string; industry: string }) =>
    apiFetch<{ token: string; workspace: Workspace; workspaces: Workspace[]; aiEmployee: AIEmployee }>(
      '/api/v1/workspaces',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  switchWorkspace: (workspaceId: string) =>
    apiFetch<{ token: string; workspace: Workspace; aiEmployee: AIEmployee }>(
      '/api/v1/workspaces/switch',
      { method: 'POST', body: JSON.stringify({ workspaceId }) }
    ),

  updateAIEmployee: (body: Partial<AIEmployee>) =>
    apiFetch<{ aiEmployee: AIEmployee }>('/api/v1/ai-employee', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  configureGemini: (body: { apiKey?: string; model?: string }) =>
    apiFetch<{ geminiConfigured: boolean; geminiModel: string }>('/api/v1/settings/gemini', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  testGemini: () =>
    apiFetch<{ ok: boolean; model: string; message: string }>('/api/v1/settings/gemini/test', {
      method: 'POST',
    }),

  getOverview: () => apiFetch<OverviewPayload>('/api/v1/overview'),

  listDatasets: () => apiFetch<{ datasets: Dataset[] }>('/api/v1/datasets'),

  getDataset: (id: string) => apiFetch<{ dataset: Dataset }>(`/api/v1/datasets/${id}`),

  uploadDataset: (file: File, displayName?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (displayName) fd.append('displayName', displayName);
    return apiFetch<{ dataset: Dataset }>('/api/v1/datasets/upload', {
      method: 'POST',
      body: fd,
    });
  },

  cleanPreview: (datasetId: string, options: CleaningOptions) =>
    apiFetch<{ preview: CleaningPreview }>(`/api/v1/datasets/${datasetId}/clean-preview`, {
      method: 'POST',
      body: JSON.stringify(options),
    }),

  cleanApply: (datasetId: string, options: CleaningOptions) =>
    apiFetch<{ dataset: Dataset; preview: CleaningPreview }>(
      `/api/v1/datasets/${datasetId}/clean-apply`,
      { method: 'POST', body: JSON.stringify(options) }
    ),

  deleteDataset: (datasetId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/v1/datasets/${datasetId}`, { method: 'DELETE' }),

  listDataSources: () =>
    apiFetch<{
      dataSources: DataSource[];
      availableTables: Array<{ tableName: string; rowCount: number; columns: string[] }>;
    }>('/api/v1/data-sources'),

  createDataSource: (body: {
    name: string;
    sourceType: 'postgresql_readonly' | 'mysql_readonly';
    host: string;
    port: number;
    databaseName: string;
    readOnlyAccount: string;
    password: string;
    allowedTables: string;
    queryTimeoutSeconds: number;
    rowLimit: number;
  }) =>
    apiFetch<{ dataSource: DataSource }>('/api/v1/data-sources', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  testDataSource: (id: string) =>
    apiFetch<{ ok: boolean; dataSource: DataSource }>(`/api/v1/data-sources/${id}/test`, {
      method: 'POST',
    }),

  runSQL: (sql: string) =>
    apiFetch<{ result: SQLQueryResult }>('/api/v1/sql/query', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    }),

  listTasks: () => apiFetch<{ tasks: Task[] }>('/api/v1/tasks'),

  createTask: (body: {
    title?: string;
    description: string;
    mode: WorkingMode;
    datasetIds: string[];
    deliverables?: string[];
    reasoningMode?: 'gemini' | 'deterministic';
    autoExecute?: boolean;
  }) =>
    apiFetch<{ task: Task; bundle?: TaskResultsBundle; reasoningError?: string | null }>(
      '/api/v1/tasks',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getTaskResults: (taskId: string) => apiFetch<TaskResultsBundle>(`/api/v1/tasks/${taskId}/results`),

  executeTask: (
    taskId: string,
    opts?: { reasoningMode?: 'gemini' | 'deterministic'; mode?: WorkingMode }
  ) =>
    apiFetch<{ task: Task; bundle: TaskResultsBundle; reasoningError?: string | null }>(
      `/api/v1/tasks/${taskId}/execute`,
      { method: 'POST', body: JSON.stringify(opts ?? {}) }
    ),

  askFollowUp: (taskId: string, question: string, reasoningMode?: 'gemini' | 'deterministic') =>
    apiFetch<{ message: TaskChatMessage; messages: TaskChatMessage[] }>(
      `/api/v1/tasks/${taskId}/chat`,
      { method: 'POST', body: JSON.stringify({ question, reasoningMode }) }
    ),

  listApprovals: () => apiFetch<{ approvals: Approval[] }>('/api/v1/approvals'),

  decideApproval: (approvalId: string, decision: 'approved' | 'rejected', note?: string) =>
    apiFetch<{
      approval: Approval;
      task: Task;
      bundle: TaskResultsBundle;
      reasoningError?: string | null;
    }>(`/api/v1/approvals/${approvalId}`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    }),

  listReports: () => apiFetch<{ reports: Report[] }>('/api/v1/reports'),

  downloadReport: async (reportId: string, format: 'md' | 'html' | 'json', filenameSlug: string) => {
    const headers = new Headers();
    if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
    const res = await fetch(`/api/v1/reports/${reportId}/download?format=${format}`, { headers });
    if (!res.ok) throw new Error('Report download failed.');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `${filenameSlug}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  },

  getActivity: () =>
    apiFetch<{ events: AgentEvent[]; toolExecutions: ToolExecution[] }>('/api/v1/activity'),
};
