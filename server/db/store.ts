import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { encryptSensitiveConfig, hashPassword } from '../core/security.ts';
import { profileDataset, type DataRow } from '../tools/analyticalEngine.ts';
import type {
  AIEmployee,
  AgentEvent,
  AnalysisRun,
  Approval,
  DataProfile,
  DataSource,
  Dataset,
  EvaluationCheck,
  Finding,
  MLModelResult,
  Membership,
  Organization,
  Report,
  Task,
  TaskStep,
  ToolExecution,
  User,
  Visualization,
  Workspace,
} from '../../src/types/nexus.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface StoredDataset extends Dataset {
  filePath: string;
}

export interface StoredDataSource extends DataSource {
  connectionConfigEncrypted: string;
}

export interface NexusDatabase {
  organizations: Organization[];
  users: StoredUser[];
  memberships: Membership[];
  workspaces: Workspace[];
  aiEmployees: AIEmployee[];
  tasks: Task[];
  taskSteps: TaskStep[];
  datasets: StoredDataset[];
  datasetRows: Record<string, DataRow[]>;
  dataSources: StoredDataSource[];
  dataProfiles: DataProfile[];
  analysisRuns: AnalysisRun[];
  findings: Finding[];
  visualizations: Visualization[];
  mlModels: MLModelResult[];
  reports: Report[];
  approvals: Approval[];
  agentEvents: AgentEvent[];
  toolExecutions: ToolExecution[];
  evaluations: EvaluationCheck[];
}

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
export const UPLOADS_DIR = path.resolve(STORAGE_ROOT, 'uploads');
const DB_FILE = path.resolve(STORAGE_ROOT, 'nexus_db.json');

function ensureStorageDirs() {
  if (!fs.existsSync(STORAGE_ROOT)) {
    fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function generateSampleSalesRows(): { rows: DataRow[]; columns: string[]; csvText: string } {
  const columns = [
    'order_id',
    'order_date',
    'product',
    'category',
    'region',
    'units',
    'unit_price',
    'revenue',
    'cost',
    'profit',
  ];

  const products = [
    { name: 'Nexus Cloud Enterprise', category: 'Software', price: 4200, costRatio: 0.34, weight: 1.45 },
    { name: 'DataSync Pipeline Pro', category: 'Software', price: 2850, costRatio: 0.38, weight: 1.25 },
    { name: 'Analytics Edge Suite', category: 'Platform', price: 3400, costRatio: 0.41, weight: 1.15 },
    { name: 'QueryShield Governance', category: 'Security', price: 2100, costRatio: 0.36, weight: 0.95 },
    { name: 'VectorCore Storage', category: 'Infrastructure', price: 1850, costRatio: 0.52, weight: 0.9 },
    { name: 'StreamPulse Connector', category: 'Integration', price: 1250, costRatio: 0.46, weight: 0.72 },
    { name: 'InsightCanvas Studio', category: 'BI', price: 1550, costRatio: 0.44, weight: 0.68 },
    { name: 'LedgerAudit Add-On', category: 'Compliance', price: 980, costRatio: 0.49, weight: 0.5 },
  ];

  const regions = [
    { name: 'North America', multiplier: 1.38 },
    { name: 'Europe', multiplier: 1.12 },
    { name: 'Asia Pacific', multiplier: 0.96 },
    { name: 'Latin America', multiplier: 0.68 },
  ];

  // Deterministic pseudo-random generator for reproducible verifiable numbers
  let seed = 42025;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const rows: DataRow[] = [];
  let orderCounter = 1001;

  for (let month = 1; month <= 12; month++) {
    const seasonalGrowth = 1 + (month - 1) * 0.042 + (month === 11 || month === 12 ? 0.14 : 0);
    const ordersInMonth = 15;
    for (let i = 0; i < ordersInMonth; i++) {
      const pIdx = Math.min(products.length - 1, Math.floor(Math.pow(rand(), 1.35) * products.length));
      const rIdx = Math.min(regions.length - 1, Math.floor(Math.pow(rand(), 1.25) * regions.length));
      const prod = products[pIdx];
      const reg = regions[rIdx];
      const day = Math.min(28, 1 + Math.floor(rand() * 27));
      const dateStr = `2025-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const units = Math.max(1, Math.round((1 + rand() * 5) * prod.weight * reg.multiplier * seasonalGrowth));
      const revenue = Math.round(units * prod.price * (0.94 + rand() * 0.12));
      const cost = Math.round(revenue * (prod.costRatio + (rand() - 0.5) * 0.05));
      const profit = revenue - cost;

      rows.push({
        order_id: `ORD-${orderCounter++}`,
        order_date: dateStr,
        product: prod.name,
        category: prod.category,
        region: reg.name,
        units,
        unit_price: prod.price,
        revenue,
        cost,
        profit,
      });
    }
  }

  // Inject realistic anomalies & data quality defects so Milestone 01 profiler/cleaner/outlier checks catch real items
  rows[14].region = null;
  rows[37].profit = null;
  rows[62].cost = null;
  rows[88].region = null;
  rows[112].order_date = '08/19/2025'; // non-ISO date for Date Standardization tool
  rows[129].units = null;
  rows[145].product = null;
  rows[161].order_date = '11/04/2025';

  // Two enterprise bulk outliers for IQR outlier detection
  rows[95].units = 34;
  rows[95].revenue = 142800;
  rows[95].cost = 48552;
  rows[95].profit = 94248;

  rows[168].units = 29;
  rows[168].revenue = 121800;
  rows[168].cost = 41412;
  rows[168].profit = 80388;

  // Three exact duplicate rows for duplicate screening
  rows.push({ ...rows[12] }, { ...rows[48] }, { ...rows[104] });

  const csvLines = [
    columns.join(','),
    ...rows.map((r) =>
      columns
        .map((c) => {
          const val = r[c];
          if (val === null || val === undefined) return '';
          const str = String(val);
          return str.includes(',') ? `"${str}"` : str;
        })
        .join(',')
    ),
  ];

  return { rows, columns, csvText: csvLines.join('\n') };
}

export function seedWorkspaceWithStarterData(
  db: NexusDatabase,
  orgId: string,
  workspaceId: string
): { aiEmployee: AIEmployee; dataset: StoredDataset; dataSource: StoredDataSource } {
  ensureStorageDirs();
  const now = new Date().toISOString();

  const aiEmployee: AIEmployee = {
    id: uuidv4(),
    workspaceId,
    name: 'NEXUS Analyst',
    title: 'Autonomous Data Analyst Employee',
    configuration: {
      defaultMode: 'autonomous',
      requireCleaningApproval: true,
      requireModelApproval: false,
      requireExternalDeliveryApproval: true,
      maxRowsPerQuery: 500,
      queryTimeoutSeconds: 15,
      reasoningEngine: 'gemini',
      modelName: 'gemini-4-hydrogen',
    },
    updatedAt: now,
  };
  db.aiEmployees.push(aiEmployee);

  const sample = generateSampleSalesRows();
  const datasetId = uuidv4();
  const filename = 'sample_sales_2025.csv';
  const filePath = path.resolve(UPLOADS_DIR, `${datasetId}_${filename}`);
  fs.writeFileSync(filePath, sample.csvText, 'utf8');

  const profile = profileDataset(datasetId, sample.rows, sample.columns);
  db.dataProfiles.push(profile);

  const dataset: StoredDataset = {
    id: datasetId,
    workspaceId,
    organizationId: orgId,
    filename,
    displayName: 'FY2025 Enterprise Sales Dataset',
    format: 'csv',
    sizeBytes: Buffer.byteLength(sample.csvText, 'utf8'),
    rowCount: sample.rows.length,
    columnCount: sample.columns.length,
    columns: sample.columns,
    isSample: true,
    parentDatasetId: null,
    filePath,
    createdAt: now,
    deletedAt: null,
  };
  db.datasets.push(dataset);
  db.datasetRows[datasetId] = sample.rows;

  const dataSource: StoredDataSource = {
    id: uuidv4(),
    workspaceId,
    organizationId: orgId,
    name: 'Workspace Analytics Warehouse (Read-Only)',
    sourceType: 'postgresql_readonly',
    hostDisplay: 'warehouse.internal:5432',
    databaseName: 'nexus_analytics_ro',
    readOnlyAccount: 'nexus_reader_ro',
    allowedTables: ['sales_orders', 'sample_sales_2025'],
    queryTimeoutSeconds: 15,
    rowLimit: 500,
    status: 'connected',
    lastTestedAt: now,
    connectionConfigEncrypted: encryptSensitiveConfig({
      host: 'warehouse.internal',
      port: 5432,
      database: 'nexus_analytics_ro',
      user: 'nexus_reader_ro',
      sslMode: 'require',
    }),
    createdAt: now,
  };
  db.dataSources.push(dataSource);

  return { aiEmployee, dataset, dataSource };
}

function createInitialDb(): NexusDatabase {
  const db: NexusDatabase = {
    organizations: [],
    users: [],
    memberships: [],
    workspaces: [],
    aiEmployees: [],
    tasks: [],
    taskSteps: [],
    datasets: [],
    datasetRows: {},
    dataSources: [],
    dataProfiles: [],
    analysisRuns: [],
    findings: [],
    visualizations: [],
    mlModels: [],
    reports: [],
    approvals: [],
    agentEvents: [],
    toolExecutions: [],
    evaluations: [],
  };

  const now = new Date().toISOString();
  const orgId = 'org-starter-acme';
  const workspaceId = 'ws-starter-revenue';
  const userId = 'usr-starter-manager';

  db.organizations.push({
    id: orgId,
    name: 'Acme Commercial Analytics',
    createdAt: now,
  });

  db.users.push({
    id: userId,
    email: 'manager@acme-analytics.local',
    name: 'Elena Vance',
    roleTitle: 'VP of Business Intelligence',
    isGuest: true,
    passwordHash: hashPassword(uuidv4()),
    createdAt: now,
  });

  db.memberships.push({
    id: uuidv4(),
    userId,
    organizationId: orgId,
    role: 'owner',
  });

  db.workspaces.push({
    id: workspaceId,
    organizationId: orgId,
    name: 'Revenue Operations',
    industry: 'B2B SaaS & Enterprise Software',
    createdAt: now,
  });

  seedWorkspaceWithStarterData(db, orgId, workspaceId);
  return db;
}

let dbInstance: NexusDatabase | null = null;

export function getDb(): NexusDatabase {
  if (dbInstance) return dbInstance;
  ensureStorageDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as NexusDatabase;
      if (parsed && Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0) {
        dbInstance = parsed;
        return dbInstance;
      }
    } catch (err) {
      console.error('Failed to parse existing nexus_db.json, re-initializing:', err);
    }
  }
  dbInstance = createInitialDb();
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  ensureStorageDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(dbInstance, null, 2), 'utf8');
}

export function sanitizeDataset(ds: StoredDataset, includePreview = false): Dataset {
  const db = getDb();
  const profile = db.dataProfiles.find((p) => p.datasetId === ds.id);
  const rows = db.datasetRows[ds.id] ?? [];
  const { filePath: _omit, ...rest } = ds;
  return {
    ...rest,
    profile,
    previewRows: includePreview ? rows.slice(0, 25) : undefined,
  };
}

export function sanitizeDataSource(ds: StoredDataSource): DataSource {
  const { connectionConfigEncrypted: _omit, ...rest } = ds;
  return rest;
}

export function sanitizeUser(u: StoredUser): User {
  const { passwordHash: _omit, ...rest } = u;
  return rest;
}

export function getWorkspaceSQLTables(workspaceId: string): Record<string, DataRow[]> {
  const db = getDb();
  const tables: Record<string, DataRow[]> = {};
  const activeDatasets = db.datasets.filter((d) => d.workspaceId === workspaceId && !d.deletedAt);
  activeDatasets.forEach((ds, idx) => {
    const cleanName = ds.filename
      .replace(/\.(csv|xlsx|xls|json)$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    const rows = db.datasetRows[ds.id] ?? [];
    tables[cleanName] = rows;
    if (idx === 0 || ds.isSample) {
      tables['sales_orders'] = rows;
    }
  });
  return tables;
}
