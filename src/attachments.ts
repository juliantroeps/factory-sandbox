import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

export type Attachment = {
  id: number;
  ticketId: number;
  /** The name the client sent. Display only, never part of a path. */
  name: string;
  /** The random file name inside the upload folder. */
  storedName: string;
  size: number;
};

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const TOO_LARGE_MESSAGE = "File must be 10 MB or smaller.";

export const validateAttachment = (file: File): { message: string; status: 400 | 413 } | null => {
  if (file.size === 0) return { message: "The file is empty.", status: 400 };
  if (file.size > MAX_ATTACHMENT_BYTES) return { message: TOO_LARGE_MESSAGE, status: 413 };
  return null;
};

export const storeAttachment = async (
  db: DatabaseSync,
  uploadDir: string,
  ticketId: number,
  file: File,
) => {
  const storedName = randomUUID();
  const path = join(uploadDir, storedName);
  await writeFile(path, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
  try {
    db.prepare(
      "insert into attachments (ticket_id, name, stored_name, size) values (?, ?, ?, ?)",
    ).run(ticketId, file.name, storedName, file.size);
  } catch (err) {
    await rm(path, { force: true });
    throw err;
  }
};

const columns = "id, ticket_id as ticketId, name, stored_name as storedName, size";

/** Removes the files of a deleted `owner`. A file that can't be removed is logged and left behind. */
export const removeStoredFiles = async (
  uploadDir: string,
  storedNames: string[],
  owner: "project" | "ticket",
) => {
  for (const storedName of storedNames) {
    try {
      await rm(join(uploadDir, storedName), { force: true });
    } catch (err) {
      console.error(`Could not remove the file ${storedName} of a deleted ${owner}.`, err);
    }
  }
};

export const listAttachments = (db: DatabaseSync, ticketId: number): Attachment[] =>
  db
    .prepare(`select ${columns} from attachments where ticket_id = ? order by id`)
    .all(ticketId) as Attachment[];

export const getAttachment = (
  db: DatabaseSync,
  ticketId: number,
  id: number,
): Attachment | undefined =>
  db
    .prepare(`select ${columns} from attachments where ticket_id = ? and id = ?`)
    .get(ticketId, id) as Attachment | undefined;

/** A header that always saves the file, whatever characters the name has. */
export const contentDisposition = (name: string): string => {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
};
