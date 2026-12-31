import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function createFixtureServer(port, originLabel) {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    if (reqUrl.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true, origin: originLabel, port }));
      return;
    }
    if (reqUrl.pathname === "/download-test.txt") {
      const content = `CRBrowser fixture download (${originLabel}) - ${new Date().toISOString()}\n`;
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'attachment; filename="crb-download-test.txt"',
        "Cache-Control": "no-store",
      });
      res.end(content);
      return;
    }
    const rel = reqUrl.pathname === "/" ? "index.html" : reqUrl.pathname.replace(/^\/+/, "");
    const safePath = path.normalize(path.join(publicDir, rel));
    if (!safePath.startsWith(publicDir) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(safePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(safePath).pipe(res);
  });
}

const s1 = createFixtureServer(19401, "origin-a");
const s2 = createFixtureServer(19402, "origin-b");

await Promise.all([
  new Promise((resolve) => s1.listen(19401, "127.0.0.1", resolve)),
  new Promise((resolve) => s2.listen(19402, "127.0.0.1", resolve)),
]);
console.log("FIXTURE_READY http://127.0.0.1:19401 http://127.0.0.1:19402");

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    s1.close();
    s2.close();
    process.exit(0);
  });
}
