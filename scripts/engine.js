// Загружает те же файлы расчёта, что и страница, чтобы оценки в скриптах и интерфейсе совпадали.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const files = ["config", "cities", "csv", "scoring", "network", "model", "money", "attacks"];
const code = files.map((f) => fs.readFileSync(path.join(root, "js", f + ".js"), "utf8")).join("\n");

module.exports = {
  root,
  ...new Function(
    code +
      "\nreturn { W, RULES, parse, score, accounts, accountReasons, chains, groups, runModel, level, resultsCsv, decodeFile, parseTime, parseAmount, markHeld, heldAccounts, byPriority, momentScore, ATTACKS, runAttacks };",
  )(),
};
