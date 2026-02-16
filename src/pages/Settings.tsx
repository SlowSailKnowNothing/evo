import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Key, Check, X, ChevronLeft } from "lucide-react";
import type { LLMProvider } from "../lib/llm-client";
import { DEFAULT_MODELS } from "../lib/llm-client";

const PROVIDERS: { id: LLMProvider; label: string }[] = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
  { id: "google", label: "Gemini" },
];

const MODEL_OPTIONS: Record<LLMProvider, string[]> = {
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-35-20241022"],
  openai: ["gpt-4o-mini", "gpt-4o"],
  google: ["gemini-2.0-flash", "gemini-2.0-pro"],
};

interface SettingsProps {
  onBack: () => void;
}

export function Settings({ onBack }: SettingsProps) {
  const [keyStatus, setKeyStatus] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [vaultPath, setVaultPath] = useState("");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [defaultProvider, setDefaultProvider] = useState<LLMProvider>(
    () =>
      (localStorage.getItem("evo:defaultProvider") as LLMProvider) ||
      "anthropic",
  );
  const [defaultModel, setDefaultModel] = useState<string>(
    () => localStorage.getItem("evo:defaultModel") || DEFAULT_MODELS.anthropic,
  );

  useEffect(() => {
    PROVIDERS.forEach(({ id }) => {
      invoke<boolean>("get_api_key_status", { provider: id }).then((has) =>
        setKeyStatus((prev) => ({ ...prev, [id]: has })),
      );
    });
    invoke<{ vault_path: string } | null>("get_vault_config").then((config) => {
      if (config) setVaultPath(config.vault_path);
    });
  }, []);

  const showMsg = (msg: string) => {
    setSaveMsg(msg);
    setTimeout(() => setSaveMsg(null), 2000);
  };

  const saveKey = async (provider: string) => {
    if (!keyInput.trim()) return;
    try {
      await invoke("set_api_key", { provider, key: keyInput.trim() });
      setKeyStatus((prev) => ({ ...prev, [provider]: true }));
      setEditing(null);
      setKeyInput("");
      showMsg("API Key 已保存");
    } catch {
      showMsg("保存失败");
    }
  };

  const deleteKey = async (provider: string) => {
    try {
      await invoke("delete_api_key", { provider });
      setKeyStatus((prev) => ({ ...prev, [provider]: false }));
      showMsg("API Key 已删除");
    } catch {
      showMsg("删除失败");
    }
  };

  const saveVaultPath = async () => {
    if (!vaultPath.trim()) return;
    try {
      await invoke("set_vault_path", { path: vaultPath.trim() });
      showMsg("Vault 路径已保存");
    } catch {
      showMsg("路径保存失败");
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 relative">
      {saveMsg && (
        <div className="absolute top-4 right-4 px-3 py-1.5 rounded-lg bg-accent/20 text-accent text-xs animate-pulse">
          {saveMsg}
        </div>
      )}
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-text-secondary hover:text-text-primary mb-6 text-sm"
      >
        <ChevronLeft size={16} />
        返回
      </button>

      <h2 className="text-lg font-semibold mb-6">设置</h2>

      {/* API Keys */}
      <section className="mb-8">
        <h3 className="text-sm font-medium text-text-secondary mb-3">
          API Keys
        </h3>
        <div className="space-y-3">
          {PROVIDERS.map(({ id, label }) => (
            <div
              key={id}
              className="flex items-center gap-3 p-3 rounded-lg bg-bg-secondary"
            >
              <Key size={16} className="text-text-secondary shrink-0" />
              <span className="text-sm flex-1">{label}</span>
              <span className="text-xs text-text-secondary">
                {DEFAULT_MODELS[id]}
              </span>

              {keyStatus[id] ? (
                <div className="flex items-center gap-2">
                  <Check size={14} className="text-green-500" />
                  <button
                    onClick={() => deleteKey(id)}
                    className="text-xs text-red-400 hover:text-red-300"
                  >
                    删除
                  </button>
                </div>
              ) : editing === id ? (
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && saveKey(id)}
                    placeholder="sk-..."
                    className="bg-bg-tertiary text-sm px-2 py-1 rounded border border-border outline-none w-48"
                    autoFocus
                  />
                  <button
                    onClick={() => saveKey(id)}
                    className="text-xs text-accent hover:text-accent-hover"
                  >
                    保存
                  </button>
                  <button
                    onClick={() => {
                      setEditing(null);
                      setKeyInput("");
                    }}
                  >
                    <X size={14} className="text-text-secondary" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setEditing(id)}
                  className="text-xs text-accent hover:text-accent-hover"
                >
                  配置
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Default Model */}
      <section className="mb-8">
        <h3 className="text-sm font-medium text-text-secondary mb-3">
          默认模型
        </h3>
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-bg-secondary">
            <span className="text-sm shrink-0">Provider</span>
            <select
              value={defaultProvider}
              onChange={(e) => {
                const provider = e.target.value as LLMProvider;
                setDefaultProvider(provider);
                const model = DEFAULT_MODELS[provider];
                setDefaultModel(model);
                localStorage.setItem("evo:defaultProvider", provider);
                localStorage.setItem("evo:defaultModel", model);
                showMsg("默认模型已更新");
              }}
              className="flex-1 bg-bg-tertiary text-sm px-2 py-1 rounded border border-border outline-none"
            >
              {PROVIDERS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-bg-secondary">
            <span className="text-sm shrink-0">Model</span>
            <select
              value={defaultModel}
              onChange={(e) => {
                setDefaultModel(e.target.value);
                localStorage.setItem("evo:defaultModel", e.target.value);
                showMsg("默认模型已更新");
              }}
              className="flex-1 bg-bg-tertiary text-sm px-2 py-1 rounded border border-border outline-none"
            >
              {MODEL_OPTIONS[defaultProvider].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Vault Path */}
      <section>
        <h3 className="text-sm font-medium text-text-secondary mb-3">
          Vault 路径
        </h3>
        <div className="flex items-center gap-3 p-3 rounded-lg bg-bg-secondary">
          <input
            value={vaultPath}
            onChange={(e) => setVaultPath(e.target.value)}
            placeholder="~/Evo/vault"
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button
            onClick={saveVaultPath}
            className="text-xs px-3 py-1 rounded bg-accent text-white hover:bg-accent-hover"
          >
            保存
          </button>
        </div>
      </section>
    </div>
  );
}
