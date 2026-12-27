import { DatabaseSync } from "node:sqlite";

// Every table goes here. It runs at each start, so only `create ... if not exists`.
const schema = `
  pragma foreign_keys = on;
  create table if not exists projects (id integer primary key, name text not null, key text not null unique, created_at text not null default current_timestamp);
  create table if not exists tickets (id integer primary key, project_id integer not null references projects(id), number integer not null, title text not null, description text not null default '', created_at text not null default current_timestamp, unique (project_id, number));
  create table if not exists attachments (id integer primary key, ticket_id integer not null references tickets(id), name text not null, stored_name text not null unique, size integer not null, created_at text not null default current_timestamp);
`;

/** Opens the database at `path` (`:memory:` in tests) and applies the schema. */
export const openDb = (path: string) => {
  const db = new DatabaseSync(path);
  db.exec(schema);
  return db;
};
