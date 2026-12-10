import fs from 'fs';
import path from 'path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1DatabaseLike, D1PreparedStatementLike } from '../worker/src/analyticsDb';

class LocalPreparedStatement implements D1PreparedStatementLike {
  private params: SQLInputValue[] = [];

  constructor(private readonly db: DatabaseSync, private readonly sql: string) {}

  bind(...values: unknown[]): D1PreparedStatementLike {
    this.params = values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
    return this;
  }

  async run(): Promise<{ success: boolean }> {
    const stmt = this.db.prepare(this.sql);
    stmt.run(...this.params);
    return { success: true };
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.params) as T[];
    return { results: rows };
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.params) as T | undefined;
    return row ?? null;
  }
}

export class LocalSqliteD1 implements D1DatabaseLike {
  private readonly db: DatabaseSync;

  constructor(dbPath: string, migrationSqlPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    const migrationSql = fs.readFileSync(migrationSqlPath, 'utf-8');
    this.db.exec(migrationSql);
  }

  prepare(query: string): D1PreparedStatementLike {
    return new LocalPreparedStatement(this.db, query);
  }

  close(): void {
    this.db.close();
  }
}
