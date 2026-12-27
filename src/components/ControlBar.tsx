import { Activity, Box, ChevronUp, Grid3x3, Lock, Maximize2, PanelRight, Pause, Play, Ruler, Scan, Square } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { useEpsCounter } from '../hooks/useEpsCounter'
import { MAX_SPIN_SPEED, MIN_SPIN_SPEED } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'
import { Tooltip } from './Tooltip'
import type { PipelineSceneHandle } from './PipelineScene3D'

const idleButton =
  'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]'
const activeButton =
  'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-accent)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)]'

function ToolbarGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-1 rounded-[7px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_70%,transparent)] px-1.5 py-1 md:w-auto">
      <span className="px-0.5 font-mono text-[8px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

export function ControlBar({ sceneRef }: { sceneRef: RefObject<PipelineSceneHandle | null> }) {
  const viewMode = usePipelineStore((state) => state.viewMode)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const nodeSpin = usePipelineStore((state) => state.nodeSpin)
  const spinSpeed = usePipelineStore((state) => state.spinSpeed)
  const nodeSpinSpeed = usePipelineStore((state) => state.nodeSpinSpeed)
  const editMode = usePipelineStore((state) => state.editMode)
  const snapToGrid = usePipelineStore((state) => state.snapToGrid)
  const spacingGuides = usePipelineStore((state) => state.spacingGuides)
  const lockZAxis = usePipelineStore((state) => state.lockZAxis)
  const toggleEditMode = usePipelineStore((state) => state.toggleEditMode)
  const toggleSnapToGrid = usePipelineStore((state) => state.toggleSnapToGrid)
  const toggleSpacingGuides = usePipelineStore((state) => state.toggleSpacingGuides)
  const toggleLockZAxis = usePipelineStore((state) => state.toggleLockZAxis)
  const toggleToolbar = usePipelineStore((state) => state.toggleToolbar)
  const toggleViewMode = usePipelineStore((state) => state.toggleViewMode)
  const toggleAutoRotate = usePipelineStore((state) => state.toggleAutoRotate)
  const toggleNodeSpin = usePipelineStore((state) => state.toggleNodeSpin)
  const setSpinSpeed = usePipelineStore((state) => state.setSpinSpeed)
  const setNodeSpinSpeed = usePipelineStore((state) => state.setNodeSpinSpeed)
  const eps = useEpsCounter(trafficMode, alertActive)

  return (
    <header className="relative z-50 border-b border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2 md:px-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-2 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)]">
            <Activity size={14} className="text-[var(--theme-accent)]" />
          </div>
          <div>
            <div className="text-[12px] font-semibold text-[var(--theme-text)]">3D Pipeline</div>
            <div className="hidden font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--theme-muted)] sm:block">
              System flow visualizer
            </div>
          </div>
        </div>

        <Tooltip text="The pipeline is running and sending signals" align="start">
          <div className="flex items-center gap-2 rounded-full border border-[var(--theme-border)] px-2 py-0.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#51CFAC] opacity-50" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#51CFAC]" />
            </span>
            <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-[#51CFAC]">
              Pipeline LIVE
            </span>
          </div>
        </Tooltip>

        <Tooltip text="Estimated events per second across the topology" align="start">
          <div className="rounded-full border border-[var(--theme-border)] px-2 py-0.5 font-mono text-[10px] text-[var(--theme-text)]">
            {eps.toLocaleString()} eps
          </div>
        </Tooltip>

        <div className="flex w-full flex-wrap items-stretch justify-start gap-1.5">
          <ToolbarGroup label="View">
            <Tooltip
              text={viewMode === '2d' ? 'Return to the orbiting 3D scene' : 'Show the same topology as a flat 2D diagram'}
              align="start"
            >
              <button
                type="button"
                onClick={toggleViewMode}
                className={`${idleButton} ${viewMode === '2d' ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
              >
                {viewMode === '2d' ? <Box size={12} /> : <Square size={12} />}
                {viewMode === '2d' ? '3D view' : '2D view'}
              </button>
            </Tooltip>
            <Tooltip text={editMode ? 'Close the topology editor' : 'Open the topology editor'} align="start">
              <button
                type="button"
                onClick={toggleEditMode}
                aria-pressed={editMode}
                className={editMode ? activeButton : idleButton}
              >
                <PanelRight size={12} />
                Edit Mode
              </button>
            </Tooltip>
            <Tooltip
              text={
                snapToGrid === true
                  ? 'Turn off snap to grid'
                  : 'Snap dragged nodes to the floor grid'
              }
              align="start"
            >
              <button
                type="button"
                onClick={toggleSnapToGrid}
                aria-pressed={snapToGrid === true}
                className={
                  snapToGrid === true
                    ? 'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-accent)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)]'
                    : idleButton
                }
              >
                <Grid3x3 size={12} />
                {snapToGrid === true ? 'Stop snap' : 'Snap grid'}
              </button>
            </Tooltip>
            <Tooltip
              text={
                spacingGuides === true
                  ? 'Turn off alignment and equal-spacing guides'
                  : 'Show alignment and equal-spacing guides while dragging nodes'
              }
              align="start"
            >
              <button
                type="button"
                onClick={toggleSpacingGuides}
                aria-pressed={spacingGuides === true}
                className={
                  spacingGuides === true
                    ? 'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-accent)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)]'
                    : idleButton
                }
              >
                <Ruler size={12} />
                {spacingGuides === true ? 'Stop guides' : 'Spacing guides'}
              </button>
            </Tooltip>
            <Tooltip
              text={
                viewMode === '2d'
                  ? 'Z lock applies in the 3D view'
                  : lockZAxis === true
                    ? 'Allow dragged nodes and vector handles to move on Z'
                    : 'Keep dragged nodes and vector handles on their current Z in the 3D view'
              }
              align="start"
            >
              <button
                type="button"
                onClick={toggleLockZAxis}
                disabled={viewMode === '2d'}
                aria-pressed={lockZAxis === true}
                className={
                  lockZAxis === true && viewMode !== '2d'
                    ? 'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-accent)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)] disabled:cursor-not-allowed disabled:opacity-50'
                    : `${idleButton} disabled:cursor-not-allowed disabled:opacity-50`
                }
              >
                <Lock size={12} />
                {lockZAxis === true ? 'Unlock Z' : 'Lock Z'}
              </button>
            </Tooltip>
            <Tooltip text="Frame every node in the current view" align="start">
              <button type="button" onClick={() => sceneRef.current?.fitAll()} className={idleButton}>
                <Maximize2 size={12} />
                Fit all
              </button>
            </Tooltip>
            <Tooltip text="Zoom to the selected nodes or vector" align="start">
              <button type="button" onClick={() => sceneRef.current?.zoomToSelection()} className={idleButton}>
                <Scan size={12} />
                Zoom selection
              </button>
            </Tooltip>
            <Tooltip text="Hide the top toolbar and give the canvas more room" align="start">
              <button type="button" onClick={toggleToolbar} className={idleButton}>
                <ChevronUp size={12} />
                Hide toolbar
              </button>
            </Tooltip>
          </ToolbarGroup>

          <ToolbarGroup label="Motion">
            <Tooltip text={autoRotate ? 'Pause camera auto-rotation' : 'Turn on camera auto-rotation'} align="start">
              <button
                type="button"
                onClick={toggleAutoRotate}
                className={`${idleButton} ${autoRotate ? '' : 'border-[var(--theme-accent)] text-[var(--theme-accent)]'}`}
              >
                {autoRotate ? <Pause size={12} /> : <Play size={12} />}
                {autoRotate ? 'Stop spin' : 'Start spin'}
              </button>
            </Tooltip>
            <Tooltip text={nodeSpin ? 'Pause idle node rotation' : 'Turn on idle node rotation'} align="start">
              <button
                type="button"
                onClick={toggleNodeSpin}
                className={`${idleButton} ${nodeSpin ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
              >
                {nodeSpin ? <Pause size={12} /> : <Play size={12} />}
                {nodeSpin ? 'Stop node spin' : 'Spin nodes'}
              </button>
            </Tooltip>
            <Tooltip text="Set how fast the camera orbits" align="start">
              <label className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
                Spin
                <input
                  type="range"
                  min={MIN_SPIN_SPEED}
                  max={MAX_SPIN_SPEED}
                  step={0.05}
                  value={spinSpeed}
                  onChange={(event) => setSpinSpeed(Number(event.target.value))}
                  className="w-16"
                  aria-label="Spin speed"
                />
                <span className="w-8 text-right text-[var(--theme-muted)]">{spinSpeed.toFixed(2)}x</span>
              </label>
            </Tooltip>
            <Tooltip text="Set how fast the nodes rotate" align="start">
              <label className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
                Node spin
                <input
                  type="range"
                  min={MIN_SPIN_SPEED}
                  max={MAX_SPIN_SPEED}
                  step={0.05}
                  value={Number.isFinite(nodeSpinSpeed) ? nodeSpinSpeed : 1}
                  onChange={(event) => setNodeSpinSpeed(Number(event.target.value))}
                  className="w-16"
                  aria-label="Node spin speed"
                />
                <span className="w-8 text-right text-[var(--theme-muted)]">
                  {(Number.isFinite(nodeSpinSpeed) ? nodeSpinSpeed : 1).toFixed(2)}x
                </span>
              </label>
            </Tooltip>
          </ToolbarGroup>
        </div>
      </div>
    </header>
  )
}
