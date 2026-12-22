import { DatabaseSync } from "node:sqlite";

// Every table goes here. It runs at each start, so only `create ... if not exists`.
const schema = `
  pragma foreign_keys = on;
`;

/** Opens the database at `path` (`:memory:` in tests) and applies the schema. */
export const openDb = (path: string) => {
  const db = new DatabaseSync(path);
  db.exec(schema);
  return db;
};
