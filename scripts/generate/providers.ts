/**
 * Where generated content comes from.
 *
 * Two providers, same interface:
 *
 *  - **anthropic** — Claude via the Batch API. Highest quality, half price, but metered
 *    and needs credentials.
 *  - **ollama** — a local model over the network. Free and unlimited, so the bank can be
 *    regenerated as often as you like, at the cost of needing a much stricter validator.
 *
 * Measured on qwen3:4b: ~1.5 seconds per generated item, ~77% of which survive the
 * validator. A 2,500-item bank is therefore about 80 minutes single-threaded and closer
 * to half an hour with a few requests in flight — and it costs nothing, so the bank can
 * be thrown away and regenerated whenever the prompt improves.
 */

import Anthropic from "@anthropic-ai/sdk";
import { setTimeout as sleep } from "node:timers/promises";

export type ProviderName = "anthropic" | "ollama";

export interface GenerateRequest {
  /** Correlates the response. Results may arrive in any order. */
  customId: string;
  system: string;
  prompt: string;
  /** JSON schema the response must conform to. */
  schema: unknown;
  maxTokens?: number;
}

export interface GenerateOutcome {
  customId: string;
  /** Raw JSON text, or null when the request failed. */
  text: string | null;
  error: string | null;
}

export interface Provider {
  name: ProviderName;
  /** Human-readable, for the run log. */
  describe(): string;
  run(requests: GenerateRequest[], label: string): Promise<GenerateOutcome[]>;
}

// ---- Anthropic ---------------------------------------------------------------------------

export const ANTHROPIC_MODEL = "claude-opus-5";

export function anthropicProvider(model = ANTHROPIC_MODEL): Provider {
  const client = new Anthropic();

  return {
    name: "anthropic",
    describe: () => `Anthropic ${model} (Batch API)`,

    async run(requests, label) {
      if (requests.length === 0) return [];

      const batch = await client.messages.batches.create({
        requests: requests.map((r) => ({
          custom_id: r.customId,
          params: {
            model,
            max_tokens: r.maxTokens ?? 16000,
            system: r.system,
            thinking: { type: "adaptive" },
            output_config: { format: { type: "json_schema", schema: r.schema } },
            messages: [{ role: "user", content: r.prompt }],
          } as never,
        })),
      });
      console.log(`[${label}] batch ${batch.id}: ${requests.length} requests`);

      for (;;) {
        const status = await client.messages.batches.retrieve(batch.id);
        if (status.processing_status === "ended") break;
        const c = status.request_counts;
        console.log(`[${label}] ${c.succeeded + c.errored}/${requests.length}`);
        await sleep(20_000);
      }

      const outcomes: GenerateOutcome[] = [];
      for await (const result of await client.messages.batches.results(batch.id)) {
        if (result.result.type !== "succeeded") {
          outcomes.push({ customId: result.custom_id, text: null, error: result.result.type });
          continue;
        }
        const message = result.result.message;
        if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
          outcomes.push({ customId: result.custom_id, text: null, error: message.stop_reason });
          continue;
        }
        outcomes.push({
          customId: result.custom_id,
          text: message.content
            .filter((b): b is Anthropic.TextBlock => b.type === "text")
            .map((b) => b.text)
            .join(""),
          error: null,
        });
      }
      return outcomes;
    },
  };
}

// ---- Ollama -------------------------------------------------------------------------------

export const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://192.168.8.160:11434";
/**
 * qwen3:4b, chosen by measurement rather than by size (scripts/generate/bench.ts).
 *
 * Against the alternatives on this box, warmed up, over 30 items each:
 *   qwen3:4b      1.5 s/item, 77% usable   <- 3.4x the usable-items-per-second
 *   gemma4:8b     2.4 s/item, 37% usable   (fails mostly by writing statements, not questions)
 *   gpt-oss:20b   ~5 s/item, and cannot be asked to skip its reasoning pass
 *
 * The lesson generalises: for constrained item-writing the job is instruction-following
 * under a schema, not knowledge — so a small non-reasoning model beats a large reasoning
 * one on both axes at once.
 */
export const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "qwen3:4b";

/**
 * A DIFFERENT model judges than writes, because they are different jobs.
 *
 * Writing an item under a JSON schema is constrained generation — a 4B model does it
 * well and fast. Judging one means holding a question, four answers and four explanations
 * side by side and reasoning about which describes which; that is harder, and the small
 * model is measurably worse at it.
 *
 * Calibrated against the hand-authored fixtures, which are known good, so a rejection
 * there IS a false positive (scripts/generate/calibrate-judge.ts):
 *   gemma4:8b   100% kept   <- judge
 *   qwen3:4b     90% kept
 *   gpt-oss:20b   0%        (returns nothing under a schema)
 *
 * Judging is also cheap — short outputs, ~0.65s each — so the slower model costs little.
 */
export const OLLAMA_JUDGE_MODEL = process.env.OLLAMA_JUDGE_MODEL ?? "gemma4:latest";

/**
 * Scenes are written by a different model again, for the same reason judging is.
 *
 * qwen3:4b writes good multiple-choice items and hollow scenes: structurally valid, with
 * two or three equally defensible actions and no evidence to choose between them. Its first
 * output offered "follow the footprints" against "look for footprints near the bend" — both
 * reasonable, neither implied. gemma4 on the same skill produced a foot-wide trough swept
 * in the dust and an action that follows from it.
 *
 * gpt-oss:20b returned nothing usable at all.
 */
export const OLLAMA_SCENE_MODEL = process.env.OLLAMA_SCENE_MODEL ?? "gemma4:latest";

/** How many requests to keep in flight. Local models queue, so more is not faster. */
const OLLAMA_CONCURRENCY = Number(process.env.OLLAMA_CONCURRENCY ?? 3);

export function ollamaProvider(
  model = OLLAMA_MODEL,
  host = OLLAMA_HOST,
): Provider {
  return {
    name: "ollama",
    describe: () => `Ollama ${model} at ${host} (${OLLAMA_CONCURRENCY} in flight)`,

    async run(requests, label) {
      const outcomes: GenerateOutcome[] = [];
      let index = 0;
      let done = 0;
      const started = Date.now();

      async function worker() {
        for (;;) {
          const i = index++;
          if (i >= requests.length) return;
          const req = requests[i];

          try {
            const res = await fetch(`${host}/api/chat`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                model,
                stream: false,
                // Ollama constrains decoding to the schema, so malformed JSON is
                // mechanically impossible regardless of how small the model is. What
                // varies between models is whether the CONTENT follows the format rules.
                format: req.schema,
                // No chain of thought: writing a vocabulary question does not need one,
                // and on a reasoning model it is most of the wall-clock.
                think: false,
                options: { temperature: 0.8, num_ctx: 8192 },
                messages: [
                  { role: "system", content: req.system },
                  { role: "user", content: req.prompt },
                ],
              }),
            });

            if (!res.ok) {
              outcomes.push({ customId: req.customId, text: null, error: `http ${res.status}` });
            } else {
              const json = await res.json();
              outcomes.push({
                customId: req.customId,
                text: json?.message?.content ?? null,
                error: json?.message?.content ? null : "empty response",
              });
            }
          } catch (err) {
            outcomes.push({
              customId: req.customId,
              text: null,
              error: err instanceof Error ? err.message : String(err),
            });
          }

          done++;
          if (done % 5 === 0 || done === requests.length) {
            const rate = done / ((Date.now() - started) / 1000);
            const left = Math.round((requests.length - done) / Math.max(rate, 0.001));
            console.log(
              `[${label}] ${done}/${requests.length}` +
                (done < requests.length ? `  ~${Math.ceil(left / 60)} min left` : ""),
            );
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(OLLAMA_CONCURRENCY, requests.length) }, worker),
      );
      return outcomes;
    },
  };
}

export function providerFor(
  name: string,
  role: "generate" | "judge" | "scene" = "generate",
): Provider {
  if (name === "ollama") {
    return ollamaProvider(
      role === "judge" ? OLLAMA_JUDGE_MODEL
        : role === "scene" ? OLLAMA_SCENE_MODEL
          : OLLAMA_MODEL,
    );
  }
  if (name === "anthropic") return anthropicProvider();
  throw new Error(`unknown provider "${name}" — use "ollama" or "anthropic"`);
}

export async function checkOllama(...required: string[]): Promise<void> {
  const wanted = required.length > 0 ? required : [OLLAMA_MODEL];
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: AbortSignal.timeout(5000) });
    const { models } = (await res.json()) as { models: Array<{ name: string }> };
    const missing = wanted.filter((w) => !models.some((m) => m.name === w));

    if (missing.length > 0) {
      console.error(`Not found at ${OLLAMA_HOST}: ${missing.join(", ")}`);
      console.error(`Available: ${models.map((m) => m.name).join(", ")}`);
      console.error(`Pull with: ollama pull ${missing[0]}`);
      process.exit(1);
    }
  } catch {
    console.error(`Cannot reach Ollama at ${OLLAMA_HOST}. Is it running and on this network?`);
    process.exit(1);
  }
}
