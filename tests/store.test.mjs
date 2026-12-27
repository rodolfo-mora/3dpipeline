import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createMysqlStore } from '../server/mysqlStore.mjs'
import { createSqliteStore } from '../server/sqliteStore.mjs'
import { resolveDatabaseClient } from '../server/store.mjs'

async function exerciseStore(store) {
  const id = `pipe-${Date.now().toString(36)}`
  const token = `share-${id}`
  const snapshot = JSON.stringify({ nodes: [], edges: [] })
  await store.insertPipeline(id, 'Demo', snapshot, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
  await store.insertVersion(id, 'Demo', snapshot, '2026-01-01T00:00:00.000Z')
  await store.setShareToken(token, id)

  const listed = await store.listPipelines()
  assert.equal(listed.some((pipeline) => pipeline.id === id), true)
  assert.equal((await store.getPipeline(id))?.name, 'Demo')
  assert.equal((await store.getPipelineByShare(token))?.id, id)
  assert.equal((await store.listVersions(id)).length, 1)

  await store.updatePipeline('Renamed', snapshot, '2026-01-02T00:00:00.000Z', id)
  await store.insertVersion(id, 'Renamed', snapshot, '2026-01-02T00:00:00.000Z')
  const versions = await store.listVersions(id)
  assert.equal((await store.getPipeline(id))?.name, 'Renamed')
  assert.equal(versions.length, 2)
  assert.equal((await store.getVersion(versions[1].id, id))?.name, 'Demo')

  assert.equal(await store.deletePipeline(id), 1)
  await store.deleteVersions(id)
  assert.equal(await store.getPipeline(id), null)
}

test('database client defaults to sqlite', () => {
  const previous = {
    DATABASE_CLIENT: process.env.DATABASE_CLIENT,
    DATABASE_URL: process.env.DATABASE_URL,
    MYSQL_HOST: process.env.MYSQL_HOST,
  }
  delete process.env.DATABASE_CLIENT
  delete process.env.DATABASE_URL
  delete process.env.MYSQL_HOST
  try {
    assert.equal(resolveDatabaseClient(), 'sqlite')
    process.env.MYSQL_HOST = 'db.internal'
    assert.equal(resolveDatabaseClient(), 'mysql')
    process.env.DATABASE_CLIENT = 'sqlite'
    assert.equal(resolveDatabaseClient(), 'sqlite')
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('sqlite store saves pipelines, shares, and versions', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'pipeline-sqlite-'))
  const store = await createSqliteStore(join(directory, 'pipelines.db'))
  try {
    await exerciseStore(store)
  } finally {
    await store.close()
  }
})

test('mysql store saves pipelines, shares, and versions', { skip: !process.env.MYSQL_HOST }, async () => {
  const store = await createMysqlStore()
  try {
    await exerciseStore(store)
  } finally {
    await store.close()
  }
})
