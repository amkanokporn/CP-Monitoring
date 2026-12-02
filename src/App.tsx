import { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Cpu,
  Gauge,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Radio,
  Settings,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { useScadaData } from './hooks/useScadaData.ts';
import { LoginView } from './components/LoginView.tsx';
import { DashboardBuilderView } from './components/DashboardBuilderView.tsx';
import { LiveMonitorView } from './components/LiveMonitorView.tsx';
import { TelemetryView } from './components/TelemetryView.tsx';
import { HistoricalChartsView } from './components/HistoricalChartsView.tsx';
import { AlarmsView } from './components/AlarmsView.tsx';
import { DevicesView } from './components/DevicesView.tsx';
import { UsersView } from './components/UsersView.tsx';

type NavTab =
  | 'dashboards'
  | 'overview'
  | 'devices'
  | 'telemetry'
  | 'history'
  | 'alarms'
  | 'settings';

function ScadaShell() {
  const { user, role, authEnabled, loading: authLoading, logout } = useAuth();
  const {
    devices,
    profiles,
    groups,
    telemetryKeys,
    dashboards,
    alarmRules,
    alarms,
    liveBuffer,
    mqttStatus,
    wsState,
    loading: dataLoading,
    error,
    refresh,
  } = useScadaData();

  // Default landing page is Dashboards
  const [activeTab, setActiveTab] = useState<NavTab>('dashboards');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (devices.length > 0 && !devices.some((d) => d.deviceId === selectedDeviceId)) {
      setSelectedDeviceId(devices[0].deviceId);
    }
  }, [devices, selectedDeviceId]);

  if (authEnabled && authLoading) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center text-sm font-mono text-slate-400">
        Initializing EGAT CP SCADA session...
      </div>
    );
  }

  if (authEnabled && !user) {
    return <LoginView />;
  }

  const activeDevice =
    devices.find((d) => d.deviceId === selectedDeviceId) ?? devices[0] ?? null;

  const activeAlarmsCount = alarms.filter((a) => a.status === 'active').length;
  const onlineCount = devices.filter((d) => d.status === 'online').length;

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: <Activity className="w-4 h-4" /> },
    { id: 'dashboards', label: 'Dashboards', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'devices', label: 'Devices', icon: <Cpu className="w-4 h-4" /> },
    { id: 'telemetry', label: 'Telemetry', icon: <Gauge className="w-4 h-4" /> },
    { id: 'history', label: 'Historical Data', icon: <History className="w-4 h-4" /> },
    {
      id: 'alarms',
      label: 'Alarms',
      icon: <Bell className="w-4 h-4" />,
      count: activeAlarmsCount,
    },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const handleSelectStation = (id: string) => {
    setSelectedDeviceId(id);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0E1420] border-r border-slate-800">
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
            EGAT CP SCADA
          </div>
          <div className="text-[11px] text-slate-400">IoT Rectifier Platform</div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden text-slate-400 hover:text-slate-200 cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="p-3 space-y-1 border-b border-slate-800">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveTab(item.id);
              setDrawerOpen(false);
            }}
            className={`w-full px-3 py-2.5 rounded-md text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
              activeTab === item.id
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              {item.icon}
              <span>{item.label}</span>
            </span>
            {typeof item.count === 'number' && item.count > 0 && (
              <span className="font-mono text-[11px] text-rose-400 font-semibold">
                {item.count}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Rectifier Units Quick Selector */}
      <div className="flex-1 overflow-y-auto p-3">
        <div className="px-2 pb-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>Rectifier Units</span>
          <span className="font-mono tabular-nums">
            {onlineCount}/{devices.length} online
          </span>
        </div>

        <div className="space-y-1.5">
          {devices.map((dev) => {
            const selected = activeDevice?.deviceId === dev.deviceId;
            const t = dev.latestTelemetry;
            return (
              <button
                key={dev.deviceId}
                type="button"
                onClick={() => {
                  handleSelectStation(dev.deviceId);
                  if (activeTab === 'dashboards') setActiveTab('overview');
                }}
                className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-slate-800/90 border-cyan-500/40'
                    : 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-100 truncate">
                    {dev.deviceId}
                  </span>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      dev.status === 'online' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {dev.status === 'online' ? 'Online' : 'Offline'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">{dev.station}</div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300 mt-1.5">
                  <span>
                    {dev.status === 'online' && t
                      ? `${t.dcVoltage.toFixed(1)}V · ${t.dcCurrent.toFixed(1)}A`
                      : '0.0V · 0.0A'}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {dev.simulationMode ? 'SIM' : 'HW'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Tablet/Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#0B0F17]/95 backdrop-blur border-b border-slate-800 px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-300 hover:bg-slate-800 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-slate-100 truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
              {activeDevice && activeTab === 'overview' && (
                <span className="text-slate-400 font-normal">
                  {' '}
                  / <span className="font-mono text-slate-200">{activeDevice.deviceId}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs">
            <div className="hidden sm:flex items-center gap-2 font-mono">
              <Radio
                className={`w-3.5 h-3.5 ${
                  wsState === 'connected' ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className={wsState === 'connected' ? 'text-emerald-400' : 'text-amber-400'}>
                {wsState === 'connected' ? 'WebSocket Live' : 'Reconnecting'}
              </span>
            </div>

            {!authEnabled ? (
              <span className="hidden md:inline font-mono text-amber-300">
                Dev Mode · <span className="uppercase text-cyan-400">{role}</span>
              </span>
            ) : (
              <>
                <span className="hidden md:inline text-slate-400 truncate max-w-56">
                  {user?.email} · <span className="font-mono uppercase text-cyan-400">{role}</span>
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="px-3 py-1.5 rounded-md border border-slate-700 hover:bg-slate-800 text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {error && (
            <div className="mb-4 p-4 rounded-md bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300 flex items-center justify-between gap-4">
              <span>{error}</span>
              <button
                type="button"
                onClick={refresh}
                className="px-3 py-1 rounded border border-rose-500/40 text-xs hover:bg-rose-500/20 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {dataLoading && devices.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-36 bg-[#111827] border border-slate-800 rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : activeTab === 'dashboards' ? (
            <DashboardBuilderView
              dashboards={dashboards}
              devices={devices}
              telemetryKeys={telemetryKeys}
              liveBuffer={liveBuffer}
              onRefresh={refresh}
            />
          ) : activeTab === 'overview' ? (
            activeDevice ? (
              <LiveMonitorView
                device={activeDevice}
                liveHistory={liveBuffer[activeDevice.deviceId] ?? []}
                deviceAlarms={alarms.filter((a) => a.deviceId === activeDevice.deviceId)}
                onRefresh={refresh}
              />
            ) : (
              <div className="bg-[#111827] border border-slate-800 rounded-lg p-12 text-center">
                <p className="text-sm text-slate-200 font-medium">No rectifier stations registered</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className="mt-3 px-4 py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Register First Rectifier
                </button>
              </div>
            )
          ) : activeTab === 'devices' ? (
            <DevicesView
              devices={devices}
              profiles={profiles}
              groups={groups}
              mqttStatus={mqttStatus}
              onRefresh={refresh}
              onSelectAndMonitor={(id) => {
                setSelectedDeviceId(id);
                setActiveTab('overview');
              }}
            />
          ) : activeTab === 'telemetry' ? (
            <TelemetryView
              devices={devices}
              telemetryKeys={telemetryKeys}
              onRefreshCatalog={refresh}
              onSelectStation={(id) => {
                setSelectedDeviceId(id);
                setActiveTab('overview');
              }}
            />
          ) : activeTab === 'history' ? (
            <HistoricalChartsView
              devices={devices}
              telemetryKeys={telemetryKeys}
              selectedDeviceId={activeDevice?.deviceId || ''}
              onSelectDevice={setSelectedDeviceId}
              onRefreshCatalog={refresh}
            />
          ) : activeTab === 'alarms' ? (
            <AlarmsView
              alarms={alarms}
              alarmRules={alarmRules}
              devices={devices}
              telemetryKeys={telemetryKeys}
              selectedDeviceId={activeDevice?.deviceId || ''}
              onRefresh={refresh}
            />
          ) : (
            <UsersView mqttStatus={mqttStatus} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ScadaShell />
    </AuthProvider>
  );
}
