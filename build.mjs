import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { readdirSync, rmSync } from "node:fs";
for (const p of readdirSync("src/packs")) {
  rmSync(`packs/${p}`, { recursive: true, force: true });
  await compilePack(`src/packs/${p}`, `packs/${p}`);
}
