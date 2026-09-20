/**
 * Shared Claude client and batch helpers.
 *
 * Everything goes through the Batch API: content generation is the definition of a
 * non-latency-sensitive workload, and it's half price. A full bank run is a few thousand
 * requests, which would otherwise mean hand-rolling rate-limit backoff.
 */

import Anthropic from "@anthropic-ai/sdk";
import { setTimeout as sleep } from "node:timers/promises";

export const MODEL = "claude-opus-5";

export const client = new Anthropic();

export interface BatchRequest {
  custom_id: string;
  params: Anthropic.Messages.MessageCreateParamsNonStreaming;
}

export interface BatchOutcome<T> {
  customId: string;
  value: T | null;
  error: string | null;
}

/**
 * Submit a batch, poll until it ends, and return results keyed by custom_id.
 *
 * Results come back in arbitrary order — keying by position instead of custom_id is the
 * classic way to silently scramble a whole generation run.
 */
export async function runBatch<T>(
  requests: BatchRequest[],
  parse: (text: string, customId: string) => T,
  opts: { pollMs?: number; label?: string } = {},
): Promise<BatchOutcome<T>[]> {
  const { pollMs = 20_000, label = "batch" } = opts;

  if (requests.length === 0) return [];

  const batch = await client.messages.batches.create({ requests });
  console.log(`[${label}] submitted ${requests.length} requests as ${batch.id}`);

  for (;;) {
    const status = await client.messages.batches.retrieve(batch.id);
    if (status.processing_status === "ended") break;

    const c = status.request_counts;
    console.log(
      `[${label}] ${status.processing_status} — done ${c.succeeded + c.errored}/${requests.length}`,
    );
    await sleep(pollMs);
  }

  const outcomes: BatchOutcome<T>[] = [];

  for await (const result of await client.messages.batches.results(batch.id)) {
    const customId = result.custom_id;

    if (result.result.type !== "succeeded") {
      outcomes.push({
        customId,
        value: null,
        error: `${result.result.type}: ${JSON.stringify(result.result).slice(0, 200)}`,
      });
      continue;
    }

    const message = result.result.message;

    // Safety classifiers can decline with HTTP 200 — check before reading content.
    if (message.stop_reason === "refusal") {
      outcomes.push({ customId, value: null, error: "refused by safety classifier" });
      continue;
    }
    if (message.stop_reason === "max_tokens") {
      outcomes.push({ customId, value: null, error: "truncated at max_tokens" });
      continue;
    }

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");

    try {
      outcomes.push({ customId, value: parse(text, customId), error: null });
    } catch (err) {
      outcomes.push({
        customId,
        value: null,
        error: `parse failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  const ok = outcomes.filter((o) => o.value !== null).length;
  console.log(`[${label}] ${ok}/${outcomes.length} usable`);
  return outcomes;
}

export function requireApiKey(): void {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.error(
      "No Anthropic credentials found.\n" +
        "  export ANTHROPIC_API_KEY=sk-ant-...   (or run `ant auth login`)",
    );
    process.exit(1);
  }
}
