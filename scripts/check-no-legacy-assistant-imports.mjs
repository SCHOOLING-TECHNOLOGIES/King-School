import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("src");
const extensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const pattern = /(?:from\s*|import\s*\()\s*["'][^"']*assistant\.functions(?:\.ts)?["']/g;
const found = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath);
      continue;
    }
    if (!extensions.has(path.extname(entry.name))) continue;
    const content = await readFile(fullPath, "utf8");
    for (const match of content.matchAll(pattern)) {
      found.push({ file: path.relative(process.cwd(), fullPath), import: match[0] });
    }
  }
}

await walk(root);
if (found.length) {
  for (const item of found) {
    process.stderr.write(`Legacy Kin Assistant import: ${item.file}: ${item.import}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write("PASS legacy Kin Assistant TanStack import scan — no callers remain\n");
}
