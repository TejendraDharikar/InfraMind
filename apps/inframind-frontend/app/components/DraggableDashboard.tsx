"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Responsive, WidthProvider } from "react-grid-layout";

const ResponsiveGridLayout = WidthProvider(Responsive);

/** Where each panel is, by breakpoint, in grid columns and rows. */
type Layouts = Record<string, { i: string; x: number; y: number; w: number; h: number }[]>;

interface DraggableDashboardProps {
  children: {
    stats: ReactNode;
    chart: ReactNode;
    alerts: ReactNode;
    serverGrid: ReactNode;
  };
}

// Layouts saved before "-v2" still had the stats in the grid.
const STORAGE_KEY = "inframind-dashboard-layout-v2";

const DEFAULT_LAYOUTS: Layouts = {
  lg: [
    { i: "chart", x: 0, y: 0, w: 8, h: 10 },
    { i: "alerts", x: 8, y: 0, w: 4, h: 10 },
    { i: "serverGrid", x: 0, y: 10, w: 12, h: 8 },
  ],
  md: [
    { i: "chart", x: 0, y: 0, w: 10, h: 8 },
    { i: "alerts", x: 0, y: 8, w: 10, h: 8 },
    { i: "serverGrid", x: 0, y: 16, w: 10, h: 10 },
  ],
};

const savedLayouts = (): Layouts => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // Not readable: use the default.
  }
  return DEFAULT_LAYOUTS;
};

const WIDE = "(min-width: 1024px)"; // Tailwind's `lg`, where the sidebar appears

const onWidthChange = (callback: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};

/**
 * The dashboard's panels. On wide screens they can be moved and resized. Grid
 * panels have a fixed height, which their content outgrows on narrow screens,
 * so there they are stacked at their own height instead.
 */
export default function DraggableDashboard({ children }: DraggableDashboardProps) {
  const isWide = useSyncExternalStore(
    onWidthChange,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

  return (
    <div className="space-y-6">
      {children.stats}
      {isWide ? (
        <PanelGrid>{children}</PanelGrid>
      ) : (
        <>
          {children.chart}
          {children.alerts}
          {children.serverGrid}
        </>
      )}
    </div>
  );
}

function PanelGrid({ children }: DraggableDashboardProps) {
  const [isLocked, setIsLocked] = useState(true);
  const [layouts, setLayouts] = useState(savedLayouts);

  const onLayoutChange = (_current: unknown, allLayouts: Layouts) => {
    setLayouts(allLayouts);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allLayouts));
  };

  const resetLayout = () => {
    setLayouts(DEFAULT_LAYOUTS);
    localStorage.removeItem(STORAGE_KEY);
  };

  const panel = (content: ReactNode) => (
    <div className={`h-full flex flex-col group ${isLocked ? "" : "ring-2 ring-electric-blue/30 rounded-2xl p-1 bg-white/[0.02]"}`}>
      {!isLocked && (
        <div className="drag-handle absolute top-2 right-12 z-10 p-1 cursor-move opacity-0 group-hover:opacity-100 transition-opacity bg-navy-800 rounded text-xs border border-white/10">
          Move ✥
        </div>
      )}
      {content}
    </div>
  );

  return (
    <div>
      <div className="flex justify-end gap-3">
        <button
          onClick={resetLayout}
          className="text-xs text-slate-400 hover:text-white transition-colors"
        >
          Reset Layout
        </button>
        <button
          onClick={() => setIsLocked(!isLocked)}
          className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
            isLocked
              ? "bg-navy-800 text-slate-300 border border-white/5 hover:bg-navy-700"
              : "bg-electric-blue text-white shadow-[0_0_15px_rgba(59,130,246,0.3)]"
          }`}
        >
          <span>{isLocked ? "🔒" : "🔓"}</span>
          {isLocked ? "Dashboard Locked" : "Layout Editing Mode"}
        </button>
      </div>

      <ResponsiveGridLayout
        className="layout"
        layouts={layouts}
        breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
        cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
        rowHeight={30}
        isDraggable={!isLocked}
        isResizable={!isLocked}
        draggableHandle=".drag-handle"
        onLayoutChange={onLayoutChange}
        margin={[24, 24]}
        containerPadding={[0, 24]}
      >
        <div key="chart">{panel(children.chart)}</div>
        <div key="alerts">{panel(children.alerts)}</div>
        <div key="serverGrid">{panel(children.serverGrid)}</div>
      </ResponsiveGridLayout>
    </div>
  );
}
