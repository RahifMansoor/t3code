// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as P from "node:path"; import * as D from "./e2eDesk.ts";
const PROXY = `import CP from "node:child_process"; import FS from "node:fs"; import RL from "node:readline"; import P from "node:path";
const dir = process.env.E2E_DIR, log = (o) => FS.appendFileSync(P.join(dir, "proxy.log"), JSON.stringify({ t: Date.now(), ...o }) + "\\n"), mode = () => { try { return FS.readFileSync(P.join(dir, "mode"), "utf8").trim(); } catch { return ""; } };
const c = CP.spawn(process.env.E2E_CODEX, process.argv.slice(2), { stdio: ["pipe", "pipe", "inherit"] }), bad = new Set();
if (!process.argv.includes("app-server")) { process.stdin.pipe(c.stdin); c.stdout.pipe(process.stdout); }
else {
  RL.createInterface({ input: process.stdin }).on("line", (l) => { let m = {}; try { m = JSON.parse(l); } catch {}
    if (m.method === "turn/start" && l.includes("Rename the notes")) { bad.add(m.id); log({ e: "turn/start" }); }
    if (m.method === "turn/interrupt") { log({ e: "turn/interrupt", dropped: mode() === "drop" }); if (mode() === "drop") return; if (mode() === "slow") { setTimeout(() => { log({ e: "interrupt passed on" }); c.stdin.write(l + "\\n"); }, 20000); return; } }
    c.stdin.write(l + "\\n"); }).on("close", () => c.stdin.end());
  RL.createInterface({ input: c.stdout }).on("line", (l) => { let m = {}; try { m = JSON.parse(l); } catch {}
    if (m.method === "turn/started" || m.method === "turn/completed") log({ e: m.method, status: m.params?.turn?.status });
    if (m.method === undefined && bad.has(m.id)) { bad.delete(m.id); setTimeout(() => { log({ e: "error sent" }); process.stdout.write(JSON.stringify({ id: m.id, error: { code: -32603, message: "the turn could not be started" } }) + "\\n"); }, 3000); return; }
    process.stdout.write(l + "\\n"); });
}
c.on("exit", (x) => process.exit(x ?? 1)); process.on("exit", () => c.kill());`;
/** A codex.exe in front of the real one that logs turns and can drop interrupts. */
export function front(root, real) {
  const stub = P.join(root, "stub"); FS.mkdirSync(stub); FS.writeFileSync(P.join(stub, "proxy.mjs"), PROXY);
  FS.writeFileSync(P.join(stub, "c.cs"), `using System; using System.Diagnostics; class C { static string Q(string a) { return "\\"" + a.Replace("\\\\\\"", "\\\\\\\\\\"").Replace("\\"", "\\\\\\"") + "\\""; } static int Main(string[] a) { var s = "\\"${P.join(stub, "proxy.mjs").replaceAll("\\", "\\\\")}\\""; foreach (var x in a) s += " " + Q(x); var p = Process.Start(new ProcessStartInfo(@"${process.execPath}", s) { UseShellExecute = false }); p.WaitForExit(); return p.ExitCode; } }`);
  const exe = P.join(stub, "codex.exe"); D.sh("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe", ["/nologo", `/out:${exe}`, P.join(stub, "c.cs")]);
  const file = P.join(stub, "proxy.log"); return { exe, env: { E2E_DIR: stub, E2E_CODEX: real }, mode: (m) => FS.writeFileSync(P.join(stub, "mode"), m), log: () => (FS.existsSync(file) ? FS.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []) };
}
