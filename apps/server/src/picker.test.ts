// @ts-nocheck -- throwaway e2e proof: model picker while a worktree is set up
import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test"; import { sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts"; import { boot, L } from "./e2eBoot.ts";
it("picker during setup", async () => {
  D.os(); W.dropGitEnv(); const [exe] = await Promise.all([K.claudeExe(), Promise.resolve().then(() => D.build(L))]); const root = K.tmp("pick"), hold = P.join(root, "hold").replaceAll("\\", "/"), api = await K.api(), claude = (n) => ({ driver: "claudeAgent", displayName: n, enabled: true, config: { enabled: true, binaryPath: exe } });
  const a = await boot(root, { providerInstances: { claudeAgent: claude("Claude"), claudeTwo: claude("Claude Two"), ...D.acp() } }, api.env(root)), { p } = a; let ws;
  try {
    FS.writeFileSync(P.join(a.dir, ".git/hooks/post-checkout"), `#!/bin/sh\n[ -f .git ] && while [ -e "${hold}" ]; do sleep 0.2; done\nexit 0\n`, { mode: 0o755 }); ws = await W.connect(a.home, a.state().origin); const pid = W.projectId(a.home, a.dir);
    const launch = (title, root) => W.launch(ws, pid, { title, provider: "claudeAgent", model: "claude-haiku-5-5", root, text: "Say hello" });
    const open = async () => { await p.locator("[data-chat-provider-model-picker]").filter({ visible: true }).first().click(); await p.locator("[data-model-picker-provider]").first().waitFor(); await sleep(500); };
    const rail = () => p.evaluate(() => [...document.querySelectorAll("[data-model-picker-provider]")].map((e) => { const b = e.matches("button") ? e : e.querySelector("button"); return `${b?.disabled || b?.getAttribute("aria-disabled") === "true" ? "LOCKED " : ""}${b?.getAttribute("aria-label")}`; }).join(" | "));
    const tip = async () => (await p.locator('[data-slot="tooltip-popup"],[role="tooltip"]').filter({ visible: true }).allInnerTexts()).join(" / ").replace(/\s+/g, " ");
    const other = async () => { await p.mouse.move(5, 5); await sleep(300); await p.locator('[data-model-picker-provider="e2e"]').hover(); await sleep(900); return tip(); };
    const two = async () => { await p.locator('[data-model-picker-provider="claudeTwo"] button').click(); await sleep(500); await p.locator('[data-model-picker-content] [role="option"]').first().hover({ force: true }); await sleep(900); return tip(); };
    const state = (t) => a.runs(t).map((r) => r.status).join(",");
    await a.part("setup", async () => {
      FS.writeFileSync(hold, ""); const t = await launch("Garden plan"); await a.show(t); await sleep(2000); await open();
      a.say(`RESULT during setup (run ${state(t)}): other agent "${await other()}"; list ${await rail()}`); await a.shot("setup-other"); a.say(`RESULT during setup, model of the second Claude: "${await two()}"`); await a.shot("setup-second-claude");
      FS.rmSync(hold); const t0 = Date.now(); await K.until(async () => !/LOCKED/.test(await rail()), 60_000, "lock lifts"); a.say(`RESULT picker left open, lock lifted ${Date.now() - t0} ms after the checkout (run ${state(t)}): other agent "${await other()}"; list ${await rail()}`); await a.shot("ready");
      await p.locator('[data-model-picker-provider="e2e"] button').click(); await sleep(500); await p.locator('[data-model-picker-content] [role="option"]').first().click(); await sleep(600); await p.keyboard.press("Escape"); await a.done(t, 1, "first run"); await a.send("and now from the other agent"); await a.done(t, 2, "second run"); a.say(`RESULT next message ran on ${a.runs(t).map((r) => r.modelSelection?.instanceId ?? r.providerInstanceId).join(" then ")}, runs ${state(t)}`); await a.shot("switched");
    });
    await a.part("plain", async () => { const t = await launch("Plain thread", true); await a.show(t); await open(); a.say(`RESULT thread without a worktree: ${await rail()}`); await p.keyboard.press("Escape"); });
    if (L.startsWith("head")) await a.part("languages", async () => {
      FS.writeFileSync(hold, ""); const t = await launch("Languages"); for (const lang of ["de", "es", "fr", "ja", "ko", "pl", "pt-BR", "ru", "sv", "zh"]) { await D.client(p, { language: lang }); await p.reload(); await sleep(3500); await a.show(t); await open(); const s = await other(); const box = await p.locator('[data-slot="tooltip-popup"],[role="tooltip"]').filter({ visible: true }).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), clipped: e.scrollWidth > e.clientWidth + 1 }; }); a.say(`LANG ${lang} "${s}" ${JSON.stringify(box)}`); await a.shot(`lang-${lang}`); await p.keyboard.press("Escape"); } FS.rmSync(hold); await D.client(p, { language: "en" });
    });
  } finally { FS.rmSync(hold, { force: true }); ws?.close(); await a.quit(); api.close(); }
}, 1_500_000);
