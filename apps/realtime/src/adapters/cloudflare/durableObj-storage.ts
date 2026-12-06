import type { Storage } from "@/src/core/types";

export class DurableObjStorage implements Storage {
  constructor(private storage: DurableObjectStorage) {
    this.createTables();
  }
  private get sql() {
    return this.storage.sql;
  }

  private createTables() {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB NOT NULL)`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), data BLOB NOT NULL)`,
    );
  }

  append(update: Uint8Array): void {
    this.sql.exec(`INSERT INTO updates (data) VALUES (?)`, update);
  }

  readAll(): Uint8Array[] {
    const snap = this.sql.exec(`SELECT data FROM snapshot`).toArray();
    const rows = this.sql.exec(`SELECT data FROM updates ORDER BY seq`).toArray();

    return [...snap, ...rows].map((r) => new Uint8Array(r.data as ArrayBuffer));
  }

  replaceWithSnapshot(snapshot: Uint8Array, upTo: number): void {
    this.storage.transactionSync(() => {
      this.sql.exec(
        `DELETE FROM updates WHERE seq IN (SELECT seq FROM updates ORDER BY seq LIMIT ?)`,
        upTo,
      );
      this.sql.exec(`INSERT OR REPLACE INTO snapshot (id, data) VALUES (1, ?)`, snapshot);
    });
  }

  count(): number {
    return this.sql.exec(`SELECT COUNT(*) AS n FROM updates`).one().n as number;
  }

  deleteAll(): void {
    this.storage.deleteAll();
    this.createTables();
  }
}
