import type { DatabaseSync } from "node:sqlite";
import { removeStoredFiles } from "./attachments";

export const STATUSES = ["Backlog", "Todo", "In Progress", "Done"] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ["Urgent", "High", "Medium", "Low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export type Ticket = {
  id: number;
  projectId: number;
  projectName: string;
  number: number;
  title: string;
  description: string;
  /** The `KEY-N` reference. */
  key: string;
  status: Status;
  /** `null` means no priority. */
  priority: Priority | null;
  /** The UTC date the ticket was created, as `YYYY-MM-DD`. */
  createdOn: string;
};

export const validateTicket = (input: { title: string }): string | null =>
  input.title === "" ? "Title is required." : null;

/** Lowercase, hyphenated form of a title. Emojis are left out, and the result can be `""`. */
export const slugify = (title: string): string =>
  title
    // Before NFKD, which would turn emojis such as ℹ️ and ™️ into letters.
    .replace(/\p{Extended_Pictographic}/gu, "-")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const createTicket = (
  db: DatabaseSync,
  projectId: number,
  input: { title: string; description: string },
) => {
  // Above every number in use and every deleted one, so none is given out twice.
  db.prepare(
    "insert into tickets (project_id, number, title, description) select ?, max(coalesce(max(number), 0), coalesce((select last_deleted_number from projects where id = ?), 0)) + 1, ?, ? from tickets where project_id = ?",
  ).run(projectId, projectId, input.title, input.description, projectId);
};

export const validateStatus = (value: string): string | null =>
  (STATUSES as readonly string[]).includes(value)
    ? null
    : `Status must be ${STATUSES.slice(0, -1).join(", ")} or ${STATUSES[STATUSES.length - 1]}.`;

export const setTicketStatus = (db: DatabaseSync, id: number, status: Status) => {
  db.prepare("update tickets set status = ? where id = ?").run(status, id);
};

/** `""` means no priority. */
export const validatePriority = (value: string): string | null =>
  value === "" || (PRIORITIES as readonly string[]).includes(value)
    ? null
    : `Priority must be ${PRIORITIES.slice(0, -1).join(", ")}, ${PRIORITIES[PRIORITIES.length - 1]} or none.`;

export const setTicketPriority = (db: DatabaseSync, id: number, priority: Priority | null) => {
  db.prepare("update tickets set priority = ? where id = ?").run(priority, id);
};

export const updateTicket = (
  db: DatabaseSync,
  id: number,
  input: { title: string; description: string },
) => {
  db.prepare("update tickets set title = ?, description = ? where id = ?").run(
    input.title,
    input.description,
    id,
  );
};

/** Deletes the ticket with its attachments, then their files. */
export const deleteTicket = async (db: DatabaseSync, uploadDir: string, ticket: Ticket) => {
  let files: { storedName: string }[];
  // The connection is shared: no `await` until the transaction has ended.
  db.exec("begin");
  try {
    files = db
      .prepare("select stored_name as storedName from attachments where ticket_id = ?")
      .all(ticket.id) as { storedName: string }[];
    db.prepare("delete from attachments where ticket_id = ?").run(ticket.id);
    db.prepare("delete from tickets where id = ?").run(ticket.id);
    db.prepare(
      "update projects set last_deleted_number = max(last_deleted_number, ?) where id = ?",
    ).run(ticket.number, ticket.projectId);
    db.exec("commit");
  } catch (err) {
    db.exec("rollback");
    throw err;
  }
  await removeStoredFiles(
    uploadDir,
    files.map((f) => f.storedName),
    "ticket",
  );
};

/** SQL rank: Urgent first; null and unknown values last. */
const PRIORITY_RANK = `case t.priority ${PRIORITIES.map((p, i) => `when '${p}' then ${i}`).join(" ")} else ${PRIORITIES.length} end`;

export const listTickets = (db: DatabaseSync, projectId: number): Ticket[] =>
  db
    .prepare(
      `select t.id, t.project_id as projectId, t.number, t.title, t.description, t.status, t.priority,
              p.key || '-' || t.number as key, date(t.created_at) as createdOn,
              p.name as projectName
       from tickets t join projects p on p.id = t.project_id
       where t.project_id = ? order by ${PRIORITY_RANK}, t.number`,
    )
    .all(projectId) as Ticket[];

const REF = /^([A-Z]{2,6})-([1-9][0-9]*)$/;

export const getTicketByRef = (db: DatabaseSync, ref: string): Ticket | undefined => {
  const m = REF.exec(ref);
  if (!m) return undefined;
  return db
    .prepare(
      `select t.id, t.project_id as projectId, t.number, t.title, t.description, t.status, t.priority,
              p.key || '-' || t.number as key, date(t.created_at) as createdOn,
              p.name as projectName
       from tickets t join projects p on p.id = t.project_id
       where (p.key = :key or p.id = (select project_id from former_keys where key = :key))
         and t.number = :number`,
    )
    .get({ key: m[1] as string, number: Number(m[2]) }) as Ticket | undefined;
};
