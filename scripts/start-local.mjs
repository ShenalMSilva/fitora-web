import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseEnv } from "node:util";

const require = createRequire(import.meta.url);
const mode = process.argv[2];
if (mode !== "dev" && mode !== "start") throw new Error("Choose dev or start.");
const env = { ...process.env };
if (existsSync(".env.local")) {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  if (Object.hasOwn(local, "OPENAI_API_KEY")) env.OPENAI_API_KEY = local.OPENAI_API_KEY;
}
const next = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode,
  "--hostname", "127.0.0.1", ...process.argv.slice(3)], { env, stdio: "inherit" });
next.on("error", error => { console.error(error.message); process.exitCode = 1; });
next.on("exit", code => { process.exitCode = code ?? 1; });
