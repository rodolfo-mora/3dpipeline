import { isPipelineSnapshot } from './validation'
import type { PipelineSnapshot } from '../types/pipeline'

export interface SavedPipelineSummary {
  id: string
  name: string
  shareToken: string | null
  createdAt: string
  updatedAt: string
}

export interface SavedPipeline extends SavedPipelineSummary {
  snapshot: PipelineSnapshot
}

export interface SharedPipeline {
  token: string
  name: string
  snapshot: PipelineSnapshot
}

export interface PipelineVersionSummary {
  id: number
  name: string
  createdAt: string
}

export interface SessionState {
  authenticated: boolean
}

async function readJson(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status}).`
    throw new Error(message)
  }
  return payload
}

function isSummary(value: unknown): value is SavedPipelineSummary {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'name' in value &&
    'createdAt' in value &&
    'updatedAt' in value &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    ('shareToken' in value
      ? value.shareToken === null || typeof value.shareToken === 'string'
      : true)
  )
}

function isSavedPipeline(value: unknown): value is SavedPipeline {
  return isSummary(value) && 'snapshot' in value && isPipelineSnapshot(value.snapshot)
}

function isSharedPipeline(value: unknown): value is SharedPipeline {
  return (
    typeof value === 'object' &&
    value !== null &&
    'token' in value &&
    'name' in value &&
    'snapshot' in value &&
    typeof value.token === 'string' &&
    typeof value.name === 'string' &&
    isPipelineSnapshot(value.snapshot)
  )
}

export async function getSession(): Promise<SessionState> {
  const payload = await readJson(await fetch('/api/session'))
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('authenticated' in payload) ||
    typeof payload.authenticated !== 'boolean'
  ) {
    throw new Error('Session state was invalid.')
  }
  return { authenticated: payload.authenticated }
}

export async function login(password: string): Promise<void> {
  await readJson(
    await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),
  )
}

export async function logout(): Promise<void> {
  await readJson(await fetch('/api/logout', { method: 'POST' }))
}

export async function listSavedPipelines(): Promise<SavedPipelineSummary[]> {
  const payload = await readJson(await fetch('/api/pipelines'))
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('pipelines' in payload) ||
    !Array.isArray(payload.pipelines) ||
    !payload.pipelines.every(isSummary)
  ) {
    throw new Error('Saved pipeline list was invalid.')
  }
  return payload.pipelines.map((pipeline) => ({
    ...pipeline,
    shareToken: pipeline.shareToken ?? null,
  }))
}

export async function getSavedPipeline(id: string): Promise<SavedPipeline> {
  const payload = await readJson(await fetch(`/api/pipelines/${encodeURIComponent(id)}`))
  if (!isSavedPipeline(payload)) {
    throw new Error('Saved pipeline was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken ?? null }
}

export async function createPipelineShare(id: string): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}/share`, {
      method: 'POST',
    }),
  )
  if (!isSavedPipeline(payload) || !payload.shareToken) {
    throw new Error('Share link was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken }
}

export async function revokePipelineShare(id: string): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}/share`, {
      method: 'DELETE',
    }),
  )
  if (!isSavedPipeline(payload)) {
    throw new Error('Share revoke was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken ?? null }
}

export async function rotatePipelineShare(id: string): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rotate: true }),
    }),
  )
  if (!isSavedPipeline(payload) || !payload.shareToken) {
    throw new Error('Share rotate was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken }
}

export async function listPipelineVersions(id: string): Promise<PipelineVersionSummary[]> {
  const payload = await readJson(await fetch(`/api/pipelines/${encodeURIComponent(id)}/versions`))
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('versions' in payload) ||
    !Array.isArray(payload.versions)
  ) {
    throw new Error('Pipeline versions were invalid.')
  }
  return payload.versions.filter(
    (entry): entry is PipelineVersionSummary =>
      typeof entry === 'object' &&
      entry !== null &&
      'id' in entry &&
      'name' in entry &&
      'createdAt' in entry &&
      typeof entry.id === 'number' &&
      typeof entry.name === 'string' &&
      typeof entry.createdAt === 'string',
  )
}

export async function restorePipelineVersion(id: string, versionId: number): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}/versions/${versionId}/restore`, {
      method: 'POST',
    }),
  )
  if (!isSavedPipeline(payload)) {
    throw new Error('Restored pipeline was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken ?? null }
}

export async function getSharedPipeline(token: string): Promise<SharedPipeline> {
  const payload = await readJson(await fetch(`/api/shares/${encodeURIComponent(token)}`))
  if (!isSharedPipeline(payload)) {
    throw new Error('Shared pipeline was invalid.')
  }
  return payload
}

export async function createSavedPipeline(name: string, snapshot: PipelineSnapshot): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch('/api/pipelines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, snapshot }),
    }),
  )
  if (!isSavedPipeline(payload)) {
    throw new Error('Saved pipeline was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken ?? null }
}

export async function updateSavedPipeline(
  id: string,
  name: string,
  snapshot: PipelineSnapshot,
): Promise<SavedPipeline> {
  const payload = await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, snapshot }),
    }),
  )
  if (!isSavedPipeline(payload)) {
    throw new Error('Saved pipeline was invalid.')
  }
  return { ...payload, shareToken: payload.shareToken ?? null }
}

export async function deleteSavedPipeline(id: string): Promise<void> {
  await readJson(
    await fetch(`/api/pipelines/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  )
}
