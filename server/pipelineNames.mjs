export function normalizePipelineName(name) {
  return String(name ?? '').trim()
}

export function pipelineNamesMatch(left, right) {
  return normalizePipelineName(left).toLowerCase() === normalizePipelineName(right).toLowerCase()
}

export function findPipelineNameConflict(pipelines, name, exceptId = null) {
  const trimmed = normalizePipelineName(name)
  return (
    pipelines.find((pipeline) => pipeline.id !== exceptId && pipelineNamesMatch(pipeline.name, trimmed)) ?? null
  )
}

export function pipelineNameConflictMessage(name) {
  return `A topology named ${normalizePipelineName(name)} already exists.`
}
