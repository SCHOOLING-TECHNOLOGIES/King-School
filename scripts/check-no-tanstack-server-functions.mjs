import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("src");
const extensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const patterns = [
  ["createServerFn", /\bcreateServerFn\s*\(/g],
  ["useServerFn", /\buseServerFn\s*\(/g],
];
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
    for (const [label, pattern] of patterns) {
      for (const match of content.matchAll(pattern)) {
        found.push({ file: path.relative(process.cwd(), fullPath), kind: label, match: match[0] });
      }
    }
  }
}

await walk(root);
if (found.length) {
  for (const item of found) process.stderr.write(`Legacy TanStack server call: ${item.file}: ${item.kind} ${item.match}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write("PASS TanStack server-function scan — no createServerFn/useServerFn remains in src\n");
}
