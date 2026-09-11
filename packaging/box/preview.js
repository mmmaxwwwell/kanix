// Tiny static file server + livereload watcher.
// Usage:
//   Terminal 1: npm run watch     (regenerates SVGs on save)
//   Terminal 2: npm run preview   (serves output/ at :8765 with auto-reload)
// Then open http://localhost:8765/

const http = require("http");
const fs = require("fs");
const path = require("path");
const livereload = require("livereload");

const OUTPUT_DIR = path.join(__dirname, "output");
const PORT = 8765;
const LR_PORT = 35729;

const lrServer = livereload.createServer({ port: LR_PORT });
lrServer.watch(OUTPUT_DIR);

const mime = {
  ".html": "text/html",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".css": "text/css",
  ".js": "application/javascript",
};

const lrSnippet = `<script src="http://localhost:${LR_PORT}/livereload.js"></script>`;

http
  .createServer((req, res) => {
    const url = req.url === "/" ? "/index.html" : req.url;
    const filePath = path.join(OUTPUT_DIR, url);
    if (!filePath.startsWith(OUTPUT_DIR)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
      if (ext === ".html") {
        res.end(data.toString().replace("</body>", `${lrSnippet}</body>`));
      } else {
        res.end(data);
      }
    });
  })
  .listen(PORT, () => {
    console.log(`Preview at http://localhost:${PORT}/`);
    console.log(`LiveReload watching ${OUTPUT_DIR} on :${LR_PORT}`);
  });
