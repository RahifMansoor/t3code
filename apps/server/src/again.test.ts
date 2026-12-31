// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as P from "node:path"; import { DatabaseSync } from "node:sqlite"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts";
const L = D.LABEL;
it("undo while the connection dies", async () => {
  D.os();
  { const f = P.join(D.repo, "apps/web/src/components/Sidebar.tsx"), src = FS.readFileSync(f, "utf8"), a = "      if (settlingThreadKeysRef.current.has(threadKey)) return;\n"; if (src.split(a).length !== 2) throw new Error("anchor"); FS.writeFileSync(f, src.replace(a, () => `      (window.__press ??= []).push(settlingThreadKeysRef.current.has(threadKey) ? "ignored, first settle still waiting" : "accepted");\n${L.includes("noguard") ? "" : a}`)); }
  D.build(L); const root = D.tmp("undo"), proj = D.gitRepo(P.join(root, "acme")); const a = await D.launch(root, { providerInstances: D.acp() }), { page } = a; page.setDefaultTimeout(8000);
  try {
    await a.onboarded(); D.addProject(a.home, proj);
    const T = ["Release notes", "Fix the login form", "Update the changelog", "Plan the launch", "Rename the project", "Clean up styles", "Check the invoices", "Sort the photos"], ids = {};
    for (const t of T) ids[t] = await D.thread(a.home, proj, "hello", t); await sleep(2500);
    // The page's own server sockets: silent drops both ways, down closes them and refuses new ones.
    await page.addInitScript(() => { const Real = window.WebSocket; window.__net = "up"; window.__sent = []; const all = new Set(); window.__live = () => [...all].some((w) => w.readyState === 1); window.__setNet = (n) => { window.__net = n; if (n === "down") for (const w of all) w.close(); };
      window.WebSocket = class extends Real { constructor(url, protocols) { const app = String(url).includes("orchestrationProtocol"); super(app && window.__net === "down" ? "ws://127.0.0.1:9/" : url, protocols); if (!app) return; window.__wrapped = (window.__wrapped ?? 0) + 1; all.add(this); this.addEventListener("message", (e) => { if (window.__net === "silent" || window.__net === "down") e.stopImmediatePropagation(); }, true); }
        send(m) { const s = typeof m === "string" ? m : new TextDecoder().decode(m); for (const h of s.matchAll(/"type":"thread\.(settle|unsettle|snooze|unsnooze|pin)"/g)) window.__sent.push(`${h[1]}:${window.__net}`); if (window.__net === "up" || (window.__net === "mute" && !/"type":"thread\./.test(s))) super.send(m); } }; });
    await page.reload(); await sleep(5000); const begin = page.getByRole("button", { name: /^Start( without an agent)?$/ }).first(); if (await begin.count()) { await begin.click(); await sleep(3000); }
    out(`${L} sockets through the switch: ${await page.evaluate(() => window.__wrapped ?? 0)}`);
    const net = (n) => page.evaluate((n) => window.__setNet(n), n), row = (t) => page.locator("[data-thread-item]").filter({ hasText: t }).first();
    const stored = () => page.evaluate(() => (JSON.parse(localStorage.getItem("t3code:thread-triage-outbox") ?? '{"entries":[]}').entries ?? []).map((e) => e.action.type));
    const server = (t) => { const db = new DatabaseSync(P.join(a.home, "userdata", "statev2.sqlite"), { readOnly: true }); try { const r = db.prepare("select payload_json p from orchestration_v2_projection_threads where thread_id = ?").get(ids[t]); return r ? Object.fromEntries(Object.entries(JSON.parse(r.p)).filter(([k]) => /settle|snooz/i.test(k))) : "no row"; } finally { db.close(); } };
    const toast = async () => (await D.text(page)).match(/(Failed to|Could not) [^.]{0,90}/g) ?? [];
    const line = async () => ({ unsettle: await page.getByRole("button", { name: "Un-settle", exact: true }).count(), wake: await page.getByRole("button", { name: "Wake now", exact: true }).count() });
    let href = ""; const open = async (t) => { await row(t).click(); await sleep(1800); href = await page.evaluate(() => location.href); await page.evaluate(() => { window.__sent = []; }); };
    const back = async () => { await page.evaluate((h) => { if (location.href !== h) location.href = h; }, href); await sleep(1500); };
    const pin = async () => { await page.keyboard.press("Meta+Shift+KeyP"); await sleep(300); };
    const settle = async () => { await page.keyboard.press("Meta+Shift+KeyS"); await sleep(900); };
    const snooze = async (t) => { await row(t).hover(); await row(t).getByRole("button", { name: "Snooze thread" }).first().click(); await page.getByText(/^Tomorrow/).first().click(); await sleep(900); await page.mouse.move(800, 450); };
    const press = (n) => page.getByRole("button", { name: n, exact: true }).first().click();
    const drop = async (n) => { await net("down"); await sleep(2500); out(`${L} ${n}: offline, stored ${JSON.stringify(await stored())}, messages ${JSON.stringify(await toast())}`); await D.shot(page, `${n}-1-offline`); };
    const online = async (mode = "up") => { await net(mode); const t0 = Date.now(); await sleep(800); while (Date.now() - t0 < 60_000) { const b = page.getByRole("button", { name: "Retry now", exact: true }).first(); const off = /is reconnecting|is not connected|is offline/.test(await D.text(page)) || (await b.count()) > 0; if (!off) break; if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {}); await sleep(1000); } const ok = await page.evaluate(() => window.__live()); out(`${L} online ${ok} after ${Date.now() - t0} ms`); if (!ok) throw new Error("not reconnected"); };
    const rejoin = async (n, t) => { await online(); await sleep(6000); await back(); out(`${L} ${n}: reconnected, stored ${JSON.stringify(await stored())}, sent ${JSON.stringify(await page.evaluate(() => window.__sent))}, server has ${JSON.stringify(server(t))}, open thread shows ${JSON.stringify(await line())}`); await D.shot(page, `${n}-2-reconnected`); };
    const part = (n, f) => L.startsWith("cut-") && n !== "cut-off-reload" ? null : D.part(page, n, async () => { await f(n); }).finally(() => online().catch((e) => out(`${L} ${n}: ${e.message}`)));
    const presses = () => page.evaluate(() => { const p = window.__press ?? []; window.__press = []; return p; });
    for (const [k, wait] of [[0, 500], [1, 500], [2, 3000]]) await part(`again-${k + 1}`, async (n) => { const t = T[k]; await open(t); await presses(); await net("silent"); await pin(); await settle(); const s1 = await line(); await press("Un-settle"); await sleep(wait); const s2 = await line(); await settle(); out(`${L} ${n}: settle ${JSON.stringify(s1)}, undo ${JSON.stringify(s2)}, settle again after ${wait} ms ${JSON.stringify(await line())}, presses ${JSON.stringify(await presses())}`); await drop(n); await rejoin(n, t); out(`${L} RESULT ${n}: last press was settle, thread ends ${server(t).settledOverride === "settled" ? "settled" : "active"}`); });
    await part("again-connected", async (n) => { const t = T[4]; await open(t); await presses(); await settle(); await sleep(1500); await back(); await press("Un-settle"); await sleep(1500); await settle(); await sleep(2500); out(`${L} RESULT ${n}: thread ends ${server(t).settledOverride === "settled" ? "settled" : "active"}, presses ${JSON.stringify(await presses())}`); });
    await part("again-offline", async (n) => { const t = T[5]; await open(t); await presses(); await net("down"); await sleep(2500); await settle(); await back(); await press("Un-settle"); await sleep(600); await settle(); out(`${L} ${n}: presses ${JSON.stringify(await presses())}`); await drop(n); await rejoin(n, t); out(`${L} RESULT ${n}: thread ends ${server(t).settledOverride === "settled" ? "settled" : "active"}`); });
  } finally { D.killTree(a); }
}, 1_200_000);
