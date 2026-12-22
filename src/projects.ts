import type { DatabaseSync } from "node:sqlite";

export type Project = { id: number; name: string; key: string };

export const listProjects = (db: DatabaseSync): Project[] =>
  db.prepare("select id, name, key from projects order by id").all() as Project[];

export const createProject = (db: DatabaseSync, input: { name: string; key: string }) => {
  db.prepare("insert into projects (name, key) values (?, ?)").run(input.name, input.key);
};
