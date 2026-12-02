import { useEffect, useRef, useState } from 'react';
import {
  Edit3,
  GripVertical,
  Plus,
  Save,
  Settings,
  Trash2,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  CustomDashboard,
  DashboardWidgetConfig,
  RectifierDevice,
  TelemetryKeyDef,
  TelemetryReading,
  WidgetType,
} from '../types/scada.ts';
import { WidgetRenderer } from './WidgetRenderer.tsx';

interface DashboardBuilderViewProps {
  dashboards: CustomDashboard[];
  devices: RectifierDevice[];
  telemetryKeys: TelemetryKeyDef[];
  liveBuffer: Record<string, TelemetryReading[]>;
  onRefresh: () => Promise<void>;
}

const WIDGET_TYPES: Array<{ type: WidgetType; label: string; defaultW: number; defaultH: number }> = [
  { type: 'gauge', label: 'Radial Gauge', defaultW: 4, defaultH: 2 },
  { type: 'digital', label: 'Digital Value', defaultW: 4, defaultH: 2 },
  { type: 'line_chart', label: 'Line Chart', defaultW: 6, defaultH: 2 },
  { type: 'bar_chart', label: 'Bar Chart', defaultW: 6, defaultH: 2 },
  { type: 'table', label: 'Fleet Table', defaultW: 12, defaultH: 2 },
  { type: 'status', label: 'Status Indicator', defaultW: 4, defaultH: 2 },
];

const SCADA_COLORS = ['#22d3ee', '#34d399', '#fbbf24', '#38bdf8', '#a78bfa', '#f472b6', '#ef4444'];

export function DashboardBuilderView({
  dashboards,
  devices,
  telemetryKeys,
  liveBuffer,
  onRefresh,
}: DashboardBuilderViewProps) {
  const { authFetch, role } = useAuth();
  const canEdit = role === 'admin' || role === 'engineer';

  const [selectedDashId, setSelectedDashId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [draftWidgets, setDraftWidgets] = useState<DashboardWidgetConfig[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showNewDashModal, setShowNewDashModal] = useState(false);
  const [newDashTitle, setNewDashTitle] = useState('');
  const [newDashDesc, setNewDashDesc] = useState('');

  const [editingWidget, setEditingWidget] = useState<DashboardWidgetConfig | null>(null);
  const [dragWidgetId, setDragWidgetId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (dashboards.length > 0 && !dashboards.some((d) => d.id === selectedDashId)) {
      const def = dashboards.find((d) => d.isDefault) ?? dashboards[0];
      setSelectedDashId(def.id);
    }
  }, [dashboards, selectedDashId]);

  const activeDashboard =
    dashboards.find((d) => d.id === selectedDashId) ?? dashboards[0] ?? null;

  useEffect(() => {
    if (activeDashboard && !editMode) {
      setDraftWidgets(activeDashboard.widgets || []);
      setDraftTitle(activeDashboard.title);
    }
  }, [activeDashboard, editMode]);

  const displayedWidgets = editMode ? draftWidgets : activeDashboard?.widgets ?? [];

  const handleEnterEdit = () => {
    if (!activeDashboard || !canEdit) return;
    setDraftWidgets(JSON.parse(JSON.stringify(activeDashboard.widgets || [])));
    setDraftTitle(activeDashboard.title);
    setEditMode(true);
    setFeedback(null);
  };

  const handleDiscard = () => {
    setEditMode(false);
    setEditingWidget(null);
    setFeedback(null);
  };

  const handleSaveDashboard = async () => {
    if (!activeDashboard) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/dashboards/${activeDashboard.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: draftTitle.trim() || activeDashboard.title,
          widgets: draftWidgets,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to save dashboard');
      }
      setEditMode(false);
      setFeedback('Dashboard layout saved to PostgreSQL.');
      await onRefresh();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDashboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDashTitle.trim()) return;
    setSaving(true);
    try {
      const res = await authFetch('/api/dashboards', {
        method: 'POST',
        body: JSON.stringify({
          title: newDashTitle.trim(),
          description: newDashDesc.trim(),
          widgets: [],
        }),
      });
      const data = (await res.json()) as { dashboard?: CustomDashboard; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to create dashboard');
      setShowNewDashModal(false);
      setNewDashTitle('');
      setNewDashDesc('');
      await onRefresh();
      if (data.dashboard) {
        setSelectedDashId(data.dashboard.id);
        setDraftWidgets([]);
        setDraftTitle(data.dashboard.title);
        setEditMode(true);
      }
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDashboard = async () => {
    if (!activeDashboard || dashboards.length <= 1) return;
    const res = await authFetch(`/api/dashboards/${activeDashboard.id}`, { method: 'DELETE' });
    if (res.ok) {
      setEditMode(false);
      setSelectedDashId(null);
      await onRefresh();
    }
  };

  const handleAddWidget = (type: WidgetType) => {
    const spec = WIDGET_TYPES.find((t) => t.type === type) ?? WIDGET_TYPES[0];
    const firstDev = devices[0]?.deviceId || 'EGAT-CP-01';
    const firstKey = telemetryKeys[0];
    const newWidget: DashboardWidgetConfig = {
      id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title: `${firstDev} ${spec.label}`,
      deviceId: type === 'table' ? 'ALL' : firstDev,
      telemetryKey: firstKey?.keyName || 'dcVoltage',
      unit: firstKey?.unit || 'VDC',
      color: '#22d3ee',
      minValue: firstKey?.minRange ?? 0,
      maxValue: firstKey?.maxRange ?? 50,
      warningThreshold: null,
      criticalThreshold: null,
      x: 0,
      y: draftWidgets.length,
      w: spec.defaultW,
      h: spec.defaultH,
    };
    setDraftWidgets((prev) => [...prev, newWidget]);
    setEditingWidget(newWidget);
  };

  const handleRemoveWidget = (id: string) => {
    setDraftWidgets((prev) => prev.filter((w) => w.id !== id));
    if (editingWidget?.id === id) setEditingWidget(null);
  };

  // Drag & Drop Widget Reordering
  const handleDropOnWidget = (targetId: string) => {
    if (!dragWidgetId || dragWidgetId === targetId) return;
    setDraftWidgets((prev) => {
      const fromIdx = prev.findIndex((w) => w.id === dragWidgetId);
      const toIdx = prev.findIndex((w) => w.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setDragWidgetId(null);
  };

  // Interactive Pointer Drag-to-Resize
  const startResize = (e: React.PointerEvent, widget: DashboardWidgetConfig) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = widget.w;
    const startH = widget.h;
    const gridWidth = gridRef.current?.clientWidth || 1200;
    const colWidth = gridWidth / 12;
    const rowHeight = 110;

    const onMove = (moveEvt: PointerEvent) => {
      const dx = moveEvt.clientX - startX;
      const dy = moveEvt.clientY - startY;
      const nextW = Math.min(12, Math.max(3, Math.round(startW + dx / colWidth)));
      const nextH = Math.min(4, Math.max(1, Math.round(startH + dy / rowHeight)));
      setDraftWidgets((prev) =>
        prev.map((w) => (w.id === widget.id ? { ...w, w: nextW, h: nextH } : w))
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {editMode ? (
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              aria-label="Dashboard Title"
              className="bg-slate-900 border border-cyan-500/50 rounded-md px-3 py-1.5 text-sm font-semibold text-slate-100 focus:outline-none"
            />
          ) : (
            <select
              value={activeDashboard?.id ?? ''}
              onChange={(e) => setSelectedDashId(Number(e.target.value))}
              aria-label="Select Dashboard"
              className="bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-semibold text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} {d.isDefault ? '(Default)' : ''}
                </option>
              ))}
            </select>
          )}

          <span className="text-xs text-slate-400">
            {displayedWidgets.length} widgets · Persisted in PostgreSQL
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && !editMode && (
            <>
              <button
                type="button"
                onClick={() => setShowNewDashModal(true)}
                className="px-3 py-2 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Dashboard</span>
              </button>
              <button
                type="button"
                onClick={handleEnterEdit}
                className="px-3.5 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Layout</span>
              </button>
            </>
          )}

          {canEdit && editMode && (
            <>
              {dashboards.length > 1 && (
                <button
                  type="button"
                  onClick={handleDeleteDashboard}
                  className="px-3 py-2 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-300 cursor-pointer whitespace-nowrap"
                >
                  Delete Dashboard
                </button>
              )}
              <button
                type="button"
                onClick={handleDiscard}
                className="px-3 py-2 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDashboard}
                className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Dashboard'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-xs font-mono text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Widget Library Palette in Edit Mode */}
      {editMode && (
        <div className="bg-[#0E1420] border border-cyan-500/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            <strong className="text-cyan-300">Editor Active:</strong> Drag cards by handle to reorder, drag bottom-right corner to resize, or add a widget:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {WIDGET_TYPES.map((wt) => (
              <button
                key={wt.type}
                type="button"
                onClick={() => handleAddWidget(wt.type)}
                className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900 hover:border-cyan-500/50 hover:text-cyan-300 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                <span>{wt.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 12-Column Responsive Drag & Resize Grid */}
      {displayedWidgets.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">This dashboard has no widgets yet</p>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                if (!editMode) handleEnterEdit();
                handleAddWidget('gauge');
              }}
              className="px-4 py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Add First Widget
            </button>
          )}
        </div>
      ) : (
        <div
          ref={gridRef}
          className="grid grid-cols-1 md:grid-cols-6 lg:grid-cols-12 gap-4 auto-rows-[minmax(115px,auto)]"
        >
          {displayedWidgets.map((widget) => {
            const colSpanClass =
              widget.w >= 10
                ? 'md:col-span-6 lg:col-span-12'
                : widget.w >= 8
                ? 'md:col-span-6 lg:col-span-8'
                : widget.w >= 6
                ? 'md:col-span-6 lg:col-span-6'
                : widget.w >= 4
                ? 'md:col-span-3 lg:col-span-4'
                : 'md:col-span-3 lg:col-span-3';

            const rowSpanClass =
              widget.h >= 3
                ? 'row-span-3'
                : widget.h === 2
                ? 'row-span-2'
                : 'row-span-1';

            return (
              <div
                key={widget.id}
                draggable={editMode}
                onDragStart={() => setDragWidgetId(widget.id)}
                onDragOver={(e) => {
                  if (editMode) e.preventDefault();
                }}
                onDrop={() => {
                  if (editMode) handleDropOnWidget(widget.id);
                }}
                className={`${colSpanClass} ${rowSpanClass} relative bg-[#111827] border rounded-lg p-4 flex flex-col transition-colors ${
                  editMode
                    ? 'border-cyan-500/40 hover:border-cyan-400'
                    : 'border-slate-800'
                }`}
              >
                {/* Widget Card Header */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-2 min-w-0">
                    {editMode && (
                      <GripVertical className="w-4 h-4 text-slate-500 cursor-grab shrink-0" />
                    )}
                    <h3 className="text-xs font-semibold text-slate-200 truncate">
                      {widget.title}
                    </h3>
                  </div>

                  {editMode ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] font-mono text-slate-500 mr-1">
                        {widget.w}×{widget.h}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingWidget(widget)}
                        className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                        aria-label="Configure widget"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveWidget(widget.id)}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label="Remove widget"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-500 uppercase shrink-0">
                      {widget.telemetryKey}
                    </span>
                  )}
                </div>

                <WidgetRenderer
                  widget={widget}
                  devices={devices}
                  liveBuffer={liveBuffer}
                />

                {/* Bottom-Right Interactive Resize Handle */}
                {editMode && (
                  <div
                    onPointerDown={(e) => startResize(e, widget)}
                    title="Drag to resize widget"
                    className="absolute bottom-1 right-1 w-5 h-5 flex items-center justify-center text-cyan-400/80 hover:text-cyan-300 cursor-nwse-resize select-none"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 rotate-90" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Dashboard Modal */}
      {showNewDashModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDashboard}
            className="w-full max-w-md bg-[#111827] border border-slate-700 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Create New SCADA Dashboard</h3>
              <button
                type="button"
                onClick={() => setShowNewDashModal(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Dashboard Title</span>
              <input
                type="text"
                required
                placeholder="Southern Pipeline Anode Watch"
                value={newDashTitle}
                onChange={(e) => setNewDashTitle(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Description</span>
              <input
                type="text"
                placeholder="Custom station monitoring layout"
                value={newDashDesc}
                onChange={(e) => setNewDashDesc(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewDashModal(false)}
                className="px-4 py-2 rounded-md border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Create & Edit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Widget Config Drawer / Modal */}
      {editingWidget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#111827] border border-slate-700 rounded-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-100">Configure Widget</h3>
              <button
                type="button"
                onClick={() => setEditingWidget(null)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-slate-400">Widget Label</span>
                <input
                  type="text"
                  value={editingWidget.title}
                  onChange={(e) => setEditingWidget({ ...editingWidget, title: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Widget Type</span>
                <select
                  value={editingWidget.type}
                  onChange={(e) =>
                    setEditingWidget({ ...editingWidget, type: e.target.value as WidgetType })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                >
                  {WIDGET_TYPES.map((wt) => (
                    <option key={wt.type} value={wt.type}>
                      {wt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Target Device</span>
                <select
                  value={editingWidget.deviceId}
                  onChange={(e) =>
                    setEditingWidget({ ...editingWidget, deviceId: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                >
                  {(editingWidget.type === 'table' || editingWidget.type === 'bar_chart') && (
                    <option value="ALL">All Fleet Devices</option>
                  )}
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.deviceId} — {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Telemetry Key</span>
                <select
                  value={editingWidget.telemetryKey}
                  onChange={(e) => {
                    const keyDef = telemetryKeys.find((k) => k.keyName === e.target.value);
                    setEditingWidget({
                      ...editingWidget,
                      telemetryKey: e.target.value,
                      unit: keyDef?.unit ?? editingWidget.unit,
                      minValue: keyDef?.minRange ?? editingWidget.minValue,
                      maxValue: keyDef?.maxRange ?? editingWidget.maxValue,
                    });
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                >
                  {telemetryKeys.map((k) => (
                    <option key={k.keyName} value={k.keyName}>
                      {k.label} ({k.keyName})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Unit</span>
                <input
                  type="text"
                  value={editingWidget.unit}
                  onChange={(e) => setEditingWidget({ ...editingWidget, unit: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Scale Min</span>
                <input
                  type="number"
                  step="any"
                  value={editingWidget.minValue}
                  onChange={(e) =>
                    setEditingWidget({ ...editingWidget, minValue: Number(e.target.value) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Scale Max</span>
                <input
                  type="number"
                  step="any"
                  value={editingWidget.maxValue}
                  onChange={(e) =>
                    setEditingWidget({ ...editingWidget, maxValue: Number(e.target.value) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Warning Threshold (Optional)</span>
                <input
                  type="number"
                  step="any"
                  value={editingWidget.warningThreshold ?? ''}
                  onChange={(e) =>
                    setEditingWidget({
                      ...editingWidget,
                      warningThreshold: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Critical Threshold (Optional)</span>
                <input
                  type="number"
                  step="any"
                  value={editingWidget.criticalThreshold ?? ''}
                  onChange={(e) =>
                    setEditingWidget({
                      ...editingWidget,
                      criticalThreshold: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Width (Grid Columns 3–12)</span>
                <input
                  type="number"
                  min={3}
                  max={12}
                  value={editingWidget.w}
                  onChange={(e) =>
                    setEditingWidget({
                      ...editingWidget,
                      w: Math.min(12, Math.max(3, Number(e.target.value))),
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-400">Height (Grid Rows 1–4)</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={editingWidget.h}
                  onChange={(e) =>
                    setEditingWidget({
                      ...editingWidget,
                      h: Math.min(4, Math.max(1, Number(e.target.value))),
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </label>

              <div className="sm:col-span-2 space-y-1.5">
                <span className="text-slate-400 block">Widget Accent Color</span>
                <div className="flex items-center gap-2">
                  {SCADA_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setEditingWidget({ ...editingWidget, color: hex })}
                      className={`w-6 h-6 rounded border cursor-pointer ${
                        editingWidget.color === hex ? 'border-white scale-110' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingWidget(null)}
                className="px-4 py-2 rounded-md border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftWidgets((prev) =>
                    prev.map((w) => (w.id === editingWidget.id ? editingWidget : w))
                  );
                  setEditingWidget(null);
                }}
                className="px-4 py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Apply Widget Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
