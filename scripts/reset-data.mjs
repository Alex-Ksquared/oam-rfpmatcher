// Deletes the embedded demo database and stored files so the next start reseeds them.
import { rm } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? process.env.DATA_DIR ?? ".data");
if (!path.basename(dir).startsWith(".data") || path.dirname(dir) !== process.cwd()) {
  console.error(`Refusing to delete ${dir}. Only .data folders inside this project can be reset.`);
  process.exit(1);
}
await rm(dir, { recursive: true, force: true });
console.log(`Removed ${dir}`);
