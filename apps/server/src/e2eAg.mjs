// ag.mjs <mode> <log>: scripted ACP v1 agent. slow|other (63890), count (63698 reused ids), term (63698 terminal over two turns), edit (58228)
import readline from "node:readline"; import fs from "node:fs";
const [,, mode, logf] = process.argv; const log = (l) => fs.appendFileSync(logf, `${mode} ${process.pid} ${l}\n`);
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n"), sleep = (n) => new Promise((r) => setTimeout(r, n));
const up = (sessionId, u) => send({ method: "session/update", params: { sessionId, update: u } }), say = (s, t) => up(s, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });
let cur, turns = 0, tool = 0, cwd = process.cwd(); const BUSY = 45_000;
const chunk = (s, id, t) => up(s, { sessionUpdate: "terminal_output_chunk", terminalId: id, data: Buffer.from(t).toString("base64") });
readline.createInterface({ input: process.stdin }).on("line", async (line) => { let m; try { m = JSON.parse(line); } catch { return; } const p = m.params ?? {};
  if (m.method === "session/cancel") { const drop = !cur || Date.now() - cur.at < BUSY; log(`cancel ${drop ? "dropped" : "honoured"}`); if (!drop) { const c = cur; cur = undefined; send({ id: c.id, result: { stopReason: "cancelled" } }); } return; }
  if (m.id === undefined || !m.method) return; const end = () => send({ id: m.id, result: { stopReason: "end_turn" } });
  if (m.method === "initialize") return send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, authMethods: [], agentInfo: { name: "stand-in-" + mode, version: "1" } } });
  if (m.method === "session/new") { cwd = p.cwd ?? cwd; return send({ id: m.id, result: { sessionId: `s-${process.pid}` } }); }
  if (m.method === "session/load" || m.method === "session/resume") { cwd = p.cwd ?? cwd; return send({ id: m.id, result: {} }); }
  if (m.method !== "session/prompt") return send({ id: m.id, result: {} });
  const s = p.sessionId, text = p.prompt.map((x) => x.text ?? "").join("\n"), n = ++turns; log(`prompt ${n} active=${cur?.n ?? "none"} ${text.slice(-60).replace(/\n/g, " ")}`);
  if (mode === "slow" && n === 1 && text.includes("Build the docs") && !text.includes("How many pages")) { cur = { id: m.id, n, at: Date.now() }; say(s, "Building the docs now."); return up(s, { sessionUpdate: "tool_call", toolCallId: `tool-${n}`, title: "npm run build:docs", kind: "execute", status: "in_progress", rawInput: { command: "npm run build:docs" } }); }
  if (mode === "count") { if (text.includes("restart")) { log("exit"); process.exit(1); } const f = /read (\w+\.txt)/.exec(text)?.[1] ?? "alpha.txt", id = `call_${++tool}`; up(s, { sessionUpdate: "tool_call", toolCallId: id, title: "Read " + f, kind: "read", status: "in_progress", locations: [{ path: cwd + "/" + f }] }); await sleep(300); up(s, { sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", content: [{ type: "content", content: { type: "text", text: "contents of " + f } }] }); say(s, `I read ${f}.`); return end(); }
  if (mode === "term") { if (n === 1) { up(s, { sessionUpdate: "terminal_update", terminalId: "build", command: "pnpm build --watch" }); chunk(s, "build", "build started\n"); await sleep(400); say(s, "The build is running."); return end(); }
    if (n === 2) { chunk(s, "build", "build finished in 9s\n"); up(s, { sessionUpdate: "terminal_update", terminalId: "build", exitStatus: { exitCode: 0 } }); chunk(s, "build", "late line\n"); up(s, { sessionUpdate: "tool_call", toolCallId: "r1", title: "Read notes.txt", kind: "read", status: "completed" }); say(s, "The build has finished."); return end(); }
    up(s, { sessionUpdate: "terminal_update", terminalId: "live", command: "pnpm test" }); for (let i = 1; i <= 8; i++) { chunk(s, "live", `test ${i} ok\n`); await sleep(400); } up(s, { sessionUpdate: "terminal_update", terminalId: "live", exitStatus: { exitCode: 0 } }); say(s, "All tests passed."); return end(); }
  if (mode === "edit") { if (text.includes("third line")) { fs.writeFileSync(cwd + "/.gitattributes", "* text eol=crlf\n"); fs.writeFileSync(cwd + "/notes.txt", "line one\nline two\nline three\n"); say(s, "I added the third line."); } else say(s, "Nothing to change."); return end(); }
  say(s, mode === "slow" ? "The docs folder has 3 pages." : "Done."); return end(); });
