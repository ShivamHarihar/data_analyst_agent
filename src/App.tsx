import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  CheckSquare,
  Database,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Menu,
  Plus,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { nexusApi, setAuthToken, type SessionResponse } from './services/api';
import { AccountWorkspaceModal } from './components/AccountWorkspaceModal';
import { AIEmployeePage } from './pages/AIEmployeePage';
import { OverviewPage } from './pages/OverviewPage';
import { TasksPage } from './pages/TasksPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ActivityPage } from './pages/ActivityPage';
import { SettingsPage } from './pages/SettingsPage';
import type {
  AIEmployee,
  Approval,
  Dataset,
  Organization,
  OverviewPayload,
  Report,
  Task,
  User,
  Workspace,
} from './types/nexus';

type PageId =
  | 'employee'
  | 'overview'
  | 'tasks'
  | 'data-sources'
  | 'datasets'
  | 'analytics'
  | 'reports'
  | 'activity'
  | 'settings';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof Bot }> = [
  { id: 'employee', label: 'AI Employee', icon: Bot },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'data-sources', label: 'Data Sources', icon: Database },
  { id: 'datasets', label: 'Datasets', icon: FileSpreadsheet },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MANAGER_AVATAR_URL = '/src/assets/images/avatar_manager_profile_1795517394416.jpg';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('employee');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(true);

  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [aiEmployee, setAIEmployee] = useState<AIEmployee | null>(null);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<'register' | 'login' | 'workspace'>('register');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const refreshWorkspaceData = useCallback(async () => {
    const [ovRes, dsRes, taskRes, appRes, repRes] = await Promise.all([
      nexusApi.getOverview(),
      nexusApi.listDatasets(),
      nexusApi.listTasks(),
      nexusApi.listApprovals(),
      nexusApi.listReports(),
    ]);
    setOverview(ovRes);
    setDatasets(dsRes.datasets);
    setTasks(taskRes.tasks);
    setApprovals(appRes.approvals);
    setReports(repRes.reports);
    setSelectedTaskId((prev) => {
      if (prev && taskRes.tasks.some((t) => t.id === prev)) return prev;
      return taskRes.tasks[0]?.id ?? null;
    });
  }, []);

  const applySession = useCallback(
    async (session: SessionResponse) => {
      setAuthToken(session.token);
      setUser(session.user);
      setOrganization(session.organization);
      setWorkspace(session.workspace);
      setWorkspaces(session.workspaces);
      setAIEmployee(session.aiEmployee);
      setSelectedTaskId(null);
      await refreshWorkspaceData();
    },
    [refreshWorkspaceData]
  );

  useEffect(() => {
    let mounted = true;
    async function init() {
      setBooting(true);
      try {
        const [health, session] = await Promise.all([
          nexusApi.health(),
          nexusApi.demoSession(),
        ]);
        if (!mounted) return;
        setGeminiConfigured(health.geminiConfigured);
        await applySession(session);
      } catch (err: unknown) {
        if (mounted) {
          setBootError(err instanceof Error ? err.message : 'Unable to connect to NEXUS AI backend.');
        }
      } finally {
        if (mounted) setBooting(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, [applySession]);

  async function handleWorkspaceSwitch(workspaceId: string) {
    const res = await nexusApi.switchWorkspace(workspaceId);
    setAuthToken(res.token);
    setWorkspace(res.workspace);
    setAIEmployee(res.aiEmployee);
    setSelectedTaskId(null);
    await refreshWorkspaceData();
  }

  async function handleWorkspaceCreated(payload: {
    token: string;
    workspace: Workspace;
    workspaces: Workspace[];
    aiEmployee: AIEmployee;
  }) {
    setAuthToken(payload.token);
    setWorkspace(payload.workspace);
    setWorkspaces(payload.workspaces);
    setAIEmployee(payload.aiEmployee);
    setSelectedTaskId(null);
    await refreshWorkspaceData();
  }

  function handleNavigate(page: string) {
    setActivePage(page as PageId);
    setMobileNavOpen(false);
  }

  function handleOpenTask(taskId: string) {
    setSelectedTaskId(taskId);
    setActivePage('employee');
  }

  const pendingApprovalsCount = approvals.filter((a) => a.decision === 'pending').length;
  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-lg font-bold tracking-tight text-slate-900">NEXUS AI</div>
          <p className="text-sm text-slate-500">Initializing Autonomous Data Analyst workspace...</p>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full space-y-3">
          <h1 className="text-base font-semibold text-slate-900">Backend Connection Error</h1>
          <p className="text-sm text-slate-600">{bootError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            NEXUS AI
          </span>
        </div>

        {/* Workspace Selector */}
        <div className="p-4 border-b border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Workspace</span>
            <button
              type="button"
              onClick={() => {
                setAccountModalTab('workspace');
                setAccountModalOpen(true);
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-700 hover:text-blue-800"
            >
              <Plus className="w-3 h-3" />
              New
            </button>
          </div>
          <select
            aria-label="Active workspace"
            value={workspace?.id ?? ''}
            onChange={(e) => handleWorkspaceSwitch(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <div className="text-[11px] text-slate-500 truncate">{organization?.name}</div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'tasks' && pendingApprovalsCount > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-amber-700">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Account Footer Action */}
        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => {
              setAccountModalTab('register');
              setAccountModalOpen(true);
            }}
            className="w-full flex items-center gap-3 text-left p-1.5 rounded-lg hover:bg-slate-50 transition-colors"
          >
            {avatarFailed ? (
              <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center shrink-0">
                {(user?.name ?? 'M').slice(0, 2).toUpperCase()}
              </div>
            ) : (
              <img
                src={MANAGER_AVATAR_URL}
                alt={user?.name ?? 'Manager profile'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user?.name ?? 'Manager'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {user?.isGuest ? 'Create / Switch Account' : user?.email}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-xs bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold tracking-tight text-slate-900">NEXUS AI</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg ${
                      isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 truncate hidden sm:inline">
                {workspace?.name ?? 'Workspace'}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('datasets')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Dataset
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountModalTab('register');
                setAccountModalOpen(true);
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              {user?.isGuest ? 'Create Account' : 'Workspaces'}
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 p-5 sm:p-7 max-w-[1440px] w-full mx-auto">
          {activePage === 'employee' && (
            <AIEmployeePage
              aiEmployee={aiEmployee}
              datasets={datasets}
              tasks={tasks}
              selectedTaskId={selectedTaskId}
              onSelectTask={setSelectedTaskId}
              onRefreshWorkspace={refreshWorkspaceData}
              onNavigate={handleNavigate}
              geminiConfigured={geminiConfigured}
            />
          )}
          {activePage === 'overview' && (
            <OverviewPage
              overview={overview}
              onNavigate={handleNavigate}
              onOpenTask={handleOpenTask}
            />
          )}
          {activePage === 'tasks' && (
            <TasksPage
              tasks={tasks}
              approvals={approvals}
              onOpenTask={handleOpenTask}
              onRefreshWorkspace={refreshWorkspaceData}
            />
          )}
          {activePage === 'data-sources' && (
            <DataSourcesPage onRefreshWorkspace={refreshWorkspaceData} />
          )}
          {activePage === 'datasets' && (
            <DatasetsPage datasets={datasets} onRefreshWorkspace={refreshWorkspaceData} />
          )}
          {activePage === 'analytics' && (
            <AnalyticsPage
              tasks={tasks}
              selectedTaskId={selectedTaskId}
              onSelectTask={setSelectedTaskId}
              onNavigate={handleNavigate}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage reports={reports} onNavigate={handleNavigate} />
          )}
          {activePage === 'activity' && <ActivityPage />}
          {activePage === 'settings' && (
            <SettingsPage
              user={user}
              organization={organization}
              workspace={workspace}
              aiEmployee={aiEmployee}
              onEmployeeUpdated={setAIEmployee}
              onOpenAccountModal={(tab) => {
                setAccountModalTab(tab);
                setAccountModalOpen(true);
              }}
            />
          )}
        </main>
      </div>

      <AccountWorkspaceModal
        open={accountModalOpen}
        initialTab={accountModalTab}
        onClose={() => setAccountModalOpen(false)}
        onSessionUpdate={applySession}
        onWorkspaceCreated={handleWorkspaceCreated}
      />
    </div>
  );
}
