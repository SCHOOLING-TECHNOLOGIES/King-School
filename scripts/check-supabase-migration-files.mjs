import { readdirSync } from "node:fs";
import { join } from "node:path";

const directory = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(directory, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
  .map((entry) => entry.name)
  .sort();

if (files.length === 0) {
  console.error("Aucune migration SQL trouvée dans supabase/migrations.");
  process.exit(1);
}

const invalid = files.filter((name) => !/^\d{14}_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/.test(name));
const versions = files.map((name) => name.slice(0, 14));
const duplicates = versions.filter((version, index) => versions.indexOf(version) !== index);

if (invalid.length || duplicates.length) {
  if (invalid.length) console.error("Noms de migration non conformes (format attendu YYYYMMDDHHMMSS_nom.sql) :", invalid);
  if (duplicates.length) console.error("Versions de migration dupliquées :", [...new Set(duplicates)]);
  process.exit(1);
}

console.log(`OK — ${files.length} migrations Supabase, identifiants uniques sur 14 chiffres.`);
