import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, createReadStream, existsSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
const PORT = Number(process.env.PORT ?? 8787)
const DATABASE_PATH = process.env.DATABASE_PATH ?? resolve('data/pipelines.db')
const STATIC_DIR = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : null
const MAX_BODY_BYTES = 1_000_000
const PIPELINE_PASSWORD = process.env.PIPELINE_PASSWORD ?? 'pipeline'
const SESSION_COOKIE = 'pipeline_session'
const SESSION_MAX_AGE = 60 * 60 * 24 * 7
const MAX_VERSIONS = 40
const sessions = new Map()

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
const updatePipeline = db.prepare(
  'UPDATE pipelines SET name = ?, snapshot = ?, updated_at = ? WHERE id = ?',
)
const deletePipeline = db.prepare('DELETE FROM pipelines WHERE id = ?')
const insertVersion = db.prepare(
  'INSERT INTO pipeline_versions (pipeline_id, name, snapshot, created_at) VALUES (?, ?, ?, ?)',
)
const listVersions = db.prepare(
  'SELECT id, name, created_at AS createdAt FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC',
)
const getVersion = db.prepare(
  'SELECT id, pipeline_id AS pipelineId, name, snapshot, created_at AS createdAt FROM pipeline_versions WHERE id = ? AND pipeline_id = ?',
)
const pruneVersions = db.prepare(`
  DELETE FROM pipeline_versions
  WHERE pipeline_id = ?
    AND id NOT IN (
      SELECT id FROM pipeline_versions WHERE pipeline_id = ? ORDER BY id DESC LIMIT ${MAX_VERSIONS}
    )
`)
const deleteVersions = db.prepare('DELETE FROM pipeline_versions WHERE pipeline_id = ?')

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

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(payload)
}

function parseCookies(header) {
  const cookies = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    cookies[key] = decodeURIComponent(value)
  }
  return cookies
}

function passwordsMatch(input, expected) {
  const left = Buffer.from(String(input))
  const right = Buffer.from(String(expected))
  if (left.length !== right.length) {
    timingSafeEqual(Buffer.alloc(32), Buffer.alloc(32))
    return false
  }
  return timingSafeEqual(left, right)
}

function sessionToken(req) {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? ''
}

function isAuthenticated(req) {
  const token = sessionToken(req)
  if (!token) return false
  const expiresAt = sessions.get(token)
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(token)
    return false
  }
  return true
}

function sessionCookie(token, maxAge = SESSION_MAX_AGE) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`
}

function saveVersion(id, name, snapshot, createdAt) {
  insertVersion.run(id, name, typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot), createdAt)
  pruneVersions.run(id, id)
}

function requireAuth(req, res) {
  if (isAuthenticated(req)) return true
  sendJson(res, 401, { error: 'Login required.' })
  return false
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

  if (req.method === 'GET' && url.pathname === '/api/session') {
    sendJson(res, 200, { authenticated: isAuthenticated(req) })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/login') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (!passwordsMatch(body.password ?? '', PIPELINE_PASSWORD)) {
      sendJson(res, 401, { error: 'Password is incorrect.' })
      return
    }
    const token = randomBytes(24).toString('base64url')
    sessions.set(token, Date.now() + SESSION_MAX_AGE * 1000)
    sendJson(res, 200, { authenticated: true }, { 'Set-Cookie': sessionCookie(token) })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/logout') {
    const token = sessionToken(req)
    if (token) sessions.delete(token)
    sendJson(res, 200, { authenticated: false }, { 'Set-Cookie': sessionCookie('', 0) })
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

  if (url.pathname.startsWith('/api/pipelines') && !requireAuth(req, res)) return

  if (req.method === 'GET' && url.pathname === '/api/pipelines') {
    sendJson(res, 200, { pipelines: listPipelines.all().map(toPipelineSummary) })
    return
  }

  const shareCreateMatch = url.pathname.match(/^\/api\/pipelines\/([^/]+)\/share$/)
  if (shareCreateMatch && (req.method === 'POST' || req.method === 'DELETE')) {
    const id = decodeURIComponent(shareCreateMatch[1])
    const existing = getPipeline.get(id)
    if (!existing) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    if (req.method === 'DELETE') {
      setShareToken.run(null, id)
      sendJson(res, 200, toPipelineRecord(getPipeline.get(id)))
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.rotate === true || !existing.shareToken) {
      setShareToken.run(uniqueShareToken(), id)
    }
    sendJson(res, 200, toPipelineRecord(getPipeline.get(id)))
    return
  }

  const versionsMatch = url.pathname.match(/^\/api\/pipelines\/([^/]+)\/versions$/)
  if (req.method === 'GET' && versionsMatch) {
    const id = decodeURIComponent(versionsMatch[1])
    if (!getPipeline.get(id)) {
      sendJson(res, 404, { error: 'Pipeline not found.' })
      return
    }
    sendJson(res, 200, { versions: listVersions.all(id) })
    return
  }

  const restoreMatch = url.pathname.match(/^\/api\/pipelines\/([^/]+)\/versions\/(\d+)\/restore$/)
  if (req.method === 'POST' && restoreMatch) {
    const id = decodeURIComponent(restoreMatch[1])
    const versionId = Number(restoreMatch[2])
    const existing = getPipeline.get(id)
    const version = getVersion.get(versionId, id)
    if (!existing || !version) {
      sendJson(res, 404, { error: 'Pipeline version not found.' })
      return
    }
    const now = new Date().toISOString()
    updatePipeline.run(version.name, version.snapshot, now, id)
    saveVersion(id, version.name, version.snapshot, now)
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
    const snapshot = JSON.stringify(body.snapshot)
    insertPipeline.run(id, body.name.trim(), snapshot, now, now)
    saveVersion(id, body.name.trim(), snapshot, now)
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
    const encoded = JSON.stringify(snapshot)
    updatePipeline.run(name.trim(), encoded, now, id)
    saveVersion(id, name.trim(), encoded, now)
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
    deleteVersions.run(id)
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
