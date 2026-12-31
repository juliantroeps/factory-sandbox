import { rm } from "node:fs/promises";
import { join } from "node:path";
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

/** What deleting the project would take with it, tickets in every status included. */
export const countProjectContents = (
  db: DatabaseSync,
  projectId: number,
): { tickets: number; attachments: number } =>
  db
    .prepare(
      `select count(distinct t.id) as tickets, count(a.id) as attachments
       from tickets t left join attachments a on a.ticket_id = t.id where t.project_id = ?`,
    )
    .get(projectId) as { tickets: number; attachments: number };

/** Deletes the project with its tickets and attachments, then their files. */
export const deleteProject = async (db: DatabaseSync, uploadDir: string, projectId: number) => {
  const ofProject = "ticket_id in (select id from tickets where project_id = ?)";
  let files: { storedName: string }[];
  // The connection is shared: no `await` until the transaction has ended.
  db.exec("begin");
  try {
    files = db
      .prepare(`select stored_name as storedName from attachments where ${ofProject}`)
      .all(projectId) as { storedName: string }[];
    db.prepare(`delete from attachments where ${ofProject}`).run(projectId);
    db.prepare("delete from tickets where project_id = ?").run(projectId);
    db.prepare("delete from projects where id = ?").run(projectId);
    db.exec("commit");
  } catch (err) {
    db.exec("rollback");
    throw err;
  }
  for (const { storedName } of files) {
    try {
      await rm(join(uploadDir, storedName), { force: true });
    } catch (err) {
      console.error(`Could not remove the file ${storedName} of a deleted project.`, err);
    }
  }
};
