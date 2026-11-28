import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const revision = "a2489ea";
const base = `https://huggingface.co/Xenova/segformer_b0_clothes/resolve/${revision}`;
const directory = path.resolve(process.env.FITORA_DATA_DIR || "data", "models", "segformer-clothes");
const names = ["preprocessor_config.json", "onnx/model.onnx", "config.json"];

async function setup() {
  await mkdir(path.join(directory, "onnx"), { recursive: true });
  for (const name of names) {
    const response = await fetch(`${base}/${name}`, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Could not download ${name} (HTTP ${response.status}).`);
    const filename = path.join(directory, name);
    const incomplete = `${filename}.${process.pid}.part`;
    try {
      await writeFile(incomplete, Buffer.from(await response.arrayBuffer()), { flag: "wx" });
      await rename(incomplete, filename);
    } finally {
      await rm(incomplete, { force: true });
    }
  }
  console.log(`Automatic masking model saved to ${directory}.`);
}
setup().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
