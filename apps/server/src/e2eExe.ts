// @ts-nocheck -- throwaway: one command name that starts a node script, a real .exe on Windows
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import * as D from "./e2eDesk.ts";
export function wrap(file, script, vars = {}) {
  if (process.platform !== "win32") { FS.writeFileSync(file, `#!/bin/bash\n${Object.entries(vars).map(([k, v]) => `export ${k}='${v}'\n`).join("")}exec '${process.execPath}' '${script}' "$@"\n`, { mode: 0o755 }); return file; }
  const exe = file + ".exe", cs = file + ".cs", env = D.cleanEnv(); for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
  FS.writeFileSync(cs, `using System; using System.Diagnostics; using System.Linq; public static class W { public static int Main(string[] a) { var i = new ProcessStartInfo(@"${process.execPath}", "\\"" + @"${script}" + "\\" " + string.Join(" ", a.Select(x => "\\"" + x + "\\""))) { UseShellExecute = false }; ${Object.entries(vars).map(([k, v]) => `i.EnvironmentVariables["${k}"] = @"${v}";`).join(" ")} var p = Process.Start(i); p.WaitForExit(); return p.ExitCode; } }`);
  const r = CP.spawnSync("powershell", ["-NoProfile", "-Command", `Add-Type -TypeDefinition (Get-Content -Raw '${cs}') -ReferencedAssemblies System.Core -OutputAssembly '${exe}' -OutputType ConsoleApplication`], { encoding: "utf8", env });
  if (!FS.existsSync(exe)) throw new Error("no wrapper: " + r.stdout + r.stderr); return exe;
}
