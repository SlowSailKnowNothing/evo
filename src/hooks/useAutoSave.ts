import { useEffect, useRef, useState } from "react";
import { useEntryStore } from "../stores/entryStore";
import type { UpdateEntryInput } from "../types/entry";

export function useAutoSave(
  entryId: string,
  getInput: () => UpdateEntryInput,
  delayMs: number = 800,
) {
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editEntry = useEntryStore((s) => s.editEntry);

  const trigger = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(async () => {
      setSaving(true);
      try {
        await editEntry(entryId, getInput());
        setLastSaved(new Date());
      } catch {
        // error handled by store
      } finally {
        setSaving(false);
      }
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { saving, lastSaved, trigger };
}
