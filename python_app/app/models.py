from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional, Union
from uuid import uuid4

from pydantic import BaseModel, Field

DataRow = Dict[str, Any]


# --- Enums ---

class WorkingMode(str, Enum):
    AUTONOMOUS = "autonomous"
    COLLABORATIVE = "collaborative"


class TaskStatus(str, Enum):
    QUEUED = "queued"
    PLANNING = "planning"
    RUNNING = "running"
    AWAITING_APPROVAL = "awaiting_approval"
    COMPLETED = "completed"
    FAILED = "failed"
    REJECTED = "rejected"


class StepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    AWAITING_APPROVAL = "awaiting_approval"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


class AgentRole(str, Enum):
    ORCHESTRATOR = "Orchestrator"
    DATA_ENGINEER = "Data Engineer"
    DATA_ANALYST = "Data Analyst"
    SQL_ANALYST = "SQL Analyst"
    ML_ANALYST = "ML Analyst"
    BI_ANALYST = "BI Analyst"
    REPORTING_ANALYST = "Reporting Analyst"
    QUALITY_CONTROL = "Quality Control"


class EventType(str, Enum):
    INFO = "info"
    PLAN = "plan"
    TOOL = "tool"
    CHECKPOINT = "checkpoint"
    VALIDATION = "validation"
    DELIVERY = "delivery"
    ERROR = "error"


class ReasoningEngine(str, Enum):
    GEMINI = "gemini"
    DETERMINISTIC = "deterministic"


# --- Models ---

class Organization(BaseModel):
    id: str
    name: str
    createdAt: str


class User(BaseModel):
    id: str
    email: str
    name: str
    roleTitle: str
    isGuest: Optional[bool] = None
    createdAt: str


class StoredUser(User):
    passwordHash: str


class Membership(BaseModel):
    id: str
    userId: str
    organizationId: str
    role: str


class Workspace(BaseModel):
    id: str
    organizationId: str
    name: str
    industry: str
    createdAt: str


class ColumnProfile(BaseModel):
    name: str
    inferredType: str
    missingCount: int
    missingPct: float
    uniqueCount: int
    sampleValues: List[str]
    min: Optional[float] = None
    max: Optional[float] = None
    mean: Optional[float] = None
    median: Optional[float] = None
    std: Optional[float] = None
    p25: Optional[float] = None
    p75: Optional[float] = None
    topValues: Optional[List[dict]] = None


class DataProfile(BaseModel):
    id: str
    datasetId: str
    rowCount: int
    columnCount: int
    totalMissingCells: int
    missingCellPct: float
    duplicateRowCount: int
    qualityScore: float
    columns: List[ColumnProfile]
    detectedSemanticColumns: dict
    generatedAt: str


class AIEmployeeConfig(BaseModel):
    defaultMode: str
    requireCleaningApproval: bool
    requireModelApproval: bool
    requireExternalDeliveryApproval: bool
    maxRowsPerQuery: int
    queryTimeoutSeconds: int
    reasoningEngine: str
    modelName: str


class AIEmployee(BaseModel):
    id: str
    workspaceId: str
    name: str
    title: str
    configuration: AIEmployeeConfig
    updatedAt: str


class Dataset(BaseModel):
    id: str
    workspaceId: str
    organizationId: str
    filename: str
    displayName: str
    format: str
    sizeBytes: int
    rowCount: int
    columnCount: int
    columns: List[str]
    isSample: Optional[bool] = None
    parentDatasetId: Optional[str] = None
    createdAt: str
    deletedAt: Optional[str] = None
    profile: Optional[DataProfile] = None
    previewRows: Optional[List[dict]] = None


class StoredDataset(Dataset):
    filePath: str


class DataSource(BaseModel):
    id: str
    workspaceId: str
    organizationId: str
    name: str
    sourceType: str
    hostDisplay: str
    databaseName: str
    readOnlyAccount: str
    allowedTables: List[str]
    queryTimeoutSeconds: int
    rowLimit: int
    status: str
    lastTestedAt: Optional[str] = None
    createdAt: str


class StoredDataSource(DataSource):
    connectionConfigEncrypted: str


class TaskStep(BaseModel):
    id: str
    taskId: str
    sequence: int
    stepName: str
    agentName: str
    description: str
    status: str
    startedAt: Optional[str] = None
    completedAt: Optional[str] = None
    outputSummary: Optional[str] = None


class Approval(BaseModel):
    id: str
    taskId: str
    stepId: str
    workspaceId: str
    checkpointType: str
    title: str
    summary: str
    proposedDetails: List[str]
    decision: str
    decidedBy: Optional[str] = None
    decisionNote: Optional[str] = None
    createdAt: str
    decidedAt: Optional[str] = None


class Finding(BaseModel):
    id: str
    analysisRunId: str
    category: str
    title: str
    description: str
    severity: str
    evidence: dict


class Visualization(BaseModel):
    id: str
    analysisRunId: str
    title: str
    subtitle: str
    chartType: str
    xKey: str
    series: List[dict]
    data: List[dict]


class MLModelMetric(BaseModel):
    r2: float
    rmse: float
    mae: float
    monthlyGrowthRatePct: float
    slopePerPeriod: float


class MLModelResult(BaseModel):
    id: str
    analysisRunId: str
    algorithm: str
    targetMetric: str
    metrics: MLModelMetric
    forecast: List[dict]
    featureCorrelations: List[dict]


class EvaluationCheck(BaseModel):
    id: str
    analysisRunId: str
    metricName: str
    status: str
    expectedValue: str
    actualValue: str
    notes: str


class Report(BaseModel):
    id: str
    analysisRunId: str
    taskId: str
    workspaceId: str
    title: str
    reportType: str
    reasoningProvider: str
    executiveSummary: str
    recommendations: List[str]
    markdownContent: str
    createdAt: str


class ComputedMetricItem(BaseModel):
    product: str
    revenue: float
    profit: float
    units: float
    marginPct: float
    sharePct: float


class MonthlyTrend(BaseModel):
    month: str
    revenue: float
    profit: float
    orders: int
    momChangePct: Optional[float] = None


class RegionalPerformance(BaseModel):
    region: str
    revenue: float
    profit: float
    orders: int
    marginPct: float
    sharePct: float


class Outlier(BaseModel):
    rowIndex: int
    label: str
    metric: str
    value: float
    thresholdHigh: float


class ComputedMetricsSummary(BaseModel):
    totalRevenue: float
    totalProfit: float
    totalCost: float
    totalUnits: float
    profitMarginPct: float
    averageOrderValue: float
    missingCellsCount: int
    missingCellPct: float
    duplicateRowsCount: int
    outlierCount: int
    topProducts: List[ComputedMetricItem]
    monthlyTrends: List[MonthlyTrend]
    regionalPerformance: List[RegionalPerformance]
    outliers: List[Outlier]


class AnalysisRun(BaseModel):
    id: str
    taskId: str
    datasetId: str
    datasetName: str
    status: str
    reasoningProvider: str
    reasoningError: Optional[str] = None
    metricsSummary: ComputedMetricsSummary
    startedAt: str
    completedAt: Optional[str] = None


class AgentEvent(BaseModel):
    id: str
    taskId: str
    workspaceId: str
    agentName: str
    eventType: str
    message: str
    payload: Optional[dict] = None
    createdAt: str


class ToolExecution(BaseModel):
    id: str
    taskId: str
    workspaceId: str
    agentName: str
    toolName: str
    status: str
    durationMs: int
    inputSummary: str
    outputSummary: str
    createdAt: str


class TaskChatMessage(BaseModel):
    id: str
    role: str
    content: str
    provider: Optional[str] = None
    createdAt: str


class Task(BaseModel):
    id: str
    workspaceId: str
    organizationId: str
    assignedBy: str
    title: str
    description: str
    mode: str
    status: str
    datasetIds: List[str]
    deliverables: List[str]
    reasoningMode: str
    reasoningError: Optional[str] = None
    interpretedObjective: Optional[str] = None
    createdAt: str
    updatedAt: str
    completedAt: Optional[str] = None
    steps: Optional[List[TaskStep]] = None
    approvals: Optional[List[Approval]] = None
    messages: Optional[List[TaskChatMessage]] = None


class TaskResultsBundle(BaseModel):
    task: Task
    analysisRun: Optional[AnalysisRun] = None
    profile: Optional[DataProfile] = None
    findings: List[Finding]
    visualizations: List[Visualization]
    mlModel: Optional[MLModelResult] = None
    evaluations: List[EvaluationCheck]
    report: Optional[Report] = None
    events: List[AgentEvent]
    toolExecutions: List[ToolExecution]
    approvals: List[Approval]


class CleaningOptions(BaseModel):
    dropDuplicates: bool = True
    fillNumericNulls: str = "median"
    fillCategoricalNulls: str = "unknown"
    standardizeDates: bool = True
    trimWhitespace: bool = True


class CleaningPreview(BaseModel):
    datasetId: str
    originalRowCount: int
    cleanedRowCount: int
    duplicatesRemoved: int
    nullsImputed: int
    datesStandardized: int
    whitespaceTrimmed: int
    sampleChanges: List[dict]


class SQLQueryResult(BaseModel):
    sql: str
    tableName: str
    columns: List[str]
    rows: List[dict]
    rowCount: int
    executionMs: int
    truncated: bool


class OverviewPayload(BaseModel):
    workspace: Workspace
    aiEmployee: AIEmployee
    stats: dict
    milestoneChecklist: List[dict]
    recentTasks: List[Task]
    recentReports: List[Report]


# --- Session token payload ---

class SessionPayload(BaseModel):
    userId: str
    email: str
    organizationId: str
    workspaceId: str
    isGuest: Optional[bool] = None
    exp: Optional[int] = None


# --- NexusDatabase internal (not serialized to API) ---

class NexusDatabase:
    def __init__(self) -> None:
        self.organizations: List[Organization] = []
        self.users: List[StoredUser] = []
        self.memberships: List[Membership] = []
        self.workspaces: List[Workspace] = []
        self.aiEmployees: List[AIEmployee] = []
        self.tasks: List[Task] = []
        self.taskSteps: List[TaskStep] = []
        self.datasets: List[StoredDataset] = []
        self.datasetRows: dict = {}
        self.dataSources: List[StoredDataSource] = []
        self.dataProfiles: List[DataProfile] = []
        self.analysisRuns: List[AnalysisRun] = []
        self.findings: List[Finding] = []
        self.visualizations: List[Visualization] = []
        self.mlModels: List[MLModelResult] = []
        self.reports: List[Report] = []
        self.approvals: List[Approval] = []
        self.agentEvents: List[AgentEvent] = []
        self.toolExecutions: List[ToolExecution] = []
        self.evaluations: List[EvaluationCheck] = []

    def now(self) -> str:
        from datetime import datetime, timezone
        return datetime.now(timezone.utc).isoformat()

    def new_id(self) -> str:
        return str(uuid4())

    def to_dict(self) -> dict:
        return {
            "organizations": [o.model_dump() for o in self.organizations],
            "users": [u.model_dump() for u in self.users],
            "memberships": [m.model_dump() for m in self.memberships],
            "workspaces": [w.model_dump() for w in self.workspaces],
            "aiEmployees": [e.model_dump() for e in self.aiEmployees],
            "tasks": [t.model_dump() for t in self.tasks],
            "taskSteps": [s.model_dump() for s in self.taskSteps],
            "datasets": [d.model_dump() for d in self.datasets],
            "datasetRows": self.datasetRows,
            "dataSources": [s.model_dump() for s in self.dataSources],
            "dataProfiles": [p.model_dump() for p in self.dataProfiles],
            "analysisRuns": [r.model_dump() for r in self.analysisRuns],
            "findings": [f.model_dump() for f in self.findings],
            "visualizations": [v.model_dump() for v in self.visualizations],
            "mlModels": [m.model_dump() for m in self.mlModels],
            "reports": [r.model_dump() for r in self.reports],
            "approvals": [a.model_dump() for a in self.approvals],
            "agentEvents": [e.model_dump() for e in self.agentEvents],
            "toolExecutions": [t.model_dump() for t in self.toolExecutions],
            "evaluations": [e.model_dump() for e in self.evaluations],
        }

    @classmethod
    def from_dict(cls, data: dict) -> "NexusDatabase":
        db = cls()
        db.organizations = [Organization(**o) for o in data.get("organizations", [])]
        db.users = [StoredUser(**u) for u in data.get("users", [])]
        db.memberships = [Membership(**m) for m in data.get("memberships", [])]
        db.workspaces = [Workspace(**w) for w in data.get("workspaces", [])]
        db.aiEmployees = [AIEmployee(**e) for e in data.get("aiEmployees", [])]
        db.tasks = [Task(**t) for t in data.get("tasks", [])]
        db.taskSteps = [TaskStep(**s) for s in data.get("taskSteps", [])]
        db.datasets = [StoredDataset(**d) for d in data.get("datasets", [])]
        db.datasetRows = data.get("datasetRows", {})
        db.dataSources = [StoredDataSource(**s) for s in data.get("dataSources", [])]
        db.dataProfiles = [DataProfile(**p) for p in data.get("dataProfiles", [])]
        db.analysisRuns = [AnalysisRun(**r) for r in data.get("analysisRuns", [])]
        db.findings = [Finding(**f) for f in data.get("findings", [])]
        db.visualizations = [Visualization(**v) for v in data.get("visualizations", [])]
        db.mlModels = [MLModelResult(**m) for m in data.get("mlModels", [])]
        db.reports = [Report(**r) for r in data.get("reports", [])]
        db.approvals = [Approval(**a) for a in data.get("approvals", [])]
        db.agentEvents = [AgentEvent(**e) for e in data.get("agentEvents", [])]
        db.toolExecutions = [ToolExecution(**t) for t in data.get("toolExecutions", [])]
        db.evaluations = [EvaluationCheck(**e) for e in data.get("evaluations", [])]
        return db
