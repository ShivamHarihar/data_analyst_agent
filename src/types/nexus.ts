export type WorkingMode = 'autonomous' | 'collaborative';

export type TaskStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'rejected';

export type StepStatus = 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'skipped';

export type AgentRole =
  | 'Orchestrator'
  | 'Data Engineer'
  | 'Data Analyst'
  | 'SQL Analyst'
  | 'ML Analyst'
  | 'BI Analyst'
  | 'Reporting Analyst'
  | 'Quality Control';

export interface Organization {
  id: string;
  name: string;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  roleTitle: string;
  isGuest?: boolean;
  createdAt: string;
}

export interface Membership {
  id: string;
  userId: string;
  organizationId: string;
  role: 'owner' | 'manager' | 'analyst' | 'viewer';
}

export interface Workspace {
  id: string;
  organizationId: string;
  name: string;
  industry: string;
  createdAt: string;
}

export interface AIEmployeeConfig {
  defaultMode: WorkingMode;
  requireCleaningApproval: boolean;
  requireModelApproval: boolean;
  requireExternalDeliveryApproval: boolean;
  maxRowsPerQuery: number;
  queryTimeoutSeconds: number;
  reasoningEngine: 'gemini' | 'deterministic';
  modelName: string;
}

export interface AIEmployee {
  id: string;
  workspaceId: string;
  name: string;
  title: string;
  configuration: AIEmployeeConfig;
  updatedAt: string;
}

export interface ColumnProfile {
  name: string;
  inferredType: 'number' | 'string' | 'date' | 'boolean';
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: string[];
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  std?: number;
  p25?: number;
  p75?: number;
  topValues?: Array<{ value: string; count: number }>;
}

export interface DataProfile {
  id: string;
  datasetId: string;
  rowCount: number;
  columnCount: number;
  totalMissingCells: number;
  missingCellPct: number;
  duplicateRowCount: number;
  qualityScore: number;
  columns: ColumnProfile[];
  detectedSemanticColumns: {
    dateColumn: string | null;
    productColumn: string | null;
    regionColumn: string | null;
    revenueColumn: string | null;
    profitColumn: string | null;
    costColumn: string | null;
    unitsColumn: string | null;
    priceColumn?: string | null;
    discountColumn?: string | null;
    currencySymbol?: string | null;
  };
  generatedAt: string;
}

export interface Dataset {
  id: string;
  workspaceId: string;
  organizationId: string;
  filename: string;
  displayName: string;
  format: 'csv' | 'xlsx' | 'xls' | 'json';
  sizeBytes: number;
  rowCount: number;
  columnCount: number;
  columns: string[];
  isSample?: boolean;
  parentDatasetId?: string | null;
  createdAt: string;
  deletedAt?: string | null;
  profile?: DataProfile;
  previewRows?: Record<string, unknown>[];
}

export interface DataSource {
  id: string;
  workspaceId: string;
  organizationId: string;
  name: string;
  sourceType: 'file_adapter' | 'postgresql_readonly' | 'mysql_readonly';
  hostDisplay: string;
  databaseName: string;
  readOnlyAccount: string;
  allowedTables: string[];
  queryTimeoutSeconds: number;
  rowLimit: number;
  status: 'connected' | 'unverified' | 'error';
  lastTestedAt: string | null;
  createdAt: string;
}

export interface TaskStep {
  id: string;
  taskId: string;
  sequence: number;
  stepName: string;
  agentName: AgentRole;
  description: string;
  status: StepStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  outputSummary?: string | null;
}

export interface Approval {
  id: string;
  taskId: string;
  stepId: string;
  workspaceId: string;
  checkpointType: 'plan_and_cleaning' | 'findings_and_report';
  title: string;
  summary: string;
  proposedDetails: string[];
  decision: 'pending' | 'approved' | 'rejected';
  decidedBy?: string | null;
  decisionNote?: string | null;
  createdAt: string;
  decidedAt?: string | null;
}

export interface Finding {
  id: string;
  analysisRunId: string;
  category: 'revenue' | 'products' | 'regional' | 'data_quality' | 'forecast' | 'anomalies';
  title: string;
  description: string;
  severity: 'positive' | 'neutral' | 'warning';
  evidence: Record<string, string | number>;
}

export interface Visualization {
  id: string;
  analysisRunId: string;
  title: string;
  subtitle: string;
  chartType: 'line' | 'bar' | 'horizontal_bar' | 'area' | 'composed';
  xKey: string;
  series: Array<{
    key: string;
    label: string;
    color: string;
    format?: 'currency' | 'number' | 'percent';
  }>;
  data: Array<Record<string, string | number>>;
}

export interface MLModelResult {
  id: string;
  analysisRunId: string;
  algorithm: string;
  targetMetric: string;
  metrics: {
    r2: number;
    rmse: number;
    mae: number;
    monthlyGrowthRatePct: number;
    slopePerPeriod: number;
  };
  forecast: Array<{
    period: string;
    predictedRevenue: number;
    lowerBound: number;
    upperBound: number;
  }>;
  featureCorrelations: Array<{
    featureA: string;
    featureB: string;
    pearsonR: number;
  }>;
}

export interface EvaluationCheck {
  id: string;
  analysisRunId: string;
  metricName: string;
  status: 'passed' | 'warning' | 'failed';
  expectedValue: string;
  actualValue: string;
  notes: string;
}

export interface Report {
  id: string;
  analysisRunId: string;
  taskId: string;
  workspaceId: string;
  title: string;
  reportType: 'executive_summary';
  reasoningProvider: 'gemini-4-hydrogen' | 'deterministic-engine';
  executiveSummary: string;
  recommendations: string[];
  markdownContent: string;
  createdAt: string;
}

export interface ComputedMetricsSummary {
  totalRevenue: number;
  totalProfit: number;
  totalCost: number;
  totalUnits: number;
  profitMarginPct: number;
  averageOrderValue: number;
  missingCellsCount: number;
  missingCellPct: number;
  duplicateRowsCount: number;
  outlierCount: number;
  topProducts: Array<{
    product: string;
    revenue: number;
    profit: number;
    units: number;
    marginPct: number;
    sharePct: number;
  }>;
  monthlyTrends: Array<{
    month: string;
    revenue: number;
    profit: number;
    orders: number;
    momChangePct: number | null;
  }>;
  regionalPerformance: Array<{
    region: string;
    revenue: number;
    profit: number;
    orders: number;
    marginPct: number;
    sharePct: number;
  }>;
  outliers: Array<{
    rowIndex: number;
    label: string;
    metric: string;
    value: number;
    thresholdHigh: number;
  }>;
}

export interface AnalysisRun {
  id: string;
  taskId: string;
  datasetId: string;
  datasetName: string;
  status: 'running' | 'awaiting_approval' | 'completed' | 'failed';
  reasoningProvider: 'gemini-4-hydrogen' | 'deterministic-engine';
  reasoningError?: string | null;
  metricsSummary: ComputedMetricsSummary;
  startedAt: string;
  completedAt?: string | null;
}

export interface AgentEvent {
  id: string;
  taskId: string;
  workspaceId: string;
  agentName: AgentRole;
  eventType: 'info' | 'plan' | 'tool' | 'checkpoint' | 'validation' | 'delivery' | 'error';
  message: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface ToolExecution {
  id: string;
  taskId: string;
  workspaceId: string;
  agentName: AgentRole;
  toolName: string;
  status: 'completed' | 'failed' | 'blocked';
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  createdAt: string;
}

export interface TaskChatMessage {
  id: string;
  role: 'manager' | 'employee';
  content: string;
  provider?: 'gemini-4-hydrogen' | 'deterministic-engine';
  createdAt: string;
}

export interface Task {
  id: string;
  workspaceId: string;
  organizationId: string;
  assignedBy: string;
  title: string;
  description: string;
  mode: WorkingMode;
  status: TaskStatus;
  datasetIds: string[];
  deliverables: string[];
  reasoningMode: 'gemini' | 'deterministic';
  reasoningError?: string | null;
  interpretedObjective?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  steps?: TaskStep[];
  approvals?: Approval[];
  messages?: TaskChatMessage[];
}

export interface TaskResultsBundle {
  task: Task;
  analysisRun: AnalysisRun | null;
  profile: DataProfile | null;
  findings: Finding[];
  visualizations: Visualization[];
  mlModel: MLModelResult | null;
  evaluations: EvaluationCheck[];
  report: Report | null;
  events: AgentEvent[];
  toolExecutions: ToolExecution[];
  approvals: Approval[];
}

export interface CleaningOptions {
  dropDuplicates: boolean;
  fillNumericNulls: 'none' | 'median' | 'mean' | 'zero';
  fillCategoricalNulls: 'none' | 'unknown';
  standardizeDates: boolean;
  trimWhitespace: boolean;
}

export interface CleaningPreview {
  datasetId: string;
  originalRowCount: number;
  cleanedRowCount: number;
  duplicatesRemoved: number;
  nullsImputed: number;
  datesStandardized: number;
  whitespaceTrimmed: number;
  sampleChanges: Array<{
    rowIndex: number;
    column: string;
    before: string;
    after: string;
    reason: string;
  }>;
}

export interface SQLQueryResult {
  sql: string;
  tableName: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  executionMs: number;
  truncated: boolean;
}

export interface OverviewPayload {
  workspace: Workspace;
  aiEmployee: AIEmployee;
  stats: {
    totalTasks: number;
    completedTasks: number;
    pendingApprovals: number;
    totalDatasets: number;
    totalDataSources: number;
    totalReports: number;
    totalToolExecutions: number;
  };
  milestoneChecklist: Array<{
    id: string;
    label: string;
    completed: boolean;
  }>;
  recentTasks: Task[];
  recentReports: Report[];
}
