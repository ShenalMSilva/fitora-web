import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createAdminUserFromEnvironment } from "../src/lib/store";

async function main() {
  try {
    if (existsSync(".env.local")) {
      const local = parseEnv(readFileSync(".env.local", "utf8"));
      if (process.env.FITORA_ADMIN_EMAIL === undefined && local.FITORA_ADMIN_EMAIL !== undefined) process.env.FITORA_ADMIN_EMAIL = local.FITORA_ADMIN_EMAIL;
      if (process.env.FITORA_ADMIN_PASSWORD === undefined && local.FITORA_ADMIN_PASSWORD !== undefined) process.env.FITORA_ADMIN_PASSWORD = local.FITORA_ADMIN_PASSWORD;
    }
    const result = await createAdminUserFromEnvironment();
    console.log(result.message);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Could not prepare the admin account.");
    process.exitCode = 1;
  }
}

void main();
