import { create } from "zustand";
import type { ParaCategory } from "../types/entry";

type SectionKey = Exclude<ParaCategory, "archive">;

interface SectionState {
  inbox: boolean;
  projects: boolean;
  areas: boolean;
  resources: boolean;
}

interface UiStore {
  collapsedSections: SectionState;
  sidebarWidth: number;
  toggleSection: (section: SectionKey) => void;
  setSidebarWidth: (width: number) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  collapsedSections: {
    inbox: false,
    projects: false,
    areas: false,
    resources: false,
  },
  sidebarWidth: 600,
  toggleSection: (section) =>
    set((state) => ({
      collapsedSections: {
        ...state.collapsedSections,
        [section]: !state.collapsedSections[section],
      },
    })),
  setSidebarWidth: (width) => set({ sidebarWidth: width }),
}));
