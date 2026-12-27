// Локальный сервер без зависимостей: npm start
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
try {
  process.loadEnvFile(path.join(root, ".env")); // ключ для ИИ-справки, если он нужен (Node.js 20.12 и новее)
} catch {
  // файла .env нет: приложение работает без ИИ-модуля
}
const assistant = require("../api/assistant");
const port = Number(process.env.PORT) || 8000;
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".csv": "text/csv" };

http
  .createServer((req, res) => {
    if (req.url.split("?")[0] === "/api/assistant") return assistant(req, res);
    let name;
    try {
      name = decodeURIComponent(req.url.split("?")[0]);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const target = path.join(root, name === "/" ? "index.html" : name);
    const type = types[path.extname(target)];
    if (!type || !target.startsWith(root + path.sep)) {
      res.writeHead(404).end("Не найдено");
      return;
    }
    fs.readFile(target, (err, data) => {
      if (err) return res.writeHead(404).end("Не найдено");
      res.writeHead(200, { "Content-Type": type + "; charset=utf-8" }).end(data);
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`TRACE Lite: http://localhost:${port}`));
