import { invoke } from "@tauri-apps/api/core";
import { getModel, completeSimple } from "@mariozechner/pi-ai";
import type { Model, Api, AssistantMessage } from "@mariozechner/pi-ai";

export type LLMProvider = "anthropic" | "openai" | "google";

interface LLMConfig {
  provider: LLMProvider;
  modelId: string;
}

const DEFAULT_MODELS: Record<LLMProvider, string> = {
  anthropic: "claude-sonnet-4-20250514",
  openai: "gpt-4o-mini",
  google: "gemini-2.0-flash",
};

let cachedProxyPort: number | null = null;
let cachedProxyToken: string | null = null;

async function getProxyPort(): Promise<number> {
  if (cachedProxyPort) return cachedProxyPort;
  // Retry a few times since proxy starts async
  for (let i = 0; i < 10; i++) {
    try {
      cachedProxyPort = await invoke<number>("get_proxy_port");
      return cachedProxyPort;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("Proxy server not ready");
}

async function getProxyToken(): Promise<string> {
  if (cachedProxyToken) return cachedProxyToken;
  for (let i = 0; i < 10; i++) {
    try {
      cachedProxyToken = await invoke<string>("get_proxy_token");
      return cachedProxyToken;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("Proxy token not ready");
}

function getProxiedModel(
  provider: LLMProvider,
  modelId: string,
  proxyPort: number,
  proxyToken: string,
): Model<Api> {
  // Cast needed: getModel has strict generics per-provider, but we dispatch dynamically
  const model = (getModel as (p: string, m: string) => Model<Api>)(
    provider,
    modelId,
  );

  // Rewrite baseUrl to go through our local proxy
  const encodedUrl = encodeURIComponent(model.baseUrl);
  const proxyBase = `http://127.0.0.1:${proxyPort}/proxy?provider=${provider}&url=${encodedUrl}`;

  return {
    ...model,
    baseUrl: proxyBase,
    headers: {
      ...model.headers,
      "x-proxy-token": proxyToken,
    },
  } as Model<Api>;
}

const LLM_TIMEOUT_MS = 30_000;

export async function llmComplete(
  config: LLMConfig,
  systemPrompt: string,
  userMessage: string,
): Promise<AssistantMessage> {
  const [port, token] = await Promise.all([getProxyPort(), getProxyToken()]);
  const model = getProxiedModel(config.provider, config.modelId, port, token);

  const completion = completeSimple(model, {
    systemPrompt,
    messages: [
      {
        role: "user",
        content: userMessage,
        timestamp: Date.now(),
      },
    ],
  });

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error("LLM request timed out")),
      LLM_TIMEOUT_MS,
    ),
  );

  return Promise.race([completion, timeout]);
}

export function getDefaultConfig(): LLMConfig {
  return {
    provider: "anthropic",
    modelId: DEFAULT_MODELS.anthropic,
  };
}

export function createConfig(
  provider: LLMProvider,
  modelId?: string,
): LLMConfig {
  return {
    provider,
    modelId: modelId ?? DEFAULT_MODELS[provider],
  };
}

export { DEFAULT_MODELS };
