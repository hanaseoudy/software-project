// Checks that every requirement in requirements.json (from Final_ SP1_Reviewed_Requirements.xlsx,
// Mandatory and Bonus sheets) has at least one Playwright test whose title starts with its ID.
// Usage: npm run coverage
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const requirements = JSON.parse(readFileSync(new URL("../requirements.json", import.meta.url), "utf8"));
const testsDir = new URL("../tests/", import.meta.url);
const titles = [];
for (const file of readdirSync(testsDir).filter((f) => f.endsWith(".spec.ts"))) {
  const text = readFileSync(join(testsDir.pathname.replace(/^\/([A-Za-z]:)/, "$1"), file), "utf8");
  for (const match of text.matchAll(/\btest(?:\.(?:fixme|skip))?\(\s*["'`]([^"'`]+)["'`]/g)) {
    titles.push({ file, title: match[1], pending: /test\.(fixme|skip)\(/.test(match[0]) });
  }
}

const idsIn = (title) => title.split(":")[0].split(/[\s,/]+/).filter(Boolean);
let missing = 0;
for (const req of requirements) {
  const tests = titles.filter((t) => idsIn(t.title).includes(req.id));
  if (tests.length === 0) {
    missing++;
    console.log(`MISSING  ${req.id} (${req.sheet})`);
  }
}
console.log(`\n${requirements.length - missing}/${requirements.length} requirements have at least one test.`);
process.exit(missing ? 1 : 0);
