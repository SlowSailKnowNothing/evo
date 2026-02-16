import { useState, useEffect, useCallback, useRef } from "react";
import { X, Save, Clock } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import type { Entry, ParaCategory } from "../../types/entry";
import { useEntryStore } from "../../stores/entryStore";
import { TagEditor } from "./TagEditor";

const PARA_OPTIONS: { value: ParaCategory; label: string }[] = [
  { value: "inbox", label: "收件箱" },
  { value: "projects", label: "项目" },
  { value: "areas", label: "领域" },
  { value: "resources", label: "资源" },
  { value: "archive", label: "归档" },
];

interface EditPanelProps {
  entry: Entry;
  onClose: () => void;
}

export function EditPanel({ entry, onClose }: EditPanelProps) {
  const [content, setContent] = useState(entry.content);
  const [tags, setTags] = useState(entry.tags);
  const [paraCategory, setParaCategory] = useState<ParaCategory>(
    entry.para_category,
  );
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editEntry = useEntryStore((s) => s.editEntry);

  // Reset state when entry changes
  useEffect(() => {
    setContent(entry.content);
    setTags(entry.tags);
    setParaCategory(entry.para_category);
    setLastSaved(null);
  }, [entry.id, entry.content, entry.tags, entry.para_category]);

  // Listen for vault file changes
  useEffect(() => {
    const unlisten = listen("vault-file-changed", () => {
      // Refetch will happen via entryStore, which updates the entry prop
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      await editEntry(entry.id, {
        content,
        tags,
        para_category: paraCategory,
      });
      setLastSaved(new Date());
    } catch {
      // error handled by store
    } finally {
      setSaving(false);
    }
  }, [entry.id, content, tags, paraCategory, editEntry]);

  // Debounced auto-save on content change
  const scheduleAutoSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void save();
    }, 800);
  }, [save]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleContentChange = (value: string) => {
    setContent(value);
    scheduleAutoSave();
  };

  const handleTagsChange = (newTags: string[]) => {
    setTags(newTags);
    scheduleAutoSave();
  };

  const handleParaChange = (value: ParaCategory) => {
    setParaCategory(value);
    // Save immediately on category change (moves file)
    if (timerRef.current) clearTimeout(timerRef.current);
    setSaving(true);
    editEntry(entry.id, {
      content,
      tags,
      para_category: value,
    })
      .then(() => setLastSaved(new Date()))
      .catch(() => {})
      .finally(() => setSaving(false));
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          {saving && (
            <div className="flex items-center gap-1.5 text-xs text-text-secondary">
              <Save size={12} className="animate-pulse" />
              保存中...
            </div>
          )}
          {!saving && lastSaved && (
            <div className="flex items-center gap-1.5 text-xs text-text-secondary">
              <Save size={12} />
              已保存
            </div>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded hover:bg-bg-tertiary text-text-secondary hover:text-text-primary transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* PARA Category */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-secondary w-12">分区</span>
          <select
            value={paraCategory}
            onChange={(e) =>
              handleParaChange(e.target.value as ParaCategory)
            }
            className="text-sm bg-bg-secondary border border-border rounded px-2 py-1 text-text-primary outline-none focus:border-accent"
          >
            {PARA_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tags */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-start gap-3">
          <span className="text-xs text-text-secondary w-12 pt-2">标签</span>
          <div className="flex-1">
            <TagEditor tags={tags} onChange={handleTagsChange} />
          </div>
        </div>
      </div>

      {/* Content Editor */}
      <div className="flex-1 overflow-hidden px-4 py-3">
        <textarea
          value={content}
          onChange={(e) => handleContentChange(e.target.value)}
          className="w-full h-full bg-transparent text-sm text-text-primary leading-relaxed outline-none resize-none placeholder:text-text-secondary/50"
          placeholder="输入内容..."
        />
      </div>

      {/* Footer metadata */}
      <div className="px-4 py-2 border-t border-border flex items-center gap-4 text-xs text-text-secondary">
        <span className="flex items-center gap-1">
          <Clock size={10} />
          创建于{" "}
          {new Date(entry.created_at).toLocaleString("zh-CN", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
        {entry.entry_type !== "inbox" && (
          <span className="px-1.5 py-0.5 rounded bg-accent/20 text-accent">
            {entry.entry_type}
          </span>
        )}
      </div>
    </div>
  );
}
