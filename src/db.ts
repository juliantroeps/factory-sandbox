import { DatabaseSync } from "node:sqlite";

// Every table goes here. It runs at each start, so only `create ... if not exists`.
// Columns added later also get an upgrade step in `openDb`, for database files made before.
const schema = `
  pragma foreign_keys = on;
  create table if not exists projects (id integer primary key, name text not null, key text not null unique, created_at text not null default current_timestamp, last_deleted_number integer not null default 0);
  create table if not exists former_keys (key text primary key, project_id integer not null references projects(id));
  create table if not exists tickets (id integer primary key, project_id integer not null references projects(id), number integer not null, title text not null, description text not null default '', status text not null default 'Backlog', priority text, created_at text not null default current_timestamp, unique (project_id, number));
  create table if not exists attachments (id integer primary key, ticket_id integer not null references tickets(id), name text not null, stored_name text not null unique, size integer not null, created_at text not null default current_timestamp);
`;

/** Opens the database at `path` (`:memory:` in tests) and applies the schema. */
export const openDb = (path: string) => {
  const db = new DatabaseSync(path);
  db.exec(schema);
  const columns = db.prepare("pragma table_info(tickets)").all() as { name: string }[];
  if (!columns.some((c) => c.name === "status")) {
    db.exec("alter table tickets add column status text not null default 'Backlog'");
  }
  if (!columns.some((c) => c.name === "priority")) {
    db.exec("alter table tickets add column priority text");
  }
  const projectColumns = db.prepare("pragma table_info(projects)").all() as { name: string }[];
  if (!projectColumns.some((c) => c.name === "last_deleted_number")) {
    db.exec("alter table projects add column last_deleted_number integer not null default 0");
  }
  return db;
};
