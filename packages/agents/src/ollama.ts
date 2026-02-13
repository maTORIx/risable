import type { AgentRole } from "@risable/core";

export type ModelProfile = {
  primary: string;
  fallbacks: string[];
};

export type GenerateResult = {
  text: string;
  model: string;
  usedFallback: boolean;
};

const DEFAULT_MODEL_PROFILES: Record<AgentRole, ModelProfile> = {
  commander: {
    primary: "qwen2.5-coder:32b",
    fallbacks: ["qwen2.5-coder:14b", "llama3.1:8b"]
  },
  executor: {
    primary: "qwen2.5-coder:14b",
    fallbacks: ["llama3.1:8b"]
  },
  supervisor: {
    primary: "qwen2.5-coder:14b",
    fallbacks: ["llama3.1:8b"]
  }
};

export class OllamaClient {
  constructor(
    private readonly baseUrl = process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434",
    private readonly profiles: Record<AgentRole, ModelProfile> = DEFAULT_MODEL_PROFILES
  ) {}

  async generate(role: AgentRole, prompt: string): Promise<GenerateResult> {
    const profile = this.profiles[role];
    const candidates = [profile.primary, ...profile.fallbacks];

    for (let i = 0; i < candidates.length; i += 1) {
      const model = candidates[i];
      try {
        const res = await fetch(`${this.baseUrl}/api/generate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model,
            prompt,
            stream: false,
            options: {
              temperature: role === "supervisor" ? 0.1 : 0.4,
              top_p: 0.9
            }
          }),
          signal: AbortSignal.timeout(90_000)
        });
        if (!res.ok) {
          throw new Error(`ollama status=${res.status}`);
        }
        const payload = (await res.json()) as { response?: string };
        return {
          text: payload.response ?? "",
          model,
          usedFallback: i > 0
        };
      } catch {
        continue;
      }
    }

    // Keep the system moving even when Ollama is temporarily unavailable.
    return {
      text: [
        "- Audit current failing flows and prioritize P0 fixes",
        "- Improve task scheduler conflict handling",
        "- Expand regression tests around persistence and API"
      ].join("\n"),
      model: "fallback:static",
      usedFallback: true
    };
  }
}
