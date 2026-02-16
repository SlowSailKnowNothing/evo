import { Tag, Clock } from "lucide-react";
import type { Entry } from "../../types/entry";

const TYPE_LABELS: Record<string, string> = {
  inbox: "收件箱",
  engineering_event: "工程事件",
  working_memory: "工作记忆",
  decision: "决策",
  insight: "洞察",
  question: "问题",
};

interface EntryCardProps {
  entry: Entry;
  selected: boolean;
  onSelect: (id: string) => void;
}

export function EntryCard({ entry, selected, onSelect }: EntryCardProps) {
  return (
    <button
      onClick={() => onSelect(entry.id)}
      className={`w-full text-left p-3 rounded-lg transition-colors ${
        selected
          ? "bg-accent/10 border border-accent/30"
          : "bg-bg-secondary hover:bg-bg-tertiary border border-transparent"
      }`}
    >
      <p className="text-sm text-text-primary line-clamp-2">{entry.content}</p>
      <div className="flex items-center gap-2 mt-2">
        {entry.entry_type !== "inbox" && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-accent/20 text-accent">
            {TYPE_LABELS[entry.entry_type] ?? entry.entry_type}
          </span>
        )}
        {entry.tags.length > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-text-secondary">
            <Tag size={10} />
            {entry.tags.slice(0, 3).join(", ")}
          </span>
        )}
        <span className="flex items-center gap-0.5 text-xs text-text-secondary ml-auto">
          <Clock size={10} />
          {new Date(entry.created_at).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
    </button>
  );
}
