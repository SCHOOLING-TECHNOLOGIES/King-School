import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("src");
const extensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const matches = [];
const serverFiles = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath);
      continue;
    }
    if (!extensions.has(path.extname(entry.name))) continue;
    const relative = path.relative(process.cwd(), fullPath);
    if (relative.endsWith(".server.ts") || relative.endsWith(".server.tsx")) serverFiles.push(relative);
    const content = await readFile(fullPath, "utf8");
    content.split("\n").forEach((line, index) => {
      if (line.includes("@tanstack/react-start") || /from\s*["'][^"']*\.server(?:\.ts)?["']/.test(line) ||
          /import\s*\(\s*["'][^"']*\.server(?:\.ts)?["']/.test(line)) {
        matches.push(`${relative}:${index + 1}: ${line.trim()}`);
      }
    });
  }
}

await walk(root);
process.stdout.write("Server-only source files:\n");
for (const file of serverFiles) process.stdout.write(`  ${file}\n`);
process.stdout.write("Start/server-only import references:\n");
for (const line of matches) process.stdout.write(`  ${line}\n`);
process.stdout.write(`TOTAL server files: ${serverFiles.length}; import references: ${matches.length}\n`);
