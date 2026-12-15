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
    const directory = path.dirname(migrationSqlPath);
    this.db.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
    for (const name of fs.readdirSync(directory).filter(name => /^\d+_.*\.sql$/.test(name)).sort()) {
      if (this.db.prepare('SELECT 1 FROM local_migrations WHERE name=?').get(name)) continue;
      this.db.exec('BEGIN');
      try {
        this.db.exec(fs.readFileSync(path.join(directory, name), 'utf8'));
        this.db.prepare('INSERT INTO local_migrations VALUES (?)').run(name);
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    }
  }

  prepare(query: string): D1PreparedStatementLike {
    return new LocalPreparedStatement(this.db, query);
  }

  close(): void {
    this.db.close();
  }
}
