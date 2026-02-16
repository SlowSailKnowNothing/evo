import { useCallback, useEffect, useRef, useState } from "react";
import { useUiStore } from "../../stores/uiStore";
import { useEntryStore } from "../../stores/entryStore";
import { ParaSidebar } from "../sidebar/ParaSidebar";
import { EditPanel } from "../editor/EditPanel";
import { Settings as SettingsIcon } from "lucide-react";

interface AppShellProps {
  onOpenSettings: () => void;
}

export function AppShell({ onOpenSettings }: AppShellProps) {
  const { sidebarWidth, setSidebarWidth } = useUiStore();
  const { entries, selectedId, setSelected } = useEntryStore();
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedEntry = selectedId
    ? entries.find((entry) => entry.id === selectedId) ?? null
    : null;

  const handleMouseDown = useCallback(() => setDragging(true), []);

  useEffect(() => {
    if (!dragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = Math.max(
        300,
        Math.min(e.clientX - rect.left, rect.width - 300),
      );
      setSidebarWidth(newWidth);
    };

    const handleMouseUp = () => setDragging(false);

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [dragging, setSidebarWidth]);

  return (
    <div ref={containerRef} className="flex h-full select-none">
      {/* Left: PARA Sidebar */}
      <div
        className="flex flex-col border-r border-border overflow-hidden"
        style={{ width: sidebarWidth }}
      >
        <ParaSidebar />
      </div>

      {/* Drag handle */}
      <div
        className="w-1 cursor-col-resize hover:bg-accent/30 transition-colors"
        onMouseDown={handleMouseDown}
      />

      {/* Right: Edit Panel */}
      <div className="flex-1 flex flex-col">
        <div className="flex justify-end p-2">
          <button
            onClick={onOpenSettings}
            className="p-2 rounded hover:bg-bg-tertiary text-text-secondary hover:text-text-primary transition-colors"
          >
            <SettingsIcon size={16} />
          </button>
        </div>
        {selectedEntry ? (
          <EditPanel
            entry={selectedEntry}
            onClose={() => setSelected(null)}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-text-secondary text-sm">
            选择条目开始编辑
          </div>
        )}
      </div>
    </div>
  );
}
