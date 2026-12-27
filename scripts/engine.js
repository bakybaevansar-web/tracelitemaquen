// Загружает те же файлы расчёта, что и страница, чтобы оценки в скриптах и интерфейсе совпадали.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const files = [
  "config",
  "format",
  "cities",
  "csv",
  "scoring",
  "network",
  "model",
  "money",
  "state",
  "answers",
];
const code = files.map((f) => fs.readFileSync(path.join(root, "js", f + ".js"), "utf8")).join("\n");
const names =
  "W, RULES, DAY, H, BENCHMARK, CHECK, LEGIT, parse, score, accounts, accountReasons, chains, groups, runModel, level, " +
  "resultsCsv, decodeFile, markHeld, heldAccounts, byPriority, momentScore, analyse, findOp, reply, topicAnswer, TOPICS";

module.exports = { root, ...new Function(`${code}\nreturn { ${names} };`)() };
