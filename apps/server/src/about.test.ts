// @ts-nocheck -- throwaway e2e proof
import * as CP from "node:child_process"; import { it } from "vite-plus/test"; import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts";
const L = K.LABEL, V = "0.1.19-nightly.20261230.7045", OLD = "0.1.19-nightly.20261230.7032", HOSTED = L.includes("hosted");
const paste = () => CP.spawnSync("pbpaste", { encoding: "utf8" }).stdout, clip = (s) => CP.spawnSync("pbcopy", { input: s });
it("the version in Settings", async () => {
  D.os(); process.env.APP_VERSION = OLD; D.build(L); const a = await D.launch(K.tmp("about"), {}), { page, app } = a; page.setDefaultTimeout(8000);
  try {
    if (HOSTED) out(`${L} network prompt ${D.declineNetwork()}`); await a.onboarded(); await K.size(a, HOSTED ? 960 : 1200, HOSTED ? 640 : 800);
    // The running version comes from the app's update state: hold it back or change it there. Requests to macOS are counted, and passed on only when asked.
    await app.evaluate(({ ipcMain, shell, BrowserWindow }) => { const g = (globalThis.__e = { version: null, hold: false, opened: [], pass: false }); const ch = "desktop:update-get-state", h = ipcMain._invokeHandlers.get(ch); ipcMain.removeHandler(ch); ipcMain.handle(ch, async (...x) => { while (g.hold) await new Promise((r) => setTimeout(r, 20)); const s = await h(...x); g.last = s?.result ?? s; return g.version ? { ...s, currentVersion: g.version } : s; });
      const real = shell.openExternal.bind(shell); shell.openExternal = async (u, o) => { g.opened.push(u); if (g.pass) return real(u, o); }; g.push = (v) => { g.version = v; for (const w of BrowserWindow.getAllWindows()) w.webContents.send("desktop:update-state", { ...g.last, currentVersion: v }); }; });
    const main = (f, x) => app.evaluate((_, [f, x]) => { const g = globalThis.__e; if (f === "push") g.push(x); else if (f === "get") return { opened: g.opened, windows: 0 }; else g[f] = x; }, [f, x]);
    const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), opened = async () => (await main("get")).opened;
    const link = page.locator('a[href*="/releases/tag/"]').first(), copy = page.getByRole("button", { name: /^(Copy version|Copied)/ }).first();
    const about = async () => { for (const r of ["about", "general"]) { await a.go(`#/settings/${r}`); await sleep(1200); if (await copy.count()) { await copy.scrollIntoViewIfNeeded(); return r; } } throw new Error("no version row"); };
    const state = async () => JSON.stringify({ link: (await link.count()) ? { href: await link.getAttribute("href"), name: await link.getAttribute("aria-label") } : null, copy: await copy.getAttribute("aria-label") });
    await K.part(page, "clicks", async () => { await main("version", V); await page.reload(); await sleep(3000); out(`${L} page ${await about()}: ${await state()}`); await K.shot(page, "about"); const n = await wins();
      const target = (await link.count()) ? link : copy;
      for (const [name, f] of [["click", () => target.click()], ["middle click", () => target.click({ button: "middle" })], ["Enter", async () => { await target.focus(); await page.keyboard.press("Enter"); }]]) { clip("untouched"); const b = (await opened()).length; await f(); await sleep(1500); out(`${L} RESULT ${name}: handed to macOS ${JSON.stringify((await opened()).slice(b))}, windows ${n} -> ${await wins()}, clipboard ${JSON.stringify(paste())}`); await sleep(1500); }
      if (await link.count()) { clip("untouched"); await copy.click(); await sleep(300); out(`${L} RESULT copy button: ${await state()}, clipboard ${paste()}`); await K.shot(page, "copied"); await sleep(2500); out(`${L} later ${await state()}`); } });
    if (await link.count()) {
      await K.part(page, "late-state", async () => { await main("hold", true); await page.reload(); await sleep(3000); await about(); out(`${L} state held: ${await state()}`); await copy.click(); await sleep(250); out(`${L} copied early: ${await state()}, clipboard ${paste()}`); await main("hold", false); await sleep(350); out(`${L} RESULT real version arrived: ${await state()}, clipboard ${paste()}`); await K.shot(page, "late-state"); await copy.click(); await sleep(250); out(`${L} RESULT copied again: ${await state()}, clipboard ${paste()}`); });
      await K.part(page, "changed", async () => { await sleep(2500); await copy.click(); await sleep(250); const s1 = await state(); await main("push", OLD); await sleep(300); out(`${L} RESULT version changed while checked: ${s1} -> ${await state()}`); });
      await K.part(page, "no-release", async () => { for (const v of ["0.1.19-preview.20261230.7006", "0.0.0"]) { await main("push", v); await sleep(2600); clip("untouched"); const b = (await opened()).length; const s = await state(); await copy.click(); await sleep(500); out(`${L} RESULT ${v}: ${s}, after a click handed to macOS ${(await opened()).length - b}, clipboard ${paste()}`); } });
      await K.part(page, "real", async () => { await main("push", V); await main("pass", true); await sleep(800); await link.click(); await sleep(HOSTED ? 25_000 : 8000); out(`${L} RESULT real link: ${JSON.stringify((await opened()).at(-1))}, Safari running ${CP.spawnSync("pgrep", ["-x", "Safari"], { encoding: "utf8" }).stdout.trim() !== ""}`); if (HOSTED) await D.screen("safari", 1024); });
    }
  } finally { await a.close(); }
}, 900_000);
