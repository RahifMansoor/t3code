// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as P from "node:path"; import { DatabaseSync } from "node:sqlite"; import { it } from "vite-plus/test"; import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts";
const L = K.LABEL;
it("switching back to a provider that ignored Stop", async () => {
  D.os(); D.build(L); const root = K.tmp("switch"), proj = K.repo(P.join(root, "notes")), LOG = P.join(root, "agent.log"); FS.writeFileSync(LOG, "");
  const inst = (m, displayName) => ({ driver: "acpRegistry", displayName, enabled: true, config: { source: "local", agentId: `stand-in-${m}`, commandPath: process.execPath, commandArgs: [P.join(import.meta.dirname, "e2eSlow.mjs"), m, LOG] } });
  const a = await D.launch(root, { providerInstances: { one: inst("slow", "First agent"), two: inst("other", "Other agent") }, defaultModelSelection: { instanceId: "one", model: "default" } }), { page } = a; page.setDefaultTimeout(15_000);
  const log = () => FS.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => l.replace(/ \d+ /, " "));
  const db = (t, id) => { const d = new DatabaseSync(P.join(a.home, "userdata", "statev2.sqlite"), { readOnly: true }); try { return d.prepare(`select payload_json p from orchestration_v2_projection_${t} where thread_id = ? order by rowid`).all(id).map((r) => JSON.parse(r.p)); } finally { d.close(); } };
  const st = (id) => JSON.stringify({ runs: db("runs", id).sort((x, y) => x.ordinal - y.ordinal).map((r) => `${r.ordinal}:${r.status}:${r.providerInstanceId}`), turns: db("provider_turns", id).map((t) => t.status) });
  const pick = async (name) => { await page.locator('[data-chat-provider-model-picker="true"]').first().click(); await sleep(700); await page.locator(`[data-model-picker-provider="${name}"] button`).first().click(); await sleep(600); await page.getByRole("option").first().click(); await sleep(300); await page.keyboard.press("Escape"); await sleep(500); };
  try {
    K.must(a.home, ["project", "add", proj]); await a.onboarded(); await K.size(a, 1200, 800); const open = (id) => a.go(`#/${a.environmentId}/${id}`);
    await K.part(page, "back", async () => { const id = await K.start(a.home, proj, "Build the docs", "one", "default", "--title", "Notes"); await K.until(() => log().some((l) => l.includes("prompt 1")), 30_000, "first prompt"); const t0 = Date.now(); await open(id);
      await pick("two"); await K.say(page, "Use the other agent instead"); await sleep(2500); out(`${L} steered to the other agent ${st(id)}`); await page.locator('button[aria-label*="Stop" i]').filter({ visible: true }).first().click(); await sleep(1500); out(`${L} stopped ${st(id)}`); await K.shot(page, "stopped"); await sleep(Math.max(0, 50_000 - (Date.now() - t0)));
      out(`${L} before switching back ${st(id)}`); await pick("one"); await K.say(page, "How many pages are in the docs folder?"); await sleep(15_000); out(`${L} RESULT switched back ${st(id)} agent ${JSON.stringify(log())} screen ${await K.tail(page, 420)}`); await K.shot(page, "back"); });
    await K.part(page, "plain", async () => { const from = log().length, id = await K.start(a.home, proj, "Say hello", "one", "default", "--title", "Plain"); await sleep(4000); await open(id); await pick("two"); await K.say(page, "Now you"); await sleep(5000); await pick("one"); await K.say(page, "And back again"); await sleep(6000); out(`${L} RESULT plain switch ${st(id)} agent ${JSON.stringify(log().slice(from))}`); await K.shot(page, "plain"); });
  } finally { await a.close(); }
}, 900_000);
