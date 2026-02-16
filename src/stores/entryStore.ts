import { create } from "zustand";
import type {
  Entry,
  CreateEntryInput,
  UpdateEntryInput,
  ParaCategory,
} from "../types/entry";
import * as api from "../lib/tauri-api";

type EntriesByPara = Record<ParaCategory, Entry[]>;

interface EntryStore {
  entries: Entry[];
  entriesByPara: EntriesByPara;
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  fetchEntries: (entryType?: string) => Promise<void>;
  addEntry: (input: CreateEntryInput) => Promise<Entry>;
  editEntry: (id: string, input: UpdateEntryInput) => Promise<void>;
  removeEntry: (id: string) => Promise<void>;
  setSelected: (id: string | null) => void;
  clearError: () => void;
}

function groupByPara(entries: Entry[]): EntriesByPara {
  const groups: EntriesByPara = {
    inbox: [],
    projects: [],
    areas: [],
    resources: [],
    archive: [],
  };
  for (const entry of entries) {
    const cat = entry.para_category ?? "inbox";
    if (cat in groups) {
      groups[cat as ParaCategory].push(entry);
    } else {
      groups.inbox.push(entry);
    }
  }
  return groups;
}

const emptyPara: EntriesByPara = {
  inbox: [],
  projects: [],
  areas: [],
  resources: [],
  archive: [],
};

export const useEntryStore = create<EntryStore>((set) => ({
  entries: [],
  entriesByPara: emptyPara,
  loading: false,
  error: null,
  selectedId: null,

  fetchEntries: async (entryType) => {
    set({ loading: true, error: null });
    try {
      const entries = await api.getEntries(entryType, false);
      set({ entries, entriesByPara: groupByPara(entries), loading: false });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : "加载失败",
      });
    }
  },

  addEntry: async (input) => {
    try {
      const entry = await api.createEntry(input);
      set((state) => {
        const newEntries = [entry, ...state.entries];
        return {
          entries: newEntries,
          entriesByPara: groupByPara(newEntries),
          error: null,
        };
      });
      return entry;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "创建失败" });
      throw e;
    }
  },

  editEntry: async (id, input) => {
    try {
      const updated = await api.updateEntry(id, input);
      set((state) => {
        const newEntries = state.entries.map((e) =>
          e.id === id ? updated : e,
        );
        return {
          entries: newEntries,
          entriesByPara: groupByPara(newEntries),
          error: null,
        };
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "更新失败" });
      throw e;
    }
  },

  removeEntry: async (id) => {
    try {
      await api.deleteEntry(id);
      set((state) => {
        const newEntries = state.entries.filter((e) => e.id !== id);
        return {
          entries: newEntries,
          entriesByPara: groupByPara(newEntries),
          selectedId: state.selectedId === id ? null : state.selectedId,
          error: null,
        };
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "删除失败" });
      throw e;
    }
  },

  setSelected: (id) => set({ selectedId: id }),
  clearError: () => set({ error: null }),
}));
