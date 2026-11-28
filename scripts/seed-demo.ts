import { randomBytes } from "node:crypto";
import { registerCustomer, storeDb } from "../src/lib/store";
async function main() {
  if (process.env.NODE_ENV !== "development" || process.env.FITORA_ALLOW_DEMO_SEED !== "1" || !process.env.FITORA_DATA_DIR) {
    throw new Error("Set NODE_ENV=development, FITORA_ALLOW_DEMO_SEED=1 and a dedicated FITORA_DATA_DIR.");
  }
  const email = process.env.FITORA_DEMO_EMAIL;
  if (!email) throw new Error("Set FITORA_DEMO_EMAIL to a development address.");
  const password = process.env.FITORA_DEMO_PASSWORD ?? randomBytes(24).toString("base64url");
  const user = await registerCustomer("FITORA Demo", email, password);
  if (process.env.FITORA_DEMO_SUPER_ADMIN === "1") storeDb().prepare("UPDATE StoreUser SET role='SUPER_ADMIN' WHERE id=?").run(user.id);
  console.log("Demo created without overwriting accounts.");
  if (!process.env.FITORA_DEMO_PASSWORD) console.log("Development password:", password);
}
void main();
