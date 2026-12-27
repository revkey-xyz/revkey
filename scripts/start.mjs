// npm start: runs the standalone build the way the Docker image does. Next puts static files and public/ outside of it, so copy them first.
import { cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = process.env.NEXT_DIST_DIR || ".next";
const out = join(root, dist, "standalone");
if (!existsSync(join(out, "server.js"))) {
  console.error("There is no build yet. Run: npm run build");
  process.exit(1);
}
cpSync(join(root, dist, "static"), join(out, dist, "static"), { recursive: true });
cpSync(join(root, "public"), join(out, "public"), { recursive: true });
process.env.PORT ??= "7720";
process.env.HOSTNAME ??= "127.0.0.1";
await import(pathToFileURL(join(out, "server.js")).href);
