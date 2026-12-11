import mariadb, { type Pool } from 'mariadb';
import { getDatabaseConfig } from '../config/database.config';

export class DatabaseClient {
  private readonly pool: Pool;

  constructor() {
    this.pool = mariadb.createPool(getDatabaseConfig());
  }

  async query<T>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.pool.query<T[]>(sql, params);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
