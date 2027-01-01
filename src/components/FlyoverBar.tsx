import { AlertTriangle, Box, Pause, Play, Square } from 'lucide-react'
import { clampRegion, regionGridSize, regionIds } from '../lib/constants'
import { edgeDisplayName } from '../lib/edgeGeometry'
import { clampAnimationDuration } from '../lib/regionAnimation'
import { usePipelineStore } from '../store/usePipelineStore'

export function FlyoverBar() {
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const animationStops = usePipelineStore((state) => state.animationStops)
  const animationDuration = clampAnimationDuration(usePipelineStore((state) => state.animationDuration))
  const animationPlaying = usePipelineStore((state) => state.animationPlaying)
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const regionCount = usePipelineStore((state) => state.regionCount)
  const grid = regionGridSize(regionCount)
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const nodeSpin = usePipelineStore((state) => state.nodeSpin)
  const viewMode = usePipelineStore((state) => state.viewMode)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const stopRegionAnimation = usePipelineStore((state) => state.stopRegionAnimation)
  const flyToRegion = usePipelineStore((state) => state.flyToRegion)
  const detailNodeId = usePipelineStore((state) => state.detailNodeId)
  const leaveDetailView = usePipelineStore((state) => state.leaveDetailView)
  const toggleAutoRotate = usePipelineStore((state) => state.toggleAutoRotate)
  const toggleNodeSpin = usePipelineStore((state) => state.toggleNodeSpin)
  const toggleViewMode = usePipelineStore((state) => state.toggleViewMode)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const toggleTrafficMode = usePipelineStore((state) => state.toggleTrafficMode)
  const toggleAlert = usePipelineStore((state) => state.toggleAlert)
  const interruptedEdgeIds = usePipelineStore((state) => state.interruptedEdgeIds)
  const failedNodeIds = usePipelineStore((state) => state.failedNodeIds)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const incidentPlaying = usePipelineStore((state) => state.incidentPlaying)
  const incidentSteps = usePipelineStore((state) => state.incidentSteps)
  const playIncidentSequence = usePipelineStore((state) => state.playIncidentSequence)
  const stopIncidentSequence = usePipelineStore((state) => state.stopIncidentSequence)
  const canPlay = animationStops.length >= 2 && !detailNodeId
  const interruptedNames = interruptedEdgeIds
    .map((id) => {
      const edge = edges.find((entry) => entry.id === id)
      return edge ? edgeDisplayName(edge, nodes) : id
    })
    .join(', ')
  const failedNames = failedNodeIds
    .map((id) => nodes.find((node) => node.id === id)?.label ?? id)
    .join(', ')

  return (
    <>
      <div className={`pointer-events-auto absolute left-3 z-20 rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] p-1.5 shadow-lg ${detailNodeId ? 'top-14' : 'top-3'}`}>
        <div className="mb-1 px-0.5 font-mono text-[9px] text-[var(--theme-muted)]">
          {detailNodeId ? 'Detailed view' : `Region ${activeRegion}`}
        </div>
        {detailNodeId ? (
          <button
            type="button"
            onClick={leaveDetailView}
            className="h-7 rounded-[5px] border border-[var(--theme-accent)] px-2 font-mono text-[10px] text-[var(--theme-accent)]"
          >
            Back
          </button>
        ) : (
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${grid}, minmax(0, 1fr))` }}>
          {regionIds(regionCount).map((region) => {
            const selected = region === activeRegion
            return (
              <button
                key={region}
                type="button"
                aria-pressed={selected}
                aria-label={`Region ${region}`}
                title={`Fly to region ${region}`}
                onClick={() => flyToRegion(region)}
                className={`h-7 w-7 rounded-[5px] border font-mono text-[10px] ${
                  selected
                    ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                    : 'border-[var(--theme-border)] text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
                }`}
              >
                {region}
              </button>
            )
          })}
        </div>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] px-2.5 py-1.5 shadow-lg">
          <div className="min-w-0">
            <div className="truncate font-mono text-[10px] text-[var(--theme-text)]">
              {savedPipelineName ?? 'Shared pipeline'}
            </div>
            <div className="truncate font-mono text-[9px] text-[var(--theme-muted)]">
              {animationPlaying
                ? `Flying over region ${activeRegion}`
                : canPlay
                  ? animationStops.join(' → ')
                  : `Region ${activeRegion}`}
            </div>
            {!detailNodeId && nodes.some((node) => node.hasDetailView) ? (
              <div className="truncate font-mono text-[9px] text-[var(--theme-muted)]">
                Click a detailed-view node to open it
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={toggleViewMode}
            title={viewMode === '2d' ? 'Return to the orbiting 3D scene' : 'Show the same topology as a flat 2D diagram'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              viewMode === '2d'
                ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                : 'border-[var(--theme-border)] text-[var(--theme-text)]'
            }`}
          >
            {viewMode === '2d' ? <Box size={11} /> : <Square size={11} />}
            {viewMode === '2d' ? '3D view' : '2D view'}
          </button>
          <button
            type="button"
            disabled={!animationPlaying && !canPlay}
            onClick={() => (animationPlaying ? stopRegionAnimation() : playRegionAnimation())}
            className="inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border border-[var(--theme-accent)] px-2.5 font-mono text-[10px] text-[var(--theme-accent)] disabled:opacity-50"
          >
            {animationPlaying ? <Square size={11} /> : <Play size={11} />}
            {animationPlaying ? 'Stop' : canPlay ? `Play ${animationDuration}s` : 'Play'}
          </button>
          <button
            type="button"
            onClick={toggleAutoRotate}
            title={autoRotate ? 'Pause camera auto-rotation' : 'Turn on camera auto-rotation'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              autoRotate
                ? 'border-[var(--theme-border)] text-[var(--theme-text)]'
                : 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
            }`}
          >
            {autoRotate ? <Pause size={11} /> : <Play size={11} />}
            {autoRotate ? 'Stop spin' : 'Start spin'}
          </button>
          <button
            type="button"
            onClick={toggleTrafficMode}
            className={`inline-flex h-8 items-center justify-center rounded-[5px] border px-2.5 font-mono text-[10px] ${
              trafficMode === 'high'
                ? 'border-[#E9BC67] text-[#E9BC67]'
                : 'border-[var(--theme-border)] text-[var(--theme-text)]'
            }`}
          >
            {trafficMode === 'high' ? 'High load' : 'Normal traffic'}
          </button>
          <button
            type="button"
            onClick={toggleAlert}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              alertActive ? 'border-[#F27570] text-[#F27570]' : 'border-[var(--theme-border)] text-[var(--theme-text)]'
            }`}
          >
            <AlertTriangle size={11} />
            {alertActive ? 'Resolve alert' : 'Trigger alert'}
          </button>
          {incidentSteps.length > 0 && (
            <button
              type="button"
              onClick={() => (incidentPlaying ? stopIncidentSequence() : playIncidentSequence())}
              className={`inline-flex h-8 items-center justify-center rounded-[5px] border px-2.5 font-mono text-[10px] ${
                incidentPlaying
                  ? 'border-[#F27570] text-[#F27570]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)]'
              }`}
            >
              {incidentPlaying ? 'Stop incidents' : 'Play incidents'}
            </button>
          )}
          <button
            type="button"
            onClick={toggleNodeSpin}
            title={nodeSpin ? 'Pause idle node rotation' : 'Turn on idle node rotation'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              nodeSpin
                ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                : 'border-[var(--theme-border)] text-[var(--theme-text)]'
            }`}
          >
            {nodeSpin ? <Pause size={11} /> : <Play size={11} />}
            {nodeSpin ? 'Stop node spin' : 'Spin nodes'}
          </button>
          {(interruptedNames || failedNames) && (
            <div className="max-w-[220px] font-mono text-[9px] text-[var(--theme-muted)]">
              {interruptedNames ? `Interrupted: ${interruptedNames}` : ''}
              {interruptedNames && failedNames ? ' · ' : ''}
              {failedNames ? `Failed: ${failedNames}` : ''}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
