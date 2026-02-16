import { useCallback, useEffect, useState } from "react";
import {
  getDailyFocus,
  removeFromDailyFocus,
  setDailyFocusCompleted,
} from "../../lib/tauri-api";
import { useEntryStore } from "../../stores/entryStore";
import type { DailyFocusItem } from "../../types/entry";
import { CheckCircle, Circle, X } from "lucide-react";
import { listen } from "@tauri-apps/api/event";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function TodaysFocus() {
  const [items, setItems] = useState<DailyFocusItem[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { entries } = useEntryStore();

  const loadItems = useCallback(() => {
    getDailyFocus(todayStr())
      .then(setItems)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    const unlisten = listen("daily-focus-changed", () => {
      loadItems();
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [loadItems]);

  const handleToggleCompleted = async (item: DailyFocusItem) => {
    if (updatingId) return;
    setUpdatingId(item.id);
    try {
      const updated = await setDailyFocusCompleted(item.id, !item.completed);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRemove = async (item: DailyFocusItem) => {
    if (updatingId) return;
    setUpdatingId(item.id);
    try {
      await removeFromDailyFocus(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
    } finally {
      setUpdatingId(null);
    }
  };

  if (items.length === 0) {
    return (
      <div className="text-text-secondary text-sm">
        今日聚焦为空。在 Inbox 中选择条目添加到这里。
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item) => {
        const entry = entries.find((e) => e.id === item.entry_id);
        return (
          <div
            key={item.id}
            className="flex items-center gap-3 p-3 rounded-lg bg-bg-secondary"
          >
            <button
              onClick={() => {
                void handleToggleCompleted(item);
              }}
              disabled={updatingId === item.id}
              className="shrink-0 disabled:opacity-50"
            >
              {item.completed ? (
                <CheckCircle size={18} className="text-green-500" />
              ) : (
                <Circle size={18} className="text-text-secondary" />
              )}
            </button>
            <span className="text-sm text-text-primary">
              {entry?.content ?? "..."}
            </span>
            <button
              onClick={() => {
                void handleRemove(item);
              }}
              disabled={updatingId === item.id}
              className="ml-auto text-text-secondary hover:text-text-primary disabled:opacity-50"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
