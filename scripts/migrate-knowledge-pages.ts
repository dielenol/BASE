import { getPool } from "../src/db/client";
import { migrateKnowledgePages } from "../src/modules/knowledge/migration";

const apply = process.argv.includes("--apply");
const summary = await migrateKnowledgePages({ apply });
console.log(JSON.stringify(summary, null, 2));
await getPool().end();
