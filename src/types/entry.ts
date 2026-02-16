export type ParaCategory =
  | "inbox"
  | "projects"
  | "areas"
  | "resources"
  | "archive";

export interface Entry {
  id: string;
  content: string;
  entry_type: string;
  tags: string[];
  mental_model: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  archived: boolean;
  para_category: ParaCategory;
  vault_relative_path: string | null;
}

export interface CreateEntryInput {
  content: string;
  entry_type?: string;
  tags?: string[];
  mental_model?: string;
  source?: string;
  para_category?: ParaCategory;
}

export interface UpdateEntryInput {
  content?: string;
  entry_type?: string;
  tags?: string[];
  mental_model?: string;
  archived?: boolean;
  para_category?: ParaCategory;
}

export interface DailyFocusItem {
  id: string;
  entry_id: string;
  date: string;
  sort_order: number;
  completed: boolean;
}

export interface VaultConfig {
  vault_path: string;
}

export interface VaultFile {
  path: string;
  name: string;
  content: string;
  frontmatter: Record<string, unknown> | null;
}
