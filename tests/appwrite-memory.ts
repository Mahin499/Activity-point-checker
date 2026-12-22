import { createHash } from "node:crypto";
import {
  AppwriteException,
  Permission,
  Role,
  type Storage,
  type TablesDB,
} from "node-appwrite";
import { bucketId, databaseId } from "../lib/config";
import { version } from "../lib/catalog";
import { model } from "../lib/groq";
import { searchModel } from "../lib/event-search";
import { dataset } from "../scripts/rule-dataset";

export const scanKey = (hash: string, generation = 6) =>
  createHash("sha256")
    .update(
      "assessment-v" + generation + ":" + version + model + searchModel + hash,
    )
    .digest("hex");

const tableNames = [
  "students",
  "scans",
  "events",
  "research",
  "issuers",
  "limits",
  "rules",
  "roles",
  "ledger","faculty","sfa_codes","assignments","rosters","verifications","verification_history","sfa_inbox","sfa_audit","faculty_applications","faculty_ids",
  "nptel_courses","nptel_recommendations","nptel_bookmarks","nptel_tracking","nptel_sync_logs","nptel_reminders",
  "event_submissions","event_assessments","event_sources","event_uncertain",
] as const;

type TableName = (typeof tableNames)[number];
type StoredRow = { payload: string; version: number; updatedAt: string };
type StoredFile = {
  permissions: string[];
  bytes: Buffer;
  owner: string;
};
type TxState = {
  reads: Map<string, number>;
  writes: Map<string, string | null>;
};

const keyOf = (tableId: string, rowId: string) => `${tableId}\0${rowId}`;

function parseQueries(queries: string[] = []) {
  let limit = 25;
  let cursorAfter = "";
  for (const raw of queries) {
    const q = JSON.parse(raw) as { method?: string; values?: unknown[] };
    if (q.method === "limit" && typeof q.values?.[0] === "number")
      limit = q.values[0];
    if (q.method === "cursorAfter" && typeof q.values?.[0] === "string")
      cursorAfter = q.values[0];
  }
  return { limit, cursorAfter };
}

/**
 * In-memory test double for Appwrite TablesDB and Storage enforcing project permissions,
 * longtext payload serialization, and optimistic transaction commit checks.
 */
export class MemoryAppwrite {
  private rows = new Map<TableName, Map<string, StoredRow>>(
    tableNames.map((t) => [t, new Map()]),
  );
  private files = new Map<string, StoredFile>();
  private txs = new Map<string, TxState>();
  private seq = 0;

  constructor(seedCatalog = true) {
    if (seedCatalog) {
      for (const r of dataset) {
        this.rows.get("rules")!.set(r.code, {
          payload: JSON.stringify(r),
          version: 1,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }

  private table(tableId: string) {
    if (!this.rows.has(tableId as TableName)) {
      throw new AppwriteException(
        `Table ${tableId} could not be found.`,
        404,
        "table_not_found",
      );
    }
    return this.rows.get(tableId as TableName)!;
  }

  private checkDb(id: string) {
    if (id !== databaseId) {
      throw new AppwriteException(
        `Database ${id} could not be found.`,
        404,
        "database_not_found",
      );
    }
  }

  private checkAdmin(actor: "admin" | "anon" | "user") {
    if (actor !== "admin") {
      throw new AppwriteException(
        "The current user is not authorized to perform the requested action.",
        401,
        "user_unauthorized",
      );
    }
  }

  tables(actor: "admin" | "anon" | "user" = "admin"): TablesDB {
    return {
      getRow: async ({
        databaseId: db,
        tableId,
        rowId,
        transactionId,
      }: {
        databaseId: string;
        tableId: string;
        rowId: string;
        transactionId?: string;
      }) => {
        this.checkAdmin(actor);
        this.checkDb(db);
        const map = this.table(tableId);
        const k = keyOf(tableId, rowId);
        const base = map.get(rowId);
        if (transactionId) {
          const tx = this.txs.get(transactionId);
          if (!tx)
            throw new AppwriteException("Transaction missing", 404, "general_not_found");
          if (!tx.reads.has(k)) tx.reads.set(k, base?.version ?? 0);
          if (tx.writes.has(k)) {
            const staged = tx.writes.get(k);
            if (staged === null) {
              throw new AppwriteException(
                "Row with the requested ID could not be found.",
                404,
                "row_not_found",
              );
            }
            return {
              $id: rowId,
              $sequence: ++this.seq,
              $createdAt: base?.updatedAt || new Date().toISOString(),
              $updatedAt: new Date().toISOString(),
              $permissions: [],
              $databaseId: db,
              $tableId: tableId,
              payload: staged,
            };
          }
        }
        if (!base) {
          throw new AppwriteException(
            "Row with the requested ID could not be found.",
            404,
            "row_not_found",
          );
        }
        return {
          $id: rowId,
          $sequence: ++this.seq,
          $createdAt: base.updatedAt,
          $updatedAt: base.updatedAt,
          $permissions: [],
          $databaseId: db,
          $tableId: tableId,
          payload: base.payload,
        };
      },

      createRow: async (args:{databaseId:string;tableId:string;rowId:string;data:{payload:string};transactionId?:string;permissions?:string[]})=>{
        if(this.table(args.tableId).has(args.rowId))throw new AppwriteException("Already exists",409,"row_already_exists");
        return this.tables(actor).upsertRow(args);
      },
      upsertRow: async ({
        databaseId: db,
        tableId,
        rowId,
        data,
        permissions = [],
        transactionId,
      }: {
        databaseId: string;
        tableId: string;
        rowId: string;
        data: { payload: string };
        permissions?: string[];
        transactionId?: string;
      }) => {
        this.checkAdmin(actor);
        this.checkDb(db);
        if (permissions.length > 0) {
          throw new AppwriteException(
            "Row security is disabled on this table.",
            400,
            "row_permissions_invalid",
          );
        }
        if (typeof data?.payload !== "string") {
          throw new AppwriteException(
            "Invalid document structure: payload must be string.",
            400,
            "row_invalid_structure",
          );
        }
        const map = this.table(tableId);
        const k = keyOf(tableId, rowId);
        const now = new Date().toISOString();
        if (transactionId) {
          const tx = this.txs.get(transactionId);
          if (!tx)
            throw new AppwriteException("Transaction missing", 404, "general_not_found");
          if (!tx.reads.has(k)) tx.reads.set(k, map.get(rowId)?.version ?? 0);
          tx.writes.set(k, data.payload);
        } else {
          const prev = map.get(rowId);
          map.set(rowId, {
            payload: data.payload,
            version: (prev?.version ?? 0) + 1,
            updatedAt: now,
          });
        }
        return {
          $id: rowId,
          $sequence: ++this.seq,
          $createdAt: now,
          $updatedAt: now,
          $permissions: [],
          $databaseId: db,
          $tableId: tableId,
          payload: data.payload,
        };
      },

      deleteRow: async ({
        databaseId: db,
        tableId,
        rowId,
        transactionId,
      }: {
        databaseId: string;
        tableId: string;
        rowId: string;
        transactionId?: string;
      }) => {
        this.checkAdmin(actor);
        this.checkDb(db);
        const map = this.table(tableId);
        const k = keyOf(tableId, rowId);
        if (transactionId) {
          const tx = this.txs.get(transactionId);
          if (!tx)
            throw new AppwriteException("Transaction missing", 404, "general_not_found");
          if (!tx.reads.has(k)) tx.reads.set(k, map.get(rowId)?.version ?? 0);
          if (!map.has(rowId) && !tx.writes.get(k)) {
            throw new AppwriteException(
              "Row with the requested ID could not be found.",
              404,
              "row_not_found",
            );
          }
          tx.writes.set(k, null);
        } else if (!map.delete(rowId)) {
          throw new AppwriteException(
            "Row with the requested ID could not be found.",
            404,
            "row_not_found",
          );
        }
        return {};
      },

      listRows: async ({
        databaseId: db,
        tableId,
        queries = [],
      }: {
        databaseId: string;
        tableId: string;
        queries?: string[];
      }) => {
        this.checkAdmin(actor);
        this.checkDb(db);
        const map = this.table(tableId);
        const { limit, cursorAfter } = parseQueries(queries);
        const all = Array.from(map.entries()).map(([id, row]) => ({
          $id: id,
          $sequence: 1,
          $createdAt: row.updatedAt,
          $updatedAt: row.updatedAt,
          $permissions: [],
          $databaseId: db,
          $tableId: tableId,
          payload: row.payload,
        }));
        const start = cursorAfter
          ? Math.max(0, all.findIndex((r) => r.$id === cursorAfter) + 1)
          : 0;
        const rows = all.slice(start, start + limit);
        return { total: all.length, rows };
      },

      createTransaction: async () => {
        this.checkAdmin(actor);
        const id = crypto.randomUUID();
        this.txs.set(id, { reads: new Map(), writes: new Map() });
        return { $id: id };
      },

      updateTransaction: async ({
        transactionId,
        commit,
        rollback,
      }: {
        transactionId: string;
        commit?: boolean;
        rollback?: boolean;
      }) => {
        this.checkAdmin(actor);
        const tx = this.txs.get(transactionId);
        if (!tx)
          throw new AppwriteException("Transaction missing", 404, "general_not_found");
        if (rollback) {
          this.txs.delete(transactionId);
          return { $id: transactionId, status: "failed" };
        }
        if (commit) {
          for (const [k, expectedVersion] of tx.reads) {
            const [tableId, rowId] = k.split("\0");
            const current = this.table(tableId).get(rowId)?.version ?? 0;
            if (current !== expectedVersion) {
              throw new AppwriteException(
                "Conflict while committing transaction.",
                409,
                "transaction_conflict",
              );
            }
          }
          const now = new Date().toISOString();
          for (const [k, value] of tx.writes) {
            const [tableId, rowId] = k.split("\0");
            const map = this.table(tableId);
            if (value === null) map.delete(rowId);
            else {
              const prev = map.get(rowId);
              map.set(rowId, {
                payload: value,
                version: (prev?.version ?? 0) + 1,
                updatedAt: now,
              });
            }
          }
          this.txs.delete(transactionId);
          return { $id: transactionId, status: "committed" };
        }
        return { $id: transactionId };
      },
    } as unknown as TablesDB;
  }

  storage(actor: "admin" | "anon" | string = "admin"): Storage {
    const canRead = (file: StoredFile) =>
      actor === "admin" ||
      (actor !== "anon" &&
        file.permissions.includes(Permission.read(Role.user(actor))));
    return {
      createFile: async ({
        bucketId: b,
        fileId,
        file,
        permissions = [],
      }: {
        bucketId: string;
        fileId: string;
        file: Blob | Buffer | Uint8Array | { toUint8Array: () => Promise<Uint8Array> };
        permissions?: string[];
      }) => {
        if (b !== bucketId) {
          throw new AppwriteException("Bucket not found", 404, "storage_bucket_not_found");
        }
        if (actor === "anon") {
          throw new AppwriteException("Unauthorized", 401, "user_unauthorized");
        }
        const bytes = Buffer.isBuffer(file)
          ? file
          : file instanceof Uint8Array
            ? Buffer.from(file)
            : "toUint8Array" in file
              ? Buffer.from(await file.toUint8Array())
              : Buffer.from(await file.arrayBuffer());
        this.files.set(fileId, {
          permissions,
          bytes,
          owner: actor,
        });
        return { $id: fileId, $permissions: permissions };
      },

      getFile: async ({
        bucketId: b,
        fileId,
      }: {
        bucketId: string;
        fileId: string;
      }) => {
        if (b !== bucketId) {
          throw new AppwriteException("Bucket not found", 404, "storage_bucket_not_found");
        }
        const f = this.files.get(fileId);
        if (!f) throw new AppwriteException("File not found", 404, "storage_file_not_found");
        if (!canRead(f)) {
          throw new AppwriteException("Unauthorized", 401, "user_unauthorized");
        }
        return { $id: fileId, $permissions: [...f.permissions] };
      },

      getFileDownload: async ({
        bucketId: b,
        fileId,
      }: {
        bucketId: string;
        fileId: string;
      }) => {
        if (b !== bucketId) {
          throw new AppwriteException("Bucket not found", 404, "storage_bucket_not_found");
        }
        const f = this.files.get(fileId);
        if (!f) throw new AppwriteException("File not found", 404, "storage_file_not_found");
        if (!canRead(f)) {
          throw new AppwriteException("Unauthorized", 401, "user_unauthorized");
        }
        return f.bytes.buffer.slice(
          f.bytes.byteOffset,
          f.bytes.byteOffset + f.bytes.byteLength,
        );
      },

      deleteFile: async ({
        bucketId: b,
        fileId,
      }: {
        bucketId: string;
        fileId: string;
      }) => {
        if (b !== bucketId) {
          throw new AppwriteException("Bucket not found", 404, "storage_bucket_not_found");
        }
        const f = this.files.get(fileId);
        if (!f) throw new AppwriteException("File not found", 404, "storage_file_not_found");
        if (actor !== "admin" && f.owner !== actor) {
          throw new AppwriteException("Unauthorized", 401, "user_unauthorized");
        }
        this.files.delete(fileId);
        return {};
      },
    } as unknown as Storage;
  }

  readRaw<T>(tableId: TableName, rowId: string): T | null {
    const row = this.rows.get(tableId)?.get(rowId);
    return row ? (JSON.parse(row.payload) as T) : null;
  }

  count(tableId: TableName) {
    return this.rows.get(tableId)?.size ?? 0;
  }

  fileCount() {
    return this.files.size;
  }
}
