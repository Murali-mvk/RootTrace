import "dotenv/config";

export type OpenRouterMessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export interface OpenRouterMessage {
  role: "system" | "user" | "assistant";
  content: OpenRouterMessageContent;
}

export class OpenRouterError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "OPENROUTER_ERROR") {
    super(message);
    this.name = "OpenRouterError";
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_FREE_MODEL = "google/gemma-4-31b-it:free";
const FALLBACK_FREE_MODELS = [
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3.5-lightning:free",
  "baidu/ernie-5.5-flash-preview:free",
];

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

function getApiKey(): string {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    throw new OpenRouterError(
      "OPENROUTER_API_KEY is missing from backend environment configuration.",
      503,
      "MISSING_API_KEY"
    );
  }
  return key;
}

export function getConfiguredFreeModel(): string {
  const configured = process.env.OPENROUTER_MODEL?.trim();
  if (!configured) {
    return DEFAULT_FREE_MODEL;
  }
  if (!configured.endsWith(":free")) {
    throw new OpenRouterError(
      `Configured OPENROUTER_MODEL (${configured}) is not a free model. Only models ending in ':free' are permitted.`,
      400,
      "PAID_MODEL_DISALLOWED"
    );
  }
  return configured;
}

export async function listAvailableFreeModels(): Promise<
  Array<{ id: string; name: string; context_length?: number }>
> {
  const apiKey = getApiKey();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${OPENROUTER_BASE_URL}/models`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": process.env.FRONTEND_URL || "http://localhost:5173",
        "X-Title": "RootTrace",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new OpenRouterError(
        `Failed to fetch OpenRouter models (HTTP ${response.status}).`,
        response.status,
        "MODELS_FETCH_FAILED"
      );
    }

    const payload = (await response.json()) as {
      data?: Array<{ id?: string; name?: string; context_length?: number }>;
    };

    return (payload.data ?? [])
      .filter((m) => typeof m.id === "string" && m.id.endsWith(":free"))
      .map((m) => ({
        id: m.id as string,
        name: m.name || (m.id as string),
        context_length: m.context_length,
      }));
  } catch (error) {
    if (error instanceof OpenRouterError) throw error;
    throw new OpenRouterError(
      error instanceof Error && error.name === "AbortError"
        ? "Timed out while querying available OpenRouter free models."
        : "Unable to reach OpenRouter models API.",
      504,
      "OPENROUTER_UNREACHABLE"
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function callSingleModel(
  model: string,
  messages: OpenRouterMessage[],
  options: { temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<{ content: string; model: string }> {
  const apiKey = getApiKey();
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 45000
  );

  try {
    const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.FRONTEND_URL || "http://localhost:5173",
        "X-Title": "RootTrace",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 2200,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = "";
      try {
        const errJson = (await response.json()) as {
          error?: { message?: string };
        };
        detail = errJson.error?.message || "";
      } catch {
        detail = await response.text().catch(() => "");
      }

      if (response.status === 429) {
        throw new OpenRouterError(
          detail || "OpenRouter free model rate limit reached. Please retry shortly.",
          429,
          "RATE_LIMITED"
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new OpenRouterError(
          detail || "OpenRouter API key is invalid or unauthorized.",
          response.status,
          "UNAUTHORIZED"
        );
      }

      throw new OpenRouterError(
        detail || `OpenRouter request failed with status ${response.status}.`,
        response.status,
        "MODEL_UNAVAILABLE"
      );
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{
        message?: { content?: string | null };
      }>;
    };

    const content = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!content) {
      throw new OpenRouterError(
        "OpenRouter returned an empty response.",
        502,
        "EMPTY_RESPONSE"
      );
    }

    return {
      content,
      model: data.model || model,
    };
  } catch (error) {
    if (error instanceof OpenRouterError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new OpenRouterError(
        "OpenRouter AI request timed out. Please try again.",
        504,
        "TIMEOUT"
      );
    }
    throw new OpenRouterError(
      error instanceof Error ? error.message : "OpenRouter request failed.",
      502,
      "NETWORK_ERROR"
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateChatCompletion(
  messages: OpenRouterMessage[],
  options: {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    allowFreeFallback?: boolean;
  } = {}
): Promise<{ content: string; model: string }> {
  const primaryModel = getConfiguredFreeModel();

  try {
    return await callSingleModel(primaryModel, messages, options);
  } catch (error) {
    if (
      !(error instanceof OpenRouterError) ||
      error.code === "MISSING_API_KEY" ||
      error.code === "PAID_MODEL_DISALLOWED" ||
      error.code === "UNAUTHORIZED"
    ) {
      throw error;
    }

    // Only retry with another verified :free model if the primary :free model is unavailable/rate-limited
    if (options.allowFreeFallback === false) {
      throw error;
    }

    let availableFreeIds: string[] = [];
    try {
      const models = await listAvailableFreeModels();
      availableFreeIds = models.map((m) => m.id);
    } catch {
      availableFreeIds = FALLBACK_FREE_MODELS;
    }

    const candidates = FALLBACK_FREE_MODELS.filter(
      (id) => id !== primaryModel && id.endsWith(":free") && availableFreeIds.includes(id)
    ).slice(0, 2);

    for (const candidate of candidates) {
      try {
        return await callSingleModel(candidate, messages, options);
      } catch {
        // try next free candidate
      }
    }

    throw error;
  }
}

