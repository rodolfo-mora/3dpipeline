import mysql from 'mysql2/promise'

const MAX_VERSIONS = 40

function mysqlConfig() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL
  }
  const host = process.env.MYSQL_HOST
  const user = process.env.MYSQL_USER
  const password = process.env.MYSQL_PASSWORD ?? ''
  const database = process.env.MYSQL_DATABASE
  if (!host || !user || !database) {
    throw new Error('MySQL requires MYSQL_HOST, MYSQL_USER, and MYSQL_DATABASE, or DATABASE_URL.')
  }
  return {
    host,
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 8,
  }
}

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

async function waitForMysql(config) {
  const deadline = Date.now() + 30_000
  let lastError = null
  while (Date.now() < deadline) {
    const pool = mysql.createPool(config)
    try {
      await pool.query('SELECT 1')
      return pool
    } catch (error) {
      lastError = error
      await pool.end().catch(() => {})
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  throw lastError ?? new Error('Could not connect to MySQL.')
}

export async function createMysqlStore() {
  const config = mysqlConfig()
  const pool = await waitForMysql(config)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pipelines (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      snapshot LONGTEXT NOT NULL,
      share_token VARCHAR(64) NULL,
      created_at VARCHAR(40) NOT NULL,
      updated_at VARCHAR(40) NOT NULL,
      UNIQUE KEY pipelines_share_token (share_token)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pipeline_versions (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      pipeline_id VARCHAR(64) NOT NULL,
      name VARCHAR(80) NOT NULL,
      snapshot LONGTEXT NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      KEY pipeline_versions_pipeline_id (pipeline_id)
    )
  `)

  async function one(sql, params = []) {
    const [rows] = await pool.query(sql, params)
    return rows[0] ?? null
  }

  async function many(sql, params = []) {
    const [rows] = await pool.query(sql, params)
    return rows
  }

  const description =
    typeof config === 'string'
      ? 'MySQL via DATABASE_URL'
      : `MySQL ${config.host}:${config.port}/${config.database}`

  return {
    client: 'mysql',
    description,
    async listPipelines() {
      const rows = await many(
        'SELECT id, name, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines ORDER BY updated_at DESC',
      )
      return rows.map(toPipelineRow)
    },
    async getPipeline(id) {
      return toPipelineRow(
        await one(
          'SELECT id, name, snapshot, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines WHERE id = ?',
          [id],
        ),
      )
    },
    async getPipelineByShare(token) {
      return toPipelineRow(
        await one(
          'SELECT id, name, snapshot, share_token AS shareToken, created_at AS createdAt, updated_at AS updatedAt FROM pipelines WHERE share_token = ?',
          [token],
        ),
      )
    },
    async setShareToken(token, id) {
      await pool.query('UPDATE pipelines SET share_token = ? WHERE id = ?', [token, id])
    },
    async insertPipeline(id, name, snapshot, createdAt, updatedAt) {
      await pool.query('INSERT INTO pipelines (id, name, snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
        id,
        name,
        snapshot,
        createdAt,
        updatedAt,
      ])
    },
    async updatePipeline(name, snapshot, updatedAt, id) {
      await pool.query('UPDATE pipelines SET name = ?, snapshot = ?, updated_at = ? WHERE id = ?', [
        name,
        snapshot,
        updatedAt,
        id,
      ])
    },
    async deletePipeline(id) {
      const [result] = await pool.query('DELETE FROM pipelines WHERE id = ?', [id])
      return result.affectedRows
    },
    async insertVersion(id, name, snapshot, createdAt) {
      await pool.query('INSERT INTO pipeline_versions (pipeline_id, name, snapshot, created_at) VALUES (?, ?, ?, ?)', [
        id,
        name,
        snapshot,
        createdAt,
      ])
    },
    async listVersions(id) {
      return many(
        'SELECT id, name, created_at AS createdAt FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC',
        [id],
      )
    },
    async getVersion(versionId, pipelineId) {
      return one(
        'SELECT id, pipeline_id AS pipelineId, name, snapshot, created_at AS createdAt FROM pipeline_versions WHERE id = ? AND pipeline_id = ?',
        [versionId, pipelineId],
      )
    },
    async pruneVersions(pipelineId) {
      const rows = await many('SELECT id FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC', [pipelineId])
      const stale = rows.slice(MAX_VERSIONS)
      for (const row of stale) {
        await pool.query('DELETE FROM pipeline_versions WHERE id = ?', [row.id])
      }
    },
    async deleteVersions(pipelineId) {
      await pool.query('DELETE FROM pipeline_versions WHERE pipeline_id = ?', [pipelineId])
    },
    async close() {
      await pool.end()
    },
  }
}
