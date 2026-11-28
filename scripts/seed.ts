import { catalogue } from "../src/lib/db";
import { storeDb } from "../src/lib/store";
storeDb();
console.log(`SQLite initialized with ${catalogue().length} products.`);
