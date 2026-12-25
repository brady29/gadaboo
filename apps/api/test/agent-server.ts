import type { RoundRequest } from "../src/ai";
import { createScriptedAdapter, type ScriptStep } from "../src/ai/scripted";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { createGraphClient } from "../src/db";

/**
 * The API with a scripted agent, for apps/web/e2e/agent.spec.ts: it runs beside the real end-to-end API on the same
 * throwaway graph, and no model is ever called. What it does goes by the words of the question.
 */
const model = createScriptedAdapter();

const asked = (request: RoundRequest) => {
  const last = request.transcript.at(-1);
  return last?.role === "member" ? last.parts : null;
};

model.script("inbox", () => ({ answer: { items: [] } }));
model.script("assistant", (request): ScriptStep => {
  const parts = asked(request);
  // A tool's result came back: the change is made.
  if (!parts) return { text: "Done. It's in the plan." };
  const files = parts.filter((p) => typeof p !== "string").length;
  const words = parts.filter((p) => typeof p === "string").join("\n");
  const move = words.match(/Move a night from (\S+) to (\S+)/);
  if (move) return { call: { name: "change_plan", args: { changes: [{ kind: "move_nights", fromStopId: move[1], toStopId: move[2], nights: 1 }] } } };
  if (/take your time/i.test(words)) return { text: "Never shown.", delayMs: 20_000 };
  if (files) return { text: `I can see ${files === 1 ? "your file" : `your ${files} files`}.` };
  return { text: "**Two hotels** are still unbooked:\n\n- Hiroshima\n- [Fukuoka](https://example.com/fukuoka)\n\nWant me to look for one?" };
});

const config = loadConfig();
const db = await createGraphClient(config);
const app = await buildApp({ config, db, modelAdapter: model });
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => void app.close().then(() => db.close()).then(() => process.exit(0)));
}
await app.listen({ port: config.PORT, host: config.HOST });
