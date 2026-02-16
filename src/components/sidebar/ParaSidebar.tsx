import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { Inbox as InboxIcon, FolderKanban, Compass, BookOpen } from "lucide-react";
import { useEntryStore } from "../../stores/entryStore";
import { useUiStore } from "../../stores/uiStore";
import { ParaSection } from "./ParaSection";
import { EntryCard } from "./EntryCard";

const SECTIONS = [
  { key: "inbox" as const, title: "收件箱", icon: InboxIcon },
  { key: "projects" as const, title: "项目", icon: FolderKanban },
  { key: "areas" as const, title: "领域", icon: Compass },
  { key: "resources" as const, title: "资源", icon: BookOpen },
] as const;

export function ParaSidebar() {
  const { entriesByPara, loading, selectedId, fetchEntries, setSelected } =
    useEntryStore();
  const { collapsedSections, toggleSection } = useUiStore();

  useEffect(() => {
    fetchEntries();

    const unlisten = listen("entries-changed", () => {
      fetchEntries();
    });

    const unlistenVault = listen("vault-file-changed", () => {
      fetchEntries();
    });

    return () => {
      unlisten.then((fn) => fn());
      unlistenVault.then((fn) => fn());
    };
  }, [fetchEntries]);

  if (loading && Object.values(entriesByPara).every((arr) => arr.length === 0)) {
    return (
      <div className="p-4 text-text-secondary text-sm">加载中...</div>
    );
  }

  const totalCount = Object.values(entriesByPara).reduce(
    (sum, arr) => sum + arr.length,
    0,
  );

  if (totalCount === 0) {
    return (
      <div className="p-4 text-text-secondary text-sm">
        还没有条目。按 Option+Space 快速捕获。
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {SECTIONS.map(({ key, title, icon }) => (
        <ParaSection
          key={key}
          title={title}
          icon={icon}
          count={entriesByPara[key].length}
          collapsed={collapsedSections[key]}
          onToggle={() => toggleSection(key)}
        >
          {entriesByPara[key].length === 0 ? (
            <div className="text-xs text-text-secondary py-2 px-1">
              暂无内容
            </div>
          ) : (
            entriesByPara[key].map((entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                selected={selectedId === entry.id}
                onSelect={setSelected}
              />
            ))
          )}
        </ParaSection>
      ))}
    </div>
  );
}
