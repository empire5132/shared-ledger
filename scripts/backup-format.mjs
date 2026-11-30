// Upgrade legacy text category IDs without changing entry snapshots or amounts.
export function normalizeBackup(input) {
  const backup = structuredClone(input);
  if (!["shared-ledger-v1", "shared-ledger-v2"].includes(backup.format) || backup.settings?.length !== 1 || !Array.isArray(backup.categories) || !Array.isArray(backup.entries))
    throw Error("Unsupported backup format.");
  const legacy = backup.format === "shared-ledger-v1";
  const ids = new Map();
  backup.categories = backup.categories.map((category, index) => {
    const id = legacy ? index + 1 : category.id;
    if (!Number.isSafeInteger(id) || id <= 0 || ids.has(category.id)) throw Error("Invalid or duplicate category ID.");
    ids.set(category.id, id);
    let mode = category.name_mode || "custom";
    if (legacy && category.id === "all-a" && ["小 A 全出", "Alice 全出"].includes(category.name)) mode = "participant_a_full";
    if (legacy && category.id === "all-b" && ["小 B 全出", "Bob 全出"].includes(category.name)) mode = "participant_b_full";
    if (!["custom", "participant_a_full", "participant_b_full"].includes(mode)) throw Error("Invalid category name mode.");
    return {...category, id, name_mode: mode};
  });
  backup.entries = backup.entries.map(entry => {
    if (!ids.has(entry.category_id)) throw Error("Entry references an unknown category.");
    return {...entry, category_id: ids.get(entry.category_id)};
  });
  backup.format = "shared-ledger-v2";
  return backup;
}
