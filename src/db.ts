import { DatabaseSync } from "node:sqlite";

// Every table goes here. It runs at each start, so only `create ... if not exists`.
const schema = `
  pragma foreign_keys = on;
  create table if not exists projects (id integer primary key, name text not null, key text not null unique, created_at text not null default current_timestamp);
`;

/** Opens the database at `path` (`:memory:` in tests) and applies the schema. */
export const openDb = (path: string) => {
  const db = new DatabaseSync(path);
  db.exec(schema);
  return db;
};
