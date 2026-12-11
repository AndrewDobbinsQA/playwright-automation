import type { PoolConfig } from 'mariadb';

export function getDatabaseConfig(): PoolConfig {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT || '3306');
  const database = process.env.DB_NAME || 'toolshop';
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be a valid TCP port number');
  }

  if (!user || !password) {
    throw new Error('DB_USER and DB_PASSWORD must be configured');
  }

  return {
    host,
    port,
    database,
    user,
    password,
    connectionLimit: 2,
  };
}
