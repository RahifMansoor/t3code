// @ts-nocheck -- throwaway e2e proof, #69707
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out as raw, sleep, startServer } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as W from "./e2eWs.ts";
const out = (s) => raw(`${D.LABEL} ${process.platform} ${s}`), guard = async (n, f) => { try { await f(); } catch (e) { out(`STOPPED ${n}: ${String(e.stack ?? e).slice(0, 900).replace(/\n/g, " / ")}`); } };
it("agents hear which repository is missing", async () => {
  D.os(); W.dropGitEnv(); const root = D.tmp("list"), f = (n) => P.join(root, n), home = f("home"); let fake, s, call;
  await guard("run", async () => {
    fake = CP.spawn(process.execPath, [P.join(import.meta.dirname, "e2eFake.mjs"), f("port"), f("fake.log")], { stdio: "ignore" }); const port = await D.until(() => FS.existsSync(f("port")) && FS.readFileSync(f("port"), "utf8"), 20_000, "stand-in"), base = `http://127.0.0.1:${port}`;
    const proj = f("acme"); for (const n of ["web", "api", "docs", "cli", "infra", "site", "ops"]) { const d = D.gitRepo(P.join(proj, n)); D.sh("git", ["remote", "add", "origin", `https://bitbucket.org/acme/${n}.git`], { cwd: d }); }
    FS.mkdirSync(P.join(home, "userdata"), { recursive: true }); FS.writeFileSync(P.join(home, "userdata", "settings.json"), JSON.stringify({ automaticGitFetchInterval: 0, providerInstances: D.acp("", f("ctl")) }));
    s = await startServer(home, { T3CODE_BITBUCKET_API_BASE_URL: `${base}/2.0`, T3CODE_BITBUCKET_ACCESS_TOKEN: "placeholder" }); out(`server up ${D.repo} home ${home}`); D.addProject(home, proj); await D.thread(home, proj, "HOLD", "List pull requests"); call = await D.agentCtl(f("ctl"));
    const fail = (repo, status) => fetch(`${base}/ctl?repo=${repo}&status=${status}`), list = async (args = {}) => { const r = await call("pull_request_list", args), x = r.result; if (r.error || !x) return { error: JSON.stringify(r).slice(0, 300) }; if (x.isError) return { error: x.content?.[0]?.text?.slice(0, 400) }; return x.structuredContent ?? JSON.parse(x.content[0].text); };
    const show = (r) => { if (r.error) return `TOOL ERROR ${r.error}`; const n = {}; for (const p of r.pullRequests) { const k = /acme\/([a-z]+)/.exec(p.url)[1]; n[k] = (n[k] ?? 0) + 1; } return `${r.pullRequests.length} rows ${JSON.stringify(n)}, truncated ${r.truncated}, note ${JSON.stringify(r.note ?? null)}`; };
    out(`RESULT all readable: ${show(await list({ limit: 50 }))}`);
    for (const c of [502, 403, 404]) { await fail("docs", c); out(`RESULT acme/docs answers ${c}: ${show(await list({ limit: 50 }))}`); await fail("docs", 0); out(`RESULT way back after ${c}: ${show(await list({ limit: 50 }))}`); }
    await fail("docs,ops", 500); out(`RESULT acme/docs and acme/ops answer 500: ${show(await list({ limit: 50 }))}`); await fail("docs,ops", 0);
    for (const broken of [false, true]) await guard("walk", async () => { let cursor; const seen = []; for (let i = 1; i <= 9; i++) { if (broken && i === 2) await fail("docs", 502); const r = await list({ limit: 5, ...(cursor ? { cursor } : {}) }); await fail("docs", 0); out(`RESULT walk${broken ? ", docs fails on page 2 only" : ""}, page ${i}: ${show(r)}`); if (r.error) break; seen.push(...r.pullRequests.map((p) => p.url)); cursor = r.nextCursor; if (!cursor) break; } out(`RESULT walk${broken ? " with a failure" : ""}: ${seen.length} rows, ${new Set(seen).size} different`); });
    await fail("web,api,docs,cli,infra,site,ops", 502); out(`RESULT no repository readable: ${show(await list({ limit: 50 }))}`); await fail("web,api,docs,cli,infra,site,ops", 0);
    await fail("docs", 429); out(`RESULT acme/docs answers 429: ${show(await list({ limit: 50 }))}`); await fail("docs", 0);
    const n = {}; for (const l of FS.readFileSync(f("fake.log"), "utf8").trim().split("\n")) { const c = JSON.parse(l).c; n[c] = (n[c] ?? 0) + 1; } out(`stand-in answered ${JSON.stringify(n)}`);
  });
  await guard("end", async () => { await call?.("END"); }); if (s) { if (process.platform === "win32") CP.spawnSync("taskkill", ["/pid", String(s.child.pid), "/T", "/F"]); else s.child.kill("SIGKILL"); } fake?.kill(); await sleep(500); out("done");
}, 900_000);
