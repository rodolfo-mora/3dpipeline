import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findPipelineNameConflict,
  pipelineNameConflictMessage,
  pipelineNamesMatch,
} from '../server/pipelineNames.mjs'

const pipelines = [
  { id: 'pipe-a', name: 'Observability' },
  { id: 'pipe-b', name: 'Temp copy' },
]

test('pipeline names match after trim and ignore case', () => {
  assert.equal(pipelineNamesMatch(' Observability ', 'observability'), true)
  assert.equal(pipelineNamesMatch('Observability', 'Temp copy'), false)
})

test('creating a topology rejects a name that is already used', () => {
  assert.equal(findPipelineNameConflict(pipelines, 'observability')?.id, 'pipe-a')
  assert.equal(findPipelineNameConflict(pipelines, 'Starter Flow'), null)
  assert.equal(pipelineNameConflictMessage(' Observability '), 'A topology named Observability already exists.')
})

test('renaming a topology ignores its own current name', () => {
  assert.equal(findPipelineNameConflict(pipelines, 'Observability', 'pipe-a'), null)
  assert.equal(findPipelineNameConflict(pipelines, 'Temp copy', 'pipe-a')?.id, 'pipe-b')
})
