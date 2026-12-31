// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as P from "node:path"; import { DatabaseSync } from "node:sqlite"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as O from "./e2eOai.ts"; import { past } from "./e2eOc.ts";
const L = K.LABEL;
// Sits between T3 Code and the real codex.exe. It only turns the answer to one turn/start into an error, 3 s later, and can drop turn/interrupt.
const PROXY = `import CP from "node:child_process"; import FS from "node:fs"; import RL from "node:readline"; import P from "node:path";
const dir = process.env.E2E_DIR, log = (o) => FS.appendFileSync(P.join(dir, "proxy.log"), JSON.stringify({ t: Date.now(), ...o }) + "\\n"), mode = () => { try { return FS.readFileSync(P.join(dir, "mode"), "utf8").trim(); } catch { return ""; } };
const c = CP.spawn(process.env.E2E_CODEX, process.argv.slice(2), { stdio: ["pipe", "pipe", "inherit"] }), bad = new Set();
if (!process.argv.includes("app-server")) { process.stdin.pipe(c.stdin); c.stdout.pipe(process.stdout); }
else {
  RL.createInterface({ input: process.stdin }).on("line", (l) => { let m = {}; try { m = JSON.parse(l); } catch {}
    if (m.method === "turn/start" && l.includes("Rename the notes")) { bad.add(m.id); log({ e: "turn/start" }); }
    if (m.method === "turn/interrupt") { log({ e: "turn/interrupt", dropped: mode() === "drop" }); if (mode() === "drop") return; }
    c.stdin.write(l + "\\n"); }).on("close", () => c.stdin.end());
  RL.createInterface({ input: c.stdout }).on("line", (l) => { let m = {}; try { m = JSON.parse(l); } catch {}
    if (m.method === "turn/started" || m.method === "turn/completed") log({ e: m.method, status: m.params?.turn?.status });
    if (m.method === undefined && bad.has(m.id)) { bad.delete(m.id); setTimeout(() => { log({ e: "error sent" }); process.stdout.write(JSON.stringify({ id: m.id, error: { code: -32603, message: "the turn could not be started" } }) + "\\n"); }, 3000); return; }
    process.stdout.write(l + "\\n"); });
}
c.on("exit", (x) => process.exit(x ?? 1)); process.on("exit", () => c.kill());`;
it("a turn that fails to start is stopped", async () => {
  D.os(); const [exe] = await Promise.all([K.codexExe(), Promise.resolve().then(() => D.build(L))]);
  const root = K.tmp("fst"), stub = P.join(root, "stub"); FS.mkdirSync(stub); FS.writeFileSync(P.join(stub, "proxy.mjs"), PROXY);
  FS.writeFileSync(P.join(stub, "c.cs"), `using System; using System.Diagnostics; class C { static string Q(string a) { return "\\"" + a.Replace("\\\\\\"", "\\\\\\\\\\"").Replace("\\"", "\\\\\\"") + "\\""; } static int Main(string[] a) { var s = "\\"${P.join(stub, "proxy.mjs").replaceAll("\\", "\\\\")}\\""; foreach (var x in a) s += " " + Q(x); var p = Process.Start(new ProcessStartInfo(@"${process.execPath}", s) { UseShellExecute = false }); p.WaitForExit(); return p.ExitCode; } }`);
  const front = P.join(stub, "codex.exe"); D.sh("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe", ["/nologo", `/out:${front}`, P.join(stub, "c.cs")]);
  let k = 0; const api = await O.oai({ shell: (last) => (/Rename the notes/.test(last) && k < 90 ? `Add-Content -Path notes.log -Value "note ${++k}"; Start-Sleep -Milliseconds 700` : null) });
  const ch = api.home(root, "model-a"), inst = { providerInstances: O.codexInst(front, ch, ["model-a"]) }, env = { OPENAI_API_KEY: "placeholder", CODEX_HOME: ch, E2E_DIR: stub, E2E_CODEX: exe };
  let a = await D.launch(root, inst, env); const page = () => a.page;
  const log = () => (FS.existsSync(P.join(stub, "proxy.log")) ? FS.readFileSync(P.join(stub, "proxy.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  const rows = (id) => { const f = P.join(a.home, "userdata", "statev2.sqlite"); const db = new DatabaseSync(f, { readOnly: true }); try { return JSON.stringify({ turns: db.prepare("SELECT ordinal, status FROM orchestration_v2_projection_provider_turns WHERE thread_id = ? ORDER BY started_at").all(id), runs: db.prepare("SELECT status FROM orchestration_v2_projection_runs WHERE thread_id = ?").all(id).map((r) => r.status) }); } finally { db.close(); } };
  const fail = async (tag, dir) => { k = 0; const from = log().length, notes = () => { try { return FS.readFileSync(P.join(dir, "notes.log"), "utf8").trim().split("\n").length; } catch { return 0; } };
    const id = await K.start(a.home, dir, `Rename the notes in this folder. (${tag})`, "codex", "model-a"); await a.go(`#/${a.environmentId}/${id}`);
    const err = await K.until(() => log().slice(from).find((x) => x.e === "error sent"), 60_000, "start error"); await sleep(2500); const n1 = notes(); await sleep(8000); const n2 = notes();
    out(`${L} ${tag}: notes ${n1} then ${n2} after 8 s; since the error ${JSON.stringify(log().slice(from).map((x) => `${x.e}${x.status ? ` ${x.status}` : ""}${x.dropped ? " (dropped)" : ""} ${x.t - err.t} ms`))}; rows ${rows(id)}`); return { id, notes, from, err }; };
  try {
    const one = K.repo(P.join(root, "one")), two = K.repo(P.join(root, "two")), three = K.repo(P.join(root, "three")); for (const d of [one, two, three]) K.must(a.home, ["project", "add", d]); await a.onboarded(); await K.size(a); await past(page());
    await K.part(page(), "row", async () => {
      const f = await fail("row", one), at = Date.now(); const { recs } = await import("./e2eWs.ts");
      const row = async () => { const t = await K.text(page()); return /Running\s*·/.test(t) ? t.slice(t.search(/Running\s*·/)).split("\n").slice(0, 6).join(" ") : "no row"; };
      const stored = () => JSON.stringify({ pending: recs(a.home, "provider_threads", f.id).map((x) => (x.pendingBackgroundTasks ?? []).map((b) => [b.kind ?? b.type, String(b.description ?? b.command ?? b.title ?? b.id ?? b.taskId).slice(0, 50)])), items: recs(a.home, "turn_items", f.id).filter((x) => x.type === "command_execution").map((x) => x.status) });
      const say = async (w) => out(`${L} ROW ${w} ${Math.round((Date.now() - at) / 1000)} s: "${await row()}" notes ${f.notes()} stored ${stored()}`);
      await say("start"); await sleep(12000); await say("later"); await K.say(page(), "Say hello"); await K.until(() => /"completed"/.test(rows(f.id)), 60_000); await sleep(12000); await say("after the next message"); await K.shot(page(), "row-next");
      const b = page().getByRole("button", { name: /^Stop/ }).filter({ visible: true }).first(); if (await b.count()) { await b.click(); await sleep(3000); await say("after its Stop button"); await K.shot(page(), "row-stop"); }
      out(`${L} codex children ${JSON.stringify((await import("node:child_process")).spawnSync("pwsh", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ? { $_.CommandLine -match 'Add-Content' -and $_.CommandLine -notmatch 'Get-CimInstance' } | % ProcessId"], { encoding: "utf8" }).stdout.trim())}`);
    });
  } finally { await a.close(); api.close(); }
}, 900_000);
