import { Box, GitBranch, Type } from 'lucide-react'
import { nextGroupLabelName } from '../lib/groupLabels'
import { usePipelineStore } from '../store/usePipelineStore'
import { Tooltip } from './Tooltip'

const insertButton =
  'inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-[var(--theme-border)] bg-transparent text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
const activeInsertButton =
  'inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-[var(--theme-accent)] bg-[color-mix(in_srgb,var(--theme-accent)_18%,transparent)] text-[var(--theme-accent)]'

export function InsertToolbar() {
  const addNode = usePipelineStore((state) => state.addNode)
  const addGroupLabel = usePipelineStore((state) => state.addGroupLabel)
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const vectorDrawMode = usePipelineStore((state) => state.vectorDrawMode)
  const toggleVectorDrawMode = usePipelineStore((state) => state.toggleVectorDrawMode)

  return (
    <div className="pointer-events-auto absolute left-3 top-1/2 z-30 flex -translate-y-1/2 flex-col gap-1 rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] p-1.5 shadow-lg">
      <Tooltip text="Insert a node in the current region" side="left">
        <button type="button" onClick={addNode} aria-label="Insert node" title="Insert node" className={insertButton}>
          <Box size={15} />
        </button>
      </Tooltip>
      <Tooltip
        text={vectorDrawMode ? 'Drawing a vector. Esc cancels.' : 'Draw a vector on the canvas'}
        side="left"
      >
        <button
          type="button"
          onClick={toggleVectorDrawMode}
          aria-label="Draw vector"
          aria-pressed={vectorDrawMode}
          title="Draw vector"
          className={vectorDrawMode ? activeInsertButton : insertButton}
        >
          <GitBranch size={15} />
        </button>
      </Tooltip>
      <Tooltip text="Insert a label in the current region" side="left">
        <button
          type="button"
          onClick={() => addGroupLabel(nextGroupLabelName(groupLabels))}
          aria-label="Insert label"
          title="Insert label"
          className={insertButton}
        >
          <Type size={15} />
        </button>
      </Tooltip>
    </div>
  )
}
