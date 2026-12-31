import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const sentinel = process.env.KS_SERVICE_ROLE_SENTINEL;
if (!sentinel) {
  throw new Error("KS_SERVICE_ROLE_SENTINEL is required for the client-bundle check.");
}

const forbiddenMarkers = [
  { label: "server key sentinel", value: sentinel },
  { label: "server-only environment variable name", value: "SUPABASE_SERVICE_ROLE_KEY" },
  { label: "server admin client factory", value: "createSupabaseAdminClient" },
];

const candidates = [
  ".output/public",
  ".vercel/output/static",
  "dist/client",
];
const roots = [];
for (const candidate of candidates) {
  try {
    if ((await stat(candidate)).isDirectory()) roots.push(candidate);
  } catch {
    // Output directory not used by this build target.
  }
}
if (roots.length === 0) {
  throw new Error(
    "No known browser output directory found. Update this check for the current TanStack/Nitro output before allowing CI to pass.",
  );
}

const extensions = new Set([".js", ".mjs", ".cjs", ".html", ".json", ".css", ".map"]);
const matches = [];
let scanned = 0;

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath);
      continue;
    }
    if (!entry.isFile() || !extensions.has(path.extname(entry.name))) continue;
    const content = await readFile(fullPath, "utf8");
    scanned += 1;
    for (const marker of forbiddenMarkers) {
      if (content.includes(marker.value)) {
        matches.push(`${fullPath} (${marker.label})`);
      }
    }
  }
}

for (const root of roots) await walk(root);
if (scanned === 0) {
  throw new Error("The browser output directory contained no inspectable assets.");
}
if (matches.length > 0) {
  throw new Error(
    `Server-only Supabase material found in browser assets: ${matches.join(", ")}`,
  );
}

console.log(`Client bundle check passed: ${scanned} browser assets inspected; all server-only markers absent.`);
