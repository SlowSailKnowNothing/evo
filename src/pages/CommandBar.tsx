import { useState, useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createEntry } from "../lib/tauri-api";
import { captureAndClassify } from "../agents/capture-agent";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import type { LLMProvider } from "../lib/llm-client";

export function CommandBar() {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();

    const win = getCurrentWindow();
    const unlisten = win.onFocusChanged(({ payload: focused }) => {
      if (focused) {
        inputRef.current?.focus();
      } else {
        win.hide();
      }
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const handleSubmit = async () => {
    const text = value.trim();
    if (!text || submitting) return;

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const providers: LLMProvider[] = ["anthropic", "openai", "google"];
      const providerStatus = await Promise.all(
        providers.map(async (provider) => ({
          provider,
          hasKey: await invoke<boolean>("get_api_key_status", { provider }),
        })),
      );
      const availableProviders = providerStatus
        .filter((item) => item.hasKey)
        .map((item) => item.provider);

      if (availableProviders.length > 0) {
        const preferredProvider = localStorage.getItem(
          "evo:defaultProvider",
        ) as LLMProvider | null;
        const preferredModel = localStorage.getItem("evo:defaultModel");
        const provider =
          preferredProvider && availableProviders.includes(preferredProvider)
            ? preferredProvider
            : availableProviders[0];
        const modelId =
          provider === preferredProvider && preferredModel
            ? preferredModel
            : undefined;

        const input = await captureAndClassify(text, provider, modelId);
        await createEntry(input);
      } else {
        // No API key — store as raw inbox item
        await createEntry({ content: text, source: "command_bar" });
      }

      await emit("entries-changed");
      setValue("");
      await getCurrentWindow().hide();
    } catch {
      // Fallback: store unclassified
      try {
        await createEntry({ content: text, source: "command_bar" });
        await emit("entries-changed");
        setValue("");
        await getCurrentWindow().hide();
      } catch (e) {
        console.error("CommandBar save failed:", e);
        setErrorMsg("保存失败，请检查权限或稍后重试");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void handleSubmit();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !isComposing) {
      e.preventDefault();
      void handleSubmit();
    }
    if (e.key === "Escape") {
      getCurrentWindow().hide();
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="h-full flex items-center gap-3 px-4 bg-bg-secondary/95 backdrop-blur-sm rounded-xl border border-border"
    >
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => setIsComposing(true)}
        onCompositionEnd={() => setIsComposing(false)}
        placeholder="捕获想法、任务、事件..."
        className="flex-1 bg-transparent text-text-primary text-base outline-none placeholder:text-text-secondary/50"
        disabled={submitting}
      />
      {submitting && (
        <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      )}
      {!submitting && (
        <button
          type="submit"
          disabled={!value.trim()}
          className="text-xs px-3 py-1.5 rounded bg-accent text-white hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed"
        >
          保存
        </button>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
    </form>
  );
}
