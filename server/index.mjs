import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, createReadStream, existsSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
const PORT = Number(process.env.PORT ?? 8787)
const DATABASE_PATH = process.env.DATABASE_PATH ?? resolve('data/pipelines.db')
const STATIC_DIR = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : null
const MAX_BODY_BYTES = 1_000_000

mkdirSync(dirname(DATABASE_PATH), { recursive: true })

const db = new DatabaseSync(DATABASE_PATH)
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
const updatePipeline = db.prepare(
  'UPDATE pipelines SET name = ?, snapshot = ?, updated_at = ? WHERE id = ?',
)
const deletePipeline = db.prepare('DELETE FROM pipelines WHERE id = ?')

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function isRecord(value) {
  return typeof value === 'object' && value !== null
}

function isValidName(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 80
}

function isValidSnapshot(value) {
  return isRecord(value) && Array.isArray(value.nodes) && Array.isArray(value.edges)
}

function createId() {
  return `pipe-${crypto.randomUUID().slice(0, 8)}`
}

function createShareToken() {
  return randomBytes(18).toString('base64url')
}

function uniqueShareToken() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = createShareToken()
    if (!getPipelineByShare.get(token)) return token
  }
  throw new Error('Could not create a share token.')
}

function parseSnapshot(raw) {
  return JSON.parse(raw)
}

function toPipelineRecord(row) {
  return {
    id: row.id,
    name: row.name,
    snapshot: parseSnapshot(row.snapshot),
    shareToken: row.shareToken ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toPipelineSummary(row) {
  return {
    id: row.id,
    name: row.name,
    shareToken: row.shareToken ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toSharedPipeline(row) {
  return {
    token: row.shareToken,
    name: row.name,
    snapshot: parseSnapshot(row.snapshot),
  }
}

async function handleApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true })
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/pipelines') {
    sendJson(res, 200, { pipelines: listPipelines.all().map(toPipelineSummary) })
    return
  }

  const shareMatch = url.pathname.match(/^\/api\/shares\/([^/]+)$/)
  if (req.method === 'GET' && shareMatch) {
    const token = decodeURIComponent(shareMatch[1])
    const row = getPipelineByShare.get(token)
    if (!row) {
      sendJson(res, 404, { error: 'Shared pipeline not found.' })
      return
    }
    sendJson(res, 200, toSharedPipeline(row))
    return
  }

  const shareCreateMatch = url.pathname.match(/^\/api\/pipelines\/([^/]+)\/share$/)
  if (req.method === 'POST' && shareCreateMatch) {
    const id = decodeURIComponent(shareCreateMatch[1])
    const existing = getPipeline.get(id)
    if (!existing) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    if (!existing.shareToken) {
      setShareToken.run(uniqueShareToken(), id)
    }
    sendJson(res, 200, toPipelineRecord(getPipeline.get(id)))
    return
  }

  const match = url.pathname.match(/^\/api\/pipelines\/([^/]+)$/)

  if (req.method === 'GET' && match) {
    const row = getPipeline.get(decodeURIComponent(match[1]))
    if (!row) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    sendJson(res, 200, toPipelineRecord(row))
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/pipelines') {
    const body = JSON.parse(await readBody(req) || '{}')
    if (!isValidName(body.name) || !isValidSnapshot(body.snapshot)) {
      sendJson(res, 400, { error: 'A pipeline name and snapshot are required.' })
      return
    }
    const now = new Date().toISOString()
    const id = createId()
    insertPipeline.run(id, body.name.trim(), JSON.stringify(body.snapshot), now, now)
    sendJson(res, 201, toPipelineRecord(getPipeline.get(id)))
    return
  }

  if (req.method === 'PUT' && match) {
    const id = decodeURIComponent(match[1])
    const existing = getPipeline.get(id)
    if (!existing) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    const body = JSON.parse(await readBody(req) || '{}')
    const name = body.name === undefined ? existing.name : body.name
    const snapshot = body.snapshot === undefined ? parseSnapshot(existing.snapshot) : body.snapshot
    if (!isValidName(name) || !isValidSnapshot(snapshot)) {
      sendJson(res, 400, { error: 'A pipeline name and snapshot are required.' })
      return
    }
    const now = new Date().toISOString()
    updatePipeline.run(name.trim(), JSON.stringify(snapshot), now, id)
    sendJson(res, 200, toPipelineRecord(getPipeline.get(id)))
    return
  }

  if (req.method === 'DELETE' && match) {
    const id = decodeURIComponent(match[1])
    const result = deletePipeline.run(id)
    if (result.changes === 0) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    sendJson(res, 200, { ok: true })
    return
  }

  sendJson(res, 404, { error: 'Not found.' })
}

function safeStaticPath(urlPath) {
  if (!STATIC_DIR) return null
  const decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/')
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const resolved = normalize(join(STATIC_DIR, relative))
  if (!resolved.startsWith(STATIC_DIR)) return null
  return resolved
}

function serveStatic(req, res, url) {
  if (!STATIC_DIR) {
    sendJson(res, 404, { error: 'Not found.' })
    return
  }

  const requested = safeStaticPath(url.pathname)
  const filePath =
    requested && existsSync(requested) && statSync(requested).isFile()
      ? requested
      : join(STATIC_DIR, 'index.html')

  if (!existsSync(filePath)) {
    sendJson(res, 404, { error: 'Not found.' })
    return
  }

  res.writeHead(200, {
    'Content-Type': MIME_TYPES[extname(filePath)] ?? 'application/octet-stream',
    'Content-Security-Policy': "frame-ancestors *",
  })
  createReadStream(filePath).pipe(res)
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url)
      return
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url)
      return
    }
    sendJson(res, 405, { error: 'Method not allowed.' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Server error.'
    sendJson(res, 500, { error: message })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  const mode = STATIC_DIR ? `serving ${STATIC_DIR}` : 'API only'
  console.log(`Pipeline DB listening on ${PORT} (${mode})`)
  console.log(`SQLite database: ${DATABASE_PATH}`)
})
