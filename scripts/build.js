// Из data/transactions.csv создаёт: js/demo-data.js, results.csv и dist/trace-lite.html (всё в одном файле).
const fs = require("fs");
const path = require("path");
const { root, parse, score, level, resultsCsv } = require("./engine");

const file = (...p) => path.join(root, ...p);
const csv = fs.readFileSync(file("data", "transactions.csv"), "utf8");
const tx = score(parse(csv));

fs.writeFileSync(
  file("js", "demo-data.js"),
  "// Создан командой npm run build из data/transactions.csv, вручную не менять.\n" +
    "const DEMO_CSV = " +
    JSON.stringify(csv) +
    ";\n",
);
fs.writeFileSync(file("results.csv"), resultsCsv(tx));

const read = (p) => fs.readFileSync(file(p), "utf8");
const page = read("index.html")
  // В одном файле скрипты встроены в страницу, поэтому политика для отдельных файлов к нему не подходит.
  .replace(/<!-- Страница не обращается.+?-->\n<meta http-equiv="Content-Security-Policy".+?>\n/s, "")
  .replace(
    /<link rel="stylesheet" href="(.+?)">/,
    (_, p) =>
      `<style>\n${read(p).replace(/url\("\.\.\/(fonts\/.+?)"\)/g, (_, font) => `url("data:font/woff2;base64,${fs.readFileSync(file(font)).toString("base64")}")`)}</style>`,
  )
  .replace(/<script src="(.+?)"><\/script>/g, (_, p) => `<script>\n${read(p)}</script>`);
fs.mkdirSync(file("dist"), { recursive: true });
fs.writeFileSync(file("dist", "trace-lite.html"), page);

const count = (l) => tx.filter((t) => level(t.score) === l).length;
console.log(
  `Операций: ${tx.length}. Высокий риск: ${count("высокий")}, средний: ${count("средний")}, низкий: ${count("низкий")}.`,
);
