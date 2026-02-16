import { invoke } from "@tauri-apps/api/core";
import type {
  Entry,
  CreateEntryInput,
  UpdateEntryInput,
  DailyFocusItem,
  VaultConfig,
  VaultFile,
} from "../types/entry";

// --- Entries ---

export async function createEntry(input: CreateEntryInput): Promise<Entry> {
  return invoke("create_entry", { input });
}

export async function getEntries(
  entryType?: string,
  archived?: boolean,
): Promise<Entry[]> {
  return invoke("get_entries", { entryType, archived });
}

export async function updateEntry(
  id: string,
  input: UpdateEntryInput,
): Promise<Entry> {
  return invoke("update_entry", { id, input });
}

export async function deleteEntry(id: string): Promise<void> {
  return invoke("delete_entry", { id });
}

// --- Daily Focus ---

export async function getDailyFocus(date: string): Promise<DailyFocusItem[]> {
  return invoke("get_daily_focus", { date });
}

export async function addToDailyFocus(
  entryId: string,
  date: string,
): Promise<DailyFocusItem> {
  return invoke("add_to_daily_focus", { entryId, date });
}

export async function setDailyFocusCompleted(
  id: string,
  completed: boolean,
): Promise<DailyFocusItem> {
  return invoke("set_daily_focus_completed", { id, completed });
}

export async function removeFromDailyFocus(id: string): Promise<void> {
  return invoke("remove_from_daily_focus", { id });
}

// --- Vault ---

export async function getVaultConfig(): Promise<VaultConfig | null> {
  return invoke("get_vault_config");
}

export async function setVaultPath(path: string): Promise<void> {
  return invoke("set_vault_path", { path });
}

export async function readVaultFile(path: string): Promise<VaultFile> {
  return invoke("read_vault_file_cmd", { path });
}

export async function writeVaultFile(
  path: string,
  content: string,
  frontmatter?: Record<string, unknown>,
): Promise<string> {
  return invoke("write_vault_file_cmd", { path, content, frontmatter });
}

export async function listVaultFiles(subdir?: string): Promise<string[]> {
  return invoke("list_vault_files_cmd", { subdir });
}

// --- Keychain ---

export async function setApiKey(provider: string, key: string): Promise<void> {
  return invoke("set_api_key", { provider, key });
}

export async function getApiKeyStatus(provider: string): Promise<boolean> {
  return invoke("get_api_key_status", { provider });
}

export async function deleteApiKey(provider: string): Promise<void> {
  return invoke("delete_api_key", { provider });
}

// --- Proxy ---

export async function getProxyPort(): Promise<number> {
  return invoke("get_proxy_port");
}
