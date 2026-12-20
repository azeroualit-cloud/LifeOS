import { writeFileSync } from "node:fs";
import { seedCatalog, legacyChoices } from "../compat.mjs";
import { applyCatalogOps, restoreCatalog } from "../catalog.mjs";

const base = seedCatalog([
  { id: "spesa", kind: "expense", label: "Spesa", items: [
    { id: "alimentari", label: "Alimentari", legacy: "Alimentari" },
    { id: "caffe", label: "Caffè", legacy: "Caffè" },
  ]},
  { id: "casa", kind: "expense", label: "Casa", items: [
    { id: "affitto", label: "Affitto", legacy: "Affitto", role: "rent" },
  ]},
  { id: "pay", kind: "income", label: "Entrate", items: [
    { id: "stipendio", label: "Stipendio", legacy: "Stipendio" },
    { id: "food-credit", label: "Buono spesa", legacy: "Alimentari" },
  ]},
], [{ id: "rule1", phrase: "Mercato locale", categoryId: "alimentari" }]);
const updated = applyCatalogOps(base, [
  { op: "rename", id: "alimentari", label: "Spesa al mercato" },
  { op: "move", id: "alimentari", groupId: "casa" },
  { op: "archive", id: "caffe", redirectTo: "alimentari" },
  { op: "add", id: "progetto", groupId: "spesa", label: "Progetto sintetico" },
]);
const restored = restoreCatalog(base, updated);
const envelope = (revision, doc) => ({ data: { revision, doc, canUndo: revision > 0 } });
const fixtures = {
  base: envelope(0, base),
  updated: envelope(1, updated),
  restored: envelope(2, restored),
  expectedLegacy: legacyChoices(updated),
};
writeFileSync(process.argv[2], JSON.stringify(fixtures));
