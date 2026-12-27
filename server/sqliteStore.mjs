import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const MAX_VERSIONS = 40

function toPipelineRow(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    snapshot: row.snapshot,
    shareToken: row.shareToken ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function createSqliteStore(databasePath = process.env.DATABASE_PATH ?? resolve('data/pipelines.db')) {
  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)

  db.exec(`
    CREATE TABLE IF NOT EXISTS pipelines (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  const pipelineColumns = db.prepare('PRAGMA table_info(pipelines)').all()
  if (!pipelineColumns.some((column) => column.name === 'share_token')) {
    db.exec('ALTER TABLE pipelines ADD COLUMN share_token TEXT')
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS pipelines_share_token ON pipelines(share_token)')
  db.exec(`
    CREATE TABLE IF NOT EXISTS pipeline_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pipeline_id TEXT NOT NULL,
      name TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)

  const listPipelines = db.prepare(
    'SELECT id, name, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines ORDER BY updated_at DESC',
  )
  const getPipeline = db.prepare(
    'SELECT id, name, snapshot, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines WHERE id = ?',
  )
  const getPipelineByShare = db.prepare(
    'SELECT id, name, snapshot, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines WHERE share_token = ?',
  )
  const setShareToken = db.prepare('UPDATE pipelines SET share_token = ? WHERE id = ?')
  const insertPipeline = db.prepare(
    'INSERT INTO pipelines (id, name, snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  )
  const updatePipeline = db.prepare('UPDATE pipelines SET name = ?, snapshot = ?, updated_at = ? WHERE id = ?')
  const deletePipeline = db.prepare('DELETE FROM pipelines WHERE id = ?')
  const insertVersion = db.prepare(
    'INSERT INTO pipeline_versions (pipeline_id, name, snapshot, created_at) VALUES (?, ?, ?, ?)',
  )
  const listVersions = db.prepare(
    'SELECT id, name, created_at AS createdAt FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC',
  )
  const listVersionIds = db.prepare('SELECT id FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC')
  const getVersion = db.prepare(
    'SELECT id, pipeline_id AS pipelineId, name, snapshot, created_at AS createdAt FROM pipeline_versions WHERE id = ? AND pipeline_id = ?',
  )
  const deleteVersion = db.prepare('DELETE FROM pipeline_versions WHERE id = ?')
  const deleteVersions = db.prepare('DELETE FROM pipeline_versions WHERE pipeline_id = ?')

  return {
    client: 'sqlite',
    description: databasePath,
    async listPipelines() {
      return listPipelines.all().map(toPipelineRow)
    },
    async getPipeline(id) {
      return toPipelineRow(getPipeline.get(id))
    },
    async getPipelineByShare(token) {
      return toPipelineRow(getPipelineByShare.get(token))
    },
    async setShareToken(token, id) {
      setShareToken.run(token, id)
    },
    async insertPipeline(id, name, snapshot, createdAt, updatedAt) {
      insertPipeline.run(id, name, snapshot, createdAt, updatedAt)
    },
    async updatePipeline(name, snapshot, updatedAt, id) {
      updatePipeline.run(name, snapshot, updatedAt, id)
    },
    async deletePipeline(id) {
      return deletePipeline.run(id).changes
    },
    async insertVersion(id, name, snapshot, createdAt) {
      insertVersion.run(id, name, snapshot, createdAt)
    },
    async listVersions(id) {
      return listVersions.all(id)
    },
    async getVersion(versionId, pipelineId) {
      return getVersion.get(versionId, pipelineId) ?? null
    },
    async pruneVersions(pipelineId) {
      const ids = listVersionIds.all(pipelineId).map((row) => row.id)
      for (const id of ids.slice(MAX_VERSIONS)) deleteVersion.run(id)
    },
    async deleteVersions(pipelineId) {
      deleteVersions.run(pipelineId)
    },
    async close() {
      db.close()
    },
  }
}
