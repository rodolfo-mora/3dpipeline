import { createMysqlStore } from './mysqlStore.mjs'
import { createSqliteStore } from './sqliteStore.mjs'

export function resolveDatabaseClient() {
  const client = (process.env.DATABASE_CLIENT ?? '').trim().toLowerCase()
  if (client === 'mysql' || client === 'sqlite') return client
  if (process.env.DATABASE_URL?.startsWith('mysql:') || process.env.DATABASE_URL?.startsWith('mysql2:')) return 'mysql'
  if (process.env.MYSQL_HOST) return 'mysql'
  return 'sqlite'
}

export async function createPipelineStore() {
  return resolveDatabaseClient() === 'mysql' ? createMysqlStore() : createSqliteStore()
}
