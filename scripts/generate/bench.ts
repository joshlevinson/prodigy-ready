/**
 * Compare local models on the job this project actually needs: writing reading items.
 *
 * Model choice here is an empirical question, not a taste one — the validator already
 * produces an objective pass rate, so the right way to pick is to run the same prompt
 * through each candidate and look at quality AND speed together.
 *
 *   npx tsx scripts/generate/bench.ts
 *   npx tsx scripts/generate/bench.ts --models qwen3:4b,gemma4:latest --items 4
 */

import { z } from "zod";
import { SYSTEM_PROMPT, buildItemPrompt } from "./prompts";
import { SKILL_BY_CODE } from "../../src/content/skills";
import { Mcq4Schema } from "../../src/content/itemSchema";
import { checkItem, sanitizeItem, positionHistogram } from "./checks";
import { OLLAMA_HOST } from "./providers";
import { topicFor } from "./topics";
import { parseArgs } from "./args";

const OUTPUT_SCHEMA = {
  type: "object",
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        required: ["type", "stem", "options", "correctIndex", "teach", "rationales", "hintEliminates"],
        properties: {
          type: { type: "string", enum: ["mcq4"] },
          stem: { type: "string" },
          options: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
          correctIndex: { type: "integer", minimum: 0, maximum: 3 },
          teach: { type: "string" },
          rationales: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
          hintEliminates: { type: "integer", minimum: 0, maximum: 3 },
        },
      },
    },
  },
};

const ResponseSchema = z.object({ items: z.array(Mcq4Schema) });

interface Result {
  model: string;
  /** Whether the model produced a reasoning trace — the main driver of wall-clock here. */
  thought: boolean;
  seconds: number;
  requested: number;
  parsed: number;
  clean: number;
  failures: Map<string, number>;
  positions: number[];
  sample: string | null;
  error?: string;
}

async function benchmark(model: string, itemsPerRequest: number, rounds: number): Promise<Result> {
  const failures = new Map<string, number>();
  const items: z.infer<typeof Mcq4Schema>[] = [];
  let parsed = 0;
  let clean = 0;
  let thought = false;
  const started = Date.now();

  for (let round = 0; round < rounds; round++) {
    const skill = SKILL_BY_CODE.get(round % 2 === 0 ? "vocab.context-clues" : "gram.confused-words")!;
    const prompt = buildItemPrompt({
      skill, band: 4, count: itemsPerRequest, topic: topicFor(round * 7), avoidStems: [],
    });

    /**
     * Writing a vocabulary question does not need a chain of thought, and on a reasoning
     * model the thinking pass is most of the wall-clock — so ask for it off. Some models
     * reject the flag outright (gpt-oss returns an empty body), so fall back rather than
     * scoring them as a failure for a request shape they never claimed to support.
     */
    const ask = async (noThink: boolean) =>
      fetch(`${OLLAMA_HOST}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model, stream: false, format: OUTPUT_SCHEMA,
          ...(noThink ? { think: false } : {}),
          options: { temperature: 0.8, num_ctx: 8192 },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(300_000),
      });

    try {
      let res = await ask(true);
      let body = res.ok ? await res.text() : "";
      if (!res.ok || body.trim() === "") {
        res = await ask(false);
        body = res.ok ? await res.text() : "";
      }

      if (!res.ok) {
        return {
          model, thought, seconds: (Date.now() - started) / 1000,
          requested: itemsPerRequest * rounds,
          parsed: 0, clean: 0, failures, positions: [0, 0, 0, 0], sample: null,
          error: `http ${res.status}`,
        };
      }

      const json = JSON.parse(body);
      if (json?.message?.thinking) thought = true;
      const result = ResponseSchema.safeParse(JSON.parse(json?.message?.content ?? "{}"));
      if (!result.success) continue;

      for (const raw of result.data.items) {
        parsed++;
        const item = sanitizeItem(raw);
        const problems = checkItem(item);
        if (problems.length === 0) {
          clean++;
          items.push(item);
        }
        for (const f of problems) failures.set(f.code, (failures.get(f.code) ?? 0) + 1);
      }
    } catch (err) {
      return {
        model, thought, seconds: (Date.now() - started) / 1000,
        requested: itemsPerRequest * rounds,
        parsed, clean, failures, positions: [0, 0, 0, 0], sample: null,
        error: err instanceof Error ? err.message.slice(0, 60) : "failed",
      };
    }
  }

  return {
    model,
    thought,
    seconds: (Date.now() - started) / 1000,
    requested: itemsPerRequest * rounds,
    parsed,
    clean,
    failures,
    positions: positionHistogram(items),
    sample: items[0]?.stem ?? null,
  };
}

async function main() {
  const args = parseArgs();
  const models = (args.models ?? "gpt-oss:20b,gemma4:latest,qwen3:4b,llama3.2:latest").split(",");
  const itemsPerRequest = Number(args.items ?? 4);
  const rounds = Number(args.rounds ?? 2);

  console.log(`${rounds} requests x ${itemsPerRequest} items per model, at ${OLLAMA_HOST}\n`);

  const results: Result[] = [];
  for (const model of models) {
    process.stdout.write(`${model.padEnd(20)} `);

    // Warm the model into memory first. Without this the first measurement is dominated
    // by load time — it made one model look 4x slower than it is.
    await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: model.trim(), stream: false,
        messages: [{ role: "user", content: "hi" }],
        options: { num_predict: 1 },
      }),
      signal: AbortSignal.timeout(300_000),
    }).catch(() => {});

    const r = await benchmark(model.trim(), itemsPerRequest, rounds);
    results.push(r);
    console.log(
      r.error
        ? `FAILED (${r.error})`
        : `${r.seconds.toFixed(0)}s  ${r.clean}/${r.requested} usable`,
    );
  }

  console.log(
    `\n${"model".padEnd(20)}${"sec/item".padStart(10)}${"parsed".padStart(9)}` +
      `${"usable".padStart(9)}${"thinks".padStart(8)}  top defects`,
  );
  console.log("-".repeat(86));

  for (const r of results.sort((a, b) => b.clean / Math.max(a.seconds, 1) - a.clean / Math.max(b.seconds, 1))) {
    if (r.error) {
      console.log(`${r.model.padEnd(20)}${"—".padStart(10)}${"—".padStart(9)}${"—".padStart(9)}  ${r.error}`);
      continue;
    }
    const top = [...r.failures].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([code, n]) => `${code}(${n})`).join(" ");
    console.log(
      r.model.padEnd(20) +
        (r.seconds / Math.max(1, r.parsed)).toFixed(1).padStart(10) +
        `${r.parsed}/${r.requested}`.padStart(9) +
        `${r.clean}`.padStart(9) +
        (r.thought ? "yes" : "no").padStart(8) +
        `  ${top || "none"}`,
    );
  }

  console.log("\nsample stems:");
  for (const r of results) {
    if (r.sample) console.log(`  ${r.model.padEnd(18)} ${r.sample.slice(0, 95)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
