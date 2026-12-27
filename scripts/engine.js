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
  "attacks",
  "state",
  "answers",
  "journal",
];
const code = files.map((f) => fs.readFileSync(path.join(root, "js", f + ".js"), "utf8")).join("\n");
const names =
  "W, RULES, BENCHMARK, CHECK, LEGIT, parse, score, accounts, accountReasons, chains, groups, runModel, level, resultsCsv, decodeFile, " +
  "markHeld, heldAccounts, byPriority, momentScore, runAttacks, analyse, findOp, reply, topicAnswer, topicsFor, sha256, addRecord, brokenRecord, journalCsv, ruleFeedback, setStatus, records: () => journal";

module.exports = { root, ...new Function(`${code}\nreturn { ${names} };`)() };
