import type { DatabaseSync } from "node:sqlite";

export type Project = { id: number; name: string; key: string };

export type ProjectWithOpenTickets = Project & { openTickets: number };

export const listProjects = (db: DatabaseSync): ProjectWithOpenTickets[] =>
  db
    .prepare(
      `select p.id, p.name, p.key,
        (select count(*) from tickets t where t.project_id = p.id and t.status <> 'Done') as openTickets
       from projects p order by p.id`,
    )
    .all() as ProjectWithOpenTickets[];

export const createProject = (db: DatabaseSync, input: { name: string; key: string }) => {
  db.prepare("insert into projects (name, key) values (?, ?)").run(input.name, input.key);
};

export const validateProject = (
  db: DatabaseSync,
  input: { name: string; key: string },
): string | null => {
  if (input.name === "") return "Name is required.";
  if (!/^[A-Z]{2,6}$/.test(input.key)) return "Key must be 2 to 6 capital letters (A–Z).";
  const taken = db.prepare("select 1 from projects where key = ?").get(input.key);
  if (taken) return `Key ${input.key} is already in use.`;
  return null;
};

export const getProjectByKey = (db: DatabaseSync, key: string): Project | undefined =>
  db.prepare("select id, name, key from projects where key = ?").get(key) as Project | undefined;
