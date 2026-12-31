// @ts-nocheck -- throwaway e2e proof: the version in Settings on Windows
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as OS from "node:os"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as O from "./e2eOc.ts"; import * as W from "./e2eWs.ts";
const [L, WHICH = "nightly"] = K.LABEL.split("@"), NIGHTLY = "0.1.19-nightly.20261230.7045", PREVIEW = "0.1.19-preview.20261230.7006";
const ps = (c) => CP.spawnSync("pwsh", ["-NoProfile", "-Command", c], { timeout: 60_000, encoding: "utf8" }).stdout?.trim() ?? "";
const clip = () => ps("Get-Clipboard"), killB = () => ps("Get-Process msedge,chrome,iexplore,firefox -EA SilentlyContinue | Stop-Process -Force");
const urls = () => [...new Set(ps(`Get-CimInstance Win32_Process | ? { $_.Name -match 'msedge|chrome|iexplore|firefox' -and $_.CommandLine -match 'releases' } | % CommandLine`).split("\n").map((l) => l.match(/https:\/\/github\.com\/[^\s"]+/)?.[0]).filter(Boolean))];
const screen = async (n) => { const f = P.join(OS.tmpdir(), `${n}.jpg`); ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; $g=[Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${f}',[Drawing.Imaging.ImageFormat]::Jpeg)`); if (FS.existsSync(f)) await D.png(`${L}-${n}.jpg`, FS.readFileSync(f)); else out(`no screen capture ${n}`); };
const stamp = (v) => { process.env.APP_VERSION = v; D.build(`${L} ${v}`); const f = P.join(D.desktop, "package.json"); FS.writeFileSync(f, JSON.stringify({ ...JSON.parse(FS.readFileSync(f, "utf8")), version: v }, null, 2)); };
async function visit(v, tag, f) {
  stamp(v); const root = K.tmp("ver"); process.env.E2E_ENTRY = "."; const a = await D.launch(root, { automaticGitFetchInterval: 0 }), p = a.page; p.setDefaultTimeout(20_000);
  try {
    await a.onboarded(); await K.size(a, 1200, 800); await O.past(p); await p.emulateMedia({ colorScheme: "light" }); await a.go("#/settings/about"); const code = () => p.locator("code").filter({ hasText: /\d+\.\d+\.\d+/, visible: true }).first(); await code().waitFor(); await sleep(1500);
    const look = async () => ({ text: (await code().innerText()).trim(), links: await code().locator("a").evaluateAll((e) => e.map((x) => [x.getAttribute("href"), x.getAttribute("aria-label")])), buttons: await code().locator("button").evaluateAll((e) => e.map((x) => x.getAttribute("aria-label"))) });
    out(`${L} ${tag} app version ${await a.app.evaluate(({ app }) => app.getVersion())}, state ${await p.evaluate(async () => (await window.desktopBridge.getUpdateState())?.currentVersion)}, row ${JSON.stringify(await look())}`); await K.shot(p, `${tag}-about`);
    const act = async (how, g, shot) => { ps("Set-Clipboard 'before'"); killB(); await g(); await sleep(7000); out(`${L} RESULT ${tag} ${how}: browser ${JSON.stringify(urls())} app windows ${a.app.windows().length} clipboard ${clip()}`); if (shot) { await sleep(6000); await screen(`${tag}-${how}-screen`); } killB(); };
    const running = async (cv) => { const s = await p.evaluate(() => window.desktopBridge.getUpdateState()); await a.app.evaluate(({ BrowserWindow }, s) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send("desktop:update-state", s); }, { ...s, currentVersion: cv }); await sleep(500); };
    await f({ a, p, code, look, act, running });
  } catch (e) { out(`${L} STOPPED ${tag} ${String(e.stack).slice(0, 900)}`); await K.shot(p, `stopped-${tag}`).catch(() => {}); } finally { killB(); D.killTree(a); await sleep(1500); }
}
const copyOnly = async (tag, { code, act, look }) => { await act("click", () => code().locator("button").first().click()); out(`${L} ${tag} after ${JSON.stringify(await look())}`); };
it("the version in Settings", async () => {
  D.os(); W.dropGitEnv(); out(`default browser ${ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice' -EA SilentlyContinue).ProgId")}`);
  if (WHICH === "page") { ps("New-Item -Force HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge | Out-Null; Set-ItemProperty HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge HideFirstRunExperience 1 -Type DWord"); await visit(NIGHTLY, "page", async ({ act, code }) => { await act("click", () => code().locator("a").click(), true); }); }
  else if (WHICH === "nightly") await visit(NIGHTLY, "nightly", async (c) => {
    if (L === "base") return copyOnly("nightly", c);
    const { p, code, act, look, running } = c, link = () => code().locator("a"), copy = () => code().locator("button").first();
    await act("click", () => link().click(), true); await act("middle-click", () => link().click({ button: "middle" })); await act("enter", async () => { await p.bringToFront(); await link().focus(); await p.keyboard.press("Enter"); });
    ps("Set-Clipboard 'before'"); await copy().click(); await sleep(400); out(`${L} RESULT copy button: ${JSON.stringify(await look())} clipboard ${clip()} browser ${JSON.stringify(urls())}`); await K.shot(p, "nightly-copied"); await sleep(3500); out(`${L} copy button later ${JSON.stringify((await look()).buttons)}`);
    await running("0.1.17"); out(`${L} RESULT running 0.1.17 ${JSON.stringify(await look())}`); await copy().click(); await sleep(300); const one = await look(); await running("0.1.18"); out(`${L} RESULT copied 0.1.17 ${JSON.stringify(one.buttons)}, then 0.1.18 arrives ${JSON.stringify(await look())} clipboard ${clip()}`); await K.shot(p, "running-new"); await copy().click(); await sleep(300); out(`${L} RESULT copied again ${JSON.stringify((await look()).buttons)} clipboard ${clip()}`); await act("stable click", () => link().click());
    await running(PREVIEW); out(`${L} RESULT running a preview ${JSON.stringify(await look())}`);
  });
  else { await visit(PREVIEW, "preview", (c) => copyOnly("preview", c)); await visit("0.0.0", "unversioned", (c) => copyOnly("unversioned", c)); }
  out(`${L} done`);
}, 1_500_000);
