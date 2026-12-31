// stand-in tailscale: one Serve config per account, every call logged with its caller's kind of question
const FS = require("node:fs"), P = require("node:path"), D = process.env.TS_DIR, a = process.argv.slice(2);
if (!D) { console.error("no TS_DIR"); process.exit(1); }
const active = FS.readFileSync(P.join(D, "active"), "utf8").trim(), name = `desktop.${active}`, f = P.join(D, `serve-${active}.json`), cfg = FS.existsSync(f) ? JSON.parse(FS.readFileSync(f, "utf8")) : {};
FS.appendFileSync(P.join(D, "calls"), `${Date.now()} ${active} ${a.join(" ")}\n`);
if (a[0] === "status") console.log(JSON.stringify({ BackendState: "Running", Self: { DNSName: `${name}.`, TailscaleIPs: [active.startsWith("home") ? "100.90.1.2" : "100.91.1.2"], CapMap: { https: null } } }));
else if (a[0] === "serve" && a[1] === "status") console.log(JSON.stringify(cfg));
else if (a[0] === "serve") { const port = a.find((x) => x.startsWith("--https=")).slice(8); if (a.at(-1) === "off") FS.rmSync(f, { force: true }); else FS.writeFileSync(f, JSON.stringify({ TCP: { [port]: { HTTPS: true } }, Web: { [`${name}:${port}`]: { Handlers: { "/": { Proxy: a.at(-1) } } } } })); }
else if (a[0] === "debug") console.log("{}");
