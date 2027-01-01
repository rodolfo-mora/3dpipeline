import { ChevronDown, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode, type RefObject } from 'react'
import {
  MAX_LABEL_DISTANCE,
  MAX_LABEL_FONT_SIZE,
  MAX_LINE_WIDTH,
  MAX_NODE_SIZE,
  MAX_PACKET_SIZE,
  MAX_PACKET_SPEED,
  MIN_LABEL_DISTANCE,
  MIN_LABEL_FONT_SIZE,
  MIN_LINE_WIDTH,
  MIN_NODE_SIZE,
  MIN_PACKET_SIZE,
  MIN_PACKET_SPEED,
  clampLabelDistance,
  clampNodeSize,
  regionAt,
} from '../lib/constants'
import { CURVE_OFFSET_LIMIT, edgeDisplayName, edgeEndLabel, isFreeEdgeEnd, setEdgeEnd } from '../lib/edgeGeometry'
import { failoverIsActive, isFailoverEdge, primaryEdges } from '../lib/failover'
import { searchTopology } from '../lib/search'
import {
  failoverNodeIsActive,
  isFailoverNode,
  nodeIsFailed,
  primaryNodes,
  watchedIds,
} from '../lib/nodeFailover'
import { edgeLineStyle, edgeLineWidth, edgePacketShape, edgePacketSize } from '../lib/links'
import { THEME_PRESETS } from '../lib/theme'
import { derivedFloorHex } from '../lib/threeScene'
import { BUILTIN_NODE_TYPES, MAX_NODE_QUANTITY, MIN_NODE_QUANTITY, nodeTypeName, nodesOfTypeInRegion, typeKey } from '../lib/nodeQuantity'
import { usePipelineStore } from '../store/usePipelineStore'
import { AnimationControl } from './AnimationControl'
import { IncidentControl } from './IncidentControl'
import { RandomInterruptControl } from './RandomInterruptControl'
import { ExportPanel } from './ExportPanel'
import type { PipelineSceneHandle } from './PipelineScene3D'
import { RegionsControl } from './RegionsControl'
import { SnapHeightControl } from './SnapHeightControl'
import { TrafficControl } from './TrafficControl'
import { TopologyPanel } from './TopologyPanel'
import {
  COLOR_PALETTE,
  COLOR_SWATCHES,
  DEFAULT_RESPONSE_COLOR,
  EDGE_KINDS,
  FLOW_DIRECTIONS,
  LINE_STYLES,
  NODE_ICONS,
  NODE_KINDS,
  NODE_SHAPES,
  PACKET_SHAPES,
  type EdgeConfig,
  type EdgeKind,
  type FlowDirection,
  type LineStyle,
  type NodeConfig,
  type NodeIcon,
  type NodeKind,
  type NodeShape,
  type PacketShape,
  type Vec3,
} from '../types/pipeline'

const EDITOR_TABS = [
  { id: 'scene', label: 'Scene' },
  { id: 'nodes', label: 'Nodes' },
  { id: 'vectors', label: 'Vectors' },
  { id: 'labels', label: 'Labels' },
  { id: 'save', label: 'Save' },
  { id: 'export', label: 'Export' },
] as const

type EditorTab = (typeof EDITOR_TABS)[number]['id']

function FieldLabel({ children }: { children: string }) {
  return <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">{children}</label>
}

function CollapsibleSection({
  title,
  children,
  className = 'space-y-2',
  open,
  onOpenChange,
  action,
}: {
  title: string
  children: ReactNode
  className?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  action?: ReactNode
}) {
  return (
    <section className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
        >
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">{title}</span>
          <ChevronDown
            size={14}
            className={`shrink-0 text-[var(--theme-muted)] transition-transform ${open ? '' : '-rotate-90'}`}
          />
        </button>
        {action}
      </div>
      {open && <div className={`mt-2 ${className}`}>{children}</div>}
    </section>
  )
}

function ColorField({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  const selected = value.toLowerCase()
  const [moreColors, setMoreColors] = useState(false)

  return (
    <div className="space-y-2">
      <div>
        <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]">Presets</div>
        <div className="flex flex-wrap gap-1.5">
          {COLOR_PALETTE.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Use preset color ${color}`}
              onClick={() => onChange(color)}
              className={`h-6 w-6 rounded-full border ${selected === color.toLowerCase() ? 'border-white' : 'border-[var(--theme-border)]'}`}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setMoreColors((open) => !open)}
        className="font-mono text-[10px] text-[var(--theme-accent)]"
      >
        {moreColors ? 'Fewer colors' : 'More colors'}
      </button>
      {moreColors && (
        <div>
          <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]">Palette</div>
          <div className="grid grid-cols-8 gap-1.5">
            {COLOR_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use palette color ${color}`}
                onClick={() => onChange(color)}
                className={`h-6 w-6 rounded-md border ${selected === color.toLowerCase() ? 'border-white' : 'border-[var(--theme-border)]'}`}
                style={{ background: color }}
              />
            ))}
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <input type="color" value={normalizeHex(value)} onChange={(event) => onChange(event.target.value)} />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
        />
      </div>
    </div>
  )
}

function normalizeHex(value: string): string {
  return /^#([0-9a-fA-F]{6})$/.test(value) ? value : '#38bdf8'
}

function AxisSlider({
  label,
  value,
  min,
  max,
  step = 0.05,
  numberStep,
  decimals = 2,
  ariaLabel,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  numberStep?: number
  decimals?: number
  ariaLabel?: string
  onChange: (value: number) => void
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[var(--theme-muted)]">
        <span>{label}</span>
        <input
          type="number"
          step={numberStep ?? step}
          aria-label={ariaLabel ? `${ariaLabel} value` : undefined}
          value={Number(value.toFixed(decimals))}
          onChange={(event) => onChange(Number(event.target.value))}
          className="w-16 rounded border border-[var(--theme-border)] bg-[var(--theme-surface)] px-1 py-0.5 text-right text-[var(--theme-text)] outline-none"
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full"
      />
    </div>
  )
}

function Vec3Editor({
  value,
  min,
  max,
  onChange,
}: {
  value: Vec3
  min: number
  max: number
  onChange: (next: Vec3) => void
}) {
  return (
    <div className="space-y-2">
      <AxisSlider label="X" value={value[0]} min={min} max={max} onChange={(x) => onChange([x, value[1], value[2]])} />
      <AxisSlider label="Y" value={value[1]} min={min} max={max} onChange={(y) => onChange([value[0], y, value[2]])} />
      <AxisSlider label="Z" value={value[2]} min={min} max={max} onChange={(z) => onChange([value[0], value[1], z])} />
    </div>
  )
}

export function EditorPanel({ sceneRef }: { sceneRef: RefObject<PipelineSceneHandle | null> }) {
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const selectedEdgeId = usePipelineStore((state) => state.selectedEdgeId)
  const selectedLabelId = usePipelineStore((state) => state.selectedLabelId)
  const selectionEpoch = usePipelineStore((state) => state.selectionEpoch)
  const selectLabel = usePipelineStore((state) => state.selectLabel)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const floorColor = usePipelineStore((state) => state.floorColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
  const labelFontSize = usePipelineStore((state) => state.labelFontSize)
  const labelDistance = usePipelineStore((state) => state.labelDistance)
  const resolvedLabelDistance = clampLabelDistance(Number.isFinite(labelDistance) ? labelDistance : 1)
  const nodeSize = usePipelineStore((state) => state.nodeSize)
  const resolvedNodeSize = clampNodeSize(Number.isFinite(nodeSize) ? nodeSize : 1)
  const themeWindow = usePipelineStore((state) => state.themeWindow)
  const themePanel = usePipelineStore((state) => state.themePanel)
  const themeAccent = usePipelineStore((state) => state.themeAccent)
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const addGroupLabel = usePipelineStore((state) => state.addGroupLabel)
  const updateGroupLabel = usePipelineStore((state) => state.updateGroupLabel)
  const toggleGroupLabelNode = usePipelineStore((state) => state.toggleGroupLabelNode)
  const removeGroupLabel = usePipelineStore((state) => state.removeGroupLabel)
  const addNode = usePipelineStore((state) => state.addNode)
  const setNodeTypeQuantity = usePipelineStore((state) => state.setNodeTypeQuantity)
  const activeRegion = usePipelineStore((state) => state.activeRegion)
  const detailNodeId = usePipelineStore((state) => state.detailNodeId)
  const setNodeDetailView = usePipelineStore((state) => state.setNodeDetailView)
  const enterDetailView = usePipelineStore((state) => state.enterDetailView)
  const updateNode = usePipelineStore((state) => state.updateNode)
  const removeNode = usePipelineStore((state) => state.removeNode)
  const addEdge = usePipelineStore((state) => state.addEdge)
  const addFreeEdge = usePipelineStore((state) => state.addFreeEdge)
  const updateEdge = usePipelineStore((state) => state.updateEdge)
  const removeEdge = usePipelineStore((state) => state.removeEdge)
  const interruptedEdgeIds = usePipelineStore((state) => state.interruptedEdgeIds)
  const interruptEdgeId = usePipelineStore((state) => state.interruptEdgeId)
  const failedNodeIds = usePipelineStore((state) => state.failedNodeIds)
  const failNodeId = usePipelineStore((state) => state.failNodeId)
  const setInterruptEdgeId = usePipelineStore((state) => state.setInterruptEdgeId)
  const toggleInterruptFlow = usePipelineStore((state) => state.toggleInterruptFlow)
  const setFailNodeId = usePipelineStore((state) => state.setFailNodeId)
  const toggleFailNode = usePipelineStore((state) => state.toggleFailNode)
  const setEdgeInterrupted = usePipelineStore((state) => state.setEdgeInterrupted)
  const setNodeFailed = usePipelineStore((state) => state.setNodeFailed)
  const selectNode = usePipelineStore((state) => state.selectNode)
  const toggleNodeSelection = usePipelineStore((state) => state.toggleNodeSelection)
  const selectEdge = usePipelineStore((state) => state.selectEdge)
  const setEditMode = usePipelineStore((state) => state.setEditMode)
  const setBackgroundColor = usePipelineStore((state) => state.setBackgroundColor)
  const setFloorColor = usePipelineStore((state) => state.setFloorColor)
  const setLabelColor = usePipelineStore((state) => state.setLabelColor)
  const setLabelFontSize = usePipelineStore((state) => state.setLabelFontSize)
  const setLabelDistance = usePipelineStore((state) => state.setLabelDistance)
  const setNodeSize = usePipelineStore((state) => state.setNodeSize)
  const setThemeWindow = usePipelineStore((state) => state.setThemeWindow)
  const setThemePanel = usePipelineStore((state) => state.setThemePanel)
  const setThemeAccent = usePipelineStore((state) => state.setThemeAccent)
  const undo = usePipelineStore((state) => state.undo)
  const redo = usePipelineStore((state) => state.redo)
  const copySelection = usePipelineStore((state) => state.copySelection)
  const pasteClipboard = usePipelineStore((state) => state.pasteClipboard)
  const duplicateSelection = usePipelineStore((state) => state.duplicateSelection)
  const deleteSelection = usePipelineStore((state) => state.deleteSelection)
  const alignSelection = usePipelineStore((state) => state.alignSelection)
  const distributeSelection = usePipelineStore((state) => state.distributeSelection)
  const flyToRegion = usePipelineStore((state) => state.flyToRegion)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const [searchQuery, setSearchQuery] = useState('')
  const searchHits = useMemo(() => searchTopology(searchQuery, nodes, edges), [searchQuery, nodes, edges])
  const jumpToHit = (kind: 'node' | 'edge', id: string) => {
    if (kind === 'node') {
      const node = nodes.find((entry) => entry.id === id)
      selectNode(id)
      if (node) flyToRegion(regionAt(node.position[0], node.position[2]))
      return
    }
    selectEdge(id)
    const edge = edges.find((entry) => entry.id === id)
    const anchor = nodes.find((entry) => entry.id === edge?.source) ?? nodes.find((entry) => entry.id === edge?.target)
    if (anchor) flyToRegion(regionAt(anchor.position[0], anchor.position[2]))
  }

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId) ?? null
  const interruptibleEdges = primaryEdges(edges)
  const failCandidates = primaryNodes(nodes)
  const interruptActive = Boolean(interruptEdgeId && interruptedEdgeIds.includes(interruptEdgeId))
  const failActive = Boolean(failNodeId && failedNodeIds.includes(failNodeId))
  const edgeLabel = (edgeId: string) => {
    const edge = edges.find((entry) => entry.id === edgeId)
    if (!edge) return edgeId
    return edgeDisplayName(edge, nodes)
  }
  const [nodeType, setNodeType] = useState('VictoriaMetrics')
  const [quantity, setQuantity] = useState(1)
  const [labelText, setLabelText] = useState('')
  const selectedLabel = groupLabels.find((label) => label.id === selectedLabelId) ?? groupLabels[0] ?? null
  const typeOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: string[] = []
    for (const node of nodes) {
      const typeName = nodeTypeName(node)
      const key = typeName.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      options.push(typeName)
    }
    for (const typeName of BUILTIN_NODE_TYPES) {
      const key = typeName.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      options.push(typeName)
    }
    return options
  }, [nodes])
  const currentQuantity = nodesOfTypeInRegion(nodes, nodeType, activeRegion).length
  const selectedNodeKey = (selectedNodeIds ?? []).join('|')
  const selectionToken = selectedEdgeId
    ? `edge:${selectedEdgeId}`
    : selectedLabelId
      ? `label:${selectedLabelId}:${selectionEpoch}`
      : selectedNodeKey
        ? `nodes:${selectedNodeKey}`
        : ''
  const [tab, setTab] = useState<EditorTab>(() => {
    if (selectedEdgeId) return 'vectors'
    if (selectedLabelId) return 'labels'
    if (selectedNodeKey) return 'nodes'
    return 'scene'
  })
  const [collapsedSections, setCollapsedSections] = useState<ReadonlySet<string>>(() => new Set())
  const [seenSelection, setSeenSelection] = useState(selectionToken)
  if (selectionToken !== seenSelection) {
    setSeenSelection(selectionToken)
    if (selectedEdgeId) setTab('vectors')
    else if (selectedLabelId) setTab('labels')
    else if (selectedNodeKey) setTab('nodes')
  }

  const sectionOpen = (title: string) => !collapsedSections.has(title)
  const setSectionOpen = (title: string, open: boolean) => {
    setCollapsedSections((current) => {
      const next = new Set(current)
      if (open) next.delete(title)
      else next.add(title)
      return next
    })
  }

  return (
    <aside className="flex h-full w-full flex-col border-l border-[var(--theme-border)] bg-[var(--theme-panel)]">
      <div className="flex items-center justify-between border-b border-[var(--theme-border)] px-4 py-3">
        <div>
          <div className="text-xs font-semibold text-[var(--theme-text)]">Editor</div>
          <div className="truncate font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
            {savedPipelineName ?? 'Live topology'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            className="rounded-md border border-[var(--theme-border)] p-1.5 text-[var(--theme-text)] hover:bg-[var(--theme-surface)]"
            title="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={redo}
            className="rounded-md border border-[var(--theme-border)] p-1.5 text-[var(--theme-text)] hover:bg-[var(--theme-surface)]"
            title="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="rounded-md border border-[var(--theme-border)] p-1.5 text-[var(--theme-text)] hover:bg-[var(--theme-surface)]"
            title="Close editor"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Editor sections"
        className="grid grid-cols-3 gap-1.5 border-b border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_70%,transparent)] px-3 py-2.5"
      >
        {EDITOR_TABS.map((entry) => {
          const active = tab === entry.id
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(entry.id)}
              className={`cursor-pointer rounded-t-[7px] rounded-b-[4px] border px-1 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-[color,background-color,border-color,box-shadow] ${
                active
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)] text-[var(--theme-accent)] shadow-[inset_0_-2px_0_0_var(--theme-accent)] hover:bg-[color-mix(in_srgb,var(--theme-accent)_14%,var(--theme-panel))]'
                  : 'border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_88%,var(--theme-panel))] text-[var(--theme-muted)] hover:border-[var(--theme-accent)] hover:bg-[var(--theme-panel)] hover:text-[var(--theme-accent)] hover:shadow-[inset_0_-2px_0_0_color-mix(in_srgb,var(--theme-accent)_55%,transparent)]'
              }`}
            >
              {entry.label}
            </button>
          )
        })}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="space-y-1.5">
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search nodes and vectors"
            aria-label="Search nodes and vectors"
            className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
          />
          {searchHits.length > 0 && (
            <div className="space-y-1">
              {searchHits.map((hit) => (
                <button
                  key={`${hit.kind}-${hit.id}`}
                  type="button"
                  onClick={() => jumpToHit(hit.kind, hit.id)}
                  className="flex w-full items-center justify-between rounded-md border border-[var(--theme-border)] px-2 py-1 text-left font-mono text-[10px] text-[var(--theme-text)]"
                >
                  <span className="truncate">{hit.label}</span>
                  <span className="text-[var(--theme-muted)]">{hit.kind}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={copySelection} className="rounded-md border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
              Copy
            </button>
            <button type="button" onClick={pasteClipboard} className="rounded-md border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
              Paste
            </button>
            <button type="button" onClick={duplicateSelection} className="rounded-md border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
              Duplicate
            </button>
            <button type="button" onClick={deleteSelection} className="rounded-md border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
              Delete
            </button>
          </div>
        </div>
        {tab === 'scene' && (
          <>
            <CollapsibleSection
              title="Regions"
              open={sectionOpen('Regions')}
              onOpenChange={(open) => setSectionOpen('Regions', open)}
            >
              <RegionsControl />
            </CollapsibleSection>

            <CollapsibleSection
              title="Animate"
              open={sectionOpen('Animate')}
              onOpenChange={(open) => setSectionOpen('Animate', open)}
            >
              <AnimationControl />
            </CollapsibleSection>

            <CollapsibleSection
              title="Traffic"
              open={sectionOpen('Traffic')}
              onOpenChange={(open) => setSectionOpen('Traffic', open)}
            >
              <TrafficControl />
              <IncidentControl />
            </CollapsibleSection>

            <CollapsibleSection
              title="Background walls"
              open={sectionOpen('Background walls')}
              onOpenChange={(open) => setSectionOpen('Background walls', open)}
            >
              <ColorField value={backgroundColor} onChange={setBackgroundColor} />
            </CollapsibleSection>

            <CollapsibleSection
              title="Floor"
              open={sectionOpen('Floor')}
              onOpenChange={(open) => setSectionOpen('Floor', open)}
            >
              <ColorField value={floorColor} onChange={setFloorColor} />
            </CollapsibleSection>

            <CollapsibleSection
              title="Theme"
              className="space-y-3"
              open={sectionOpen('Theme')}
              onOpenChange={(open) => setSectionOpen('Theme', open)}
            >
              <div className="flex flex-wrap gap-1.5">
                {THEME_PRESETS.map((preset) => {
                  const active =
                    themeWindow.toLowerCase() === preset.theme.window.toLowerCase() &&
                    themePanel.toLowerCase() === preset.theme.panel.toLowerCase() &&
                    themeAccent.toLowerCase() === preset.theme.accent.toLowerCase()
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setThemeWindow(preset.theme.window)
                        setThemePanel(preset.theme.panel)
                        setThemeAccent(preset.theme.accent)
                        if (preset.scene) {
                          setBackgroundColor(preset.scene.background)
                          setFloorColor(derivedFloorHex(preset.scene.background))
                          setLabelColor(preset.scene.label)
                        }
                      }}
                      className={`rounded-md border px-2 py-1 font-mono text-[10px] ${
                        active
                          ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                          : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  )
                })}
              </div>
              <div>
                <FieldLabel>Window</FieldLabel>
                <ColorField value={themeWindow} onChange={setThemeWindow} />
              </div>
              <div>
                <FieldLabel>Panels</FieldLabel>
                <ColorField value={themePanel} onChange={setThemePanel} />
              </div>
              <div>
                <FieldLabel>Accent</FieldLabel>
                <ColorField value={themeAccent} onChange={setThemeAccent} />
              </div>
            </CollapsibleSection>

            <CollapsibleSection
              title="Node"
              className="space-y-3"
              open={sectionOpen('Node')}
              onOpenChange={(open) => setSectionOpen('Node', open)}
            >
              <div>
                <FieldLabel>Label color</FieldLabel>
                <ColorField value={labelColor} onChange={setLabelColor} />
              </div>
              <div>
                <FieldLabel>Label size</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={MIN_LABEL_FONT_SIZE}
                    max={MAX_LABEL_FONT_SIZE}
                    step={1}
                    value={labelFontSize}
                    onChange={(event) => setLabelFontSize(Number(event.target.value))}
                    className="min-w-0 flex-1"
                    aria-label="Node label size"
                  />
                  <input
                    type="number"
                    min={MIN_LABEL_FONT_SIZE}
                    max={MAX_LABEL_FONT_SIZE}
                    step={1}
                    value={labelFontSize}
                    onChange={(event) => setLabelFontSize(Number(event.target.value))}
                    className="w-14 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                    aria-label="Node label size in pixels"
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Label distance</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={MIN_LABEL_DISTANCE}
                    max={MAX_LABEL_DISTANCE}
                    step={0.05}
                    value={resolvedLabelDistance}
                    onChange={(event) => setLabelDistance(Number(event.target.value))}
                    className="min-w-0 flex-1"
                    aria-label="Node label distance"
                  />
                  <input
                    type="number"
                    min={MIN_LABEL_DISTANCE}
                    max={MAX_LABEL_DISTANCE}
                    step={0.05}
                    value={resolvedLabelDistance}
                    onChange={(event) => setLabelDistance(Number(event.target.value))}
                    className="w-14 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                    aria-label="Node label distance multiplier"
                  />
                </div>
              </div>
              <div>
                <FieldLabel>Size</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={MIN_NODE_SIZE}
                    max={MAX_NODE_SIZE}
                    step={0.05}
                    value={resolvedNodeSize}
                    onChange={(event) => setNodeSize(Number(event.target.value))}
                    className="min-w-0 flex-1"
                    aria-label="Node size"
                  />
                  <input
                    type="number"
                    min={MIN_NODE_SIZE}
                    max={MAX_NODE_SIZE}
                    step={0.05}
                    value={resolvedNodeSize}
                    onChange={(event) => setNodeSize(Number(event.target.value))}
                    className="w-14 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                    aria-label="Node size multiplier"
                  />
                </div>
              </div>
            </CollapsibleSection>
          </>
        )}

        {tab === 'labels' && (
        <section className="space-y-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
          <FieldLabel>Labels</FieldLabel>
          <p className="font-mono text-[10px] text-[var(--theme-muted)]">
            Drag a label to move it. Tagged nodes move with the label.
          </p>
          <form
            className="flex gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              addGroupLabel(labelText)
              setLabelText('')
            }}
          >
            <input
              value={labelText}
              onChange={(event) => setLabelText(event.target.value)}
              placeholder="VictoriaStack"
              maxLength={40}
              className="min-w-0 flex-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
            />
            <button
              type="submit"
              className="rounded-md bg-[var(--theme-accent)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--theme-accent-text)]"
            >
              Create
            </button>
          </form>
          {groupLabels.length === 0 ? (
            <p className="font-mono text-[10px] text-[var(--theme-muted)]">Create a label, then drag it anywhere in the scene.</p>
          ) : (
            <div className="space-y-1">
              {groupLabels.map((label) => (
                <button
                  key={label.id}
                  type="button"
                  onClick={() => selectLabel(label.id)}
                  className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                    selectedLabel?.id === label.id ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]' : 'border-[var(--theme-border)] bg-[var(--theme-panel)]/40'
                  }`}
                >
                  <span className="font-mono text-[11px] text-[var(--theme-text)]">{label.text}</span>
                  <span className="font-mono text-[10px] text-[var(--theme-muted)]">
                    {label.nodeIds.length > 0 ? `${label.nodeIds.length} nodes` : 'Free'}
                  </span>
                </button>
              ))}
            </div>
          )}
          {selectedLabel && (
            <div className="space-y-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] p-2">
              <div className="flex items-center gap-1.5">
                <input
                  value={selectedLabel.text}
                  onChange={(event) => updateGroupLabel(selectedLabel.id, { text: event.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    removeGroupLabel(selectedLabel.id)
                  }}
                  className="rounded-md p-1 text-red-400 hover:bg-red-500/10"
                  title="Delete label"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div>
                <FieldLabel>Font color</FieldLabel>
                <ColorField
                  value={selectedLabel.color ?? labelColor}
                  onChange={(color) => updateGroupLabel(selectedLabel.id, { color })}
                />
              </div>
              <div>
                <FieldLabel>Font size</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={MIN_LABEL_FONT_SIZE}
                    max={MAX_LABEL_FONT_SIZE}
                    step={1}
                    value={selectedLabel.fontSize ?? labelFontSize}
                    onChange={(event) => updateGroupLabel(selectedLabel.id, { fontSize: Number(event.target.value) })}
                    className="min-w-0 flex-1"
                    aria-label="Label font size"
                  />
                  <input
                    type="number"
                    min={MIN_LABEL_FONT_SIZE}
                    max={MAX_LABEL_FONT_SIZE}
                    step={1}
                    value={selectedLabel.fontSize ?? labelFontSize}
                    onChange={(event) => updateGroupLabel(selectedLabel.id, { fontSize: Number(event.target.value) })}
                    className="w-14 rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                    aria-label="Label font size in pixels"
                  />
                </div>
              </div>
              <p className="font-mono text-[10px] text-[var(--theme-muted)]">Optional: tag nodes in this group.</p>
              <div className="max-h-36 space-y-1 overflow-auto">
                {nodes.map((node) => (
                  <label key={node.id} className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
                    <input
                      type="checkbox"
                      checked={selectedLabel.nodeIds.includes(node.id)}
                      onChange={() => toggleGroupLabelNode(selectedLabel.id, node.id)}
                    />
                    {node.label}
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>
        )}

        {tab === 'nodes' && (
          <>
            <CollapsibleSection
              title="Create"
              open={sectionOpen('Create')}
              onOpenChange={(open) => setSectionOpen('Create', open)}
            >
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  setNodeTypeQuantity(nodeType, quantity)
                }}
              >
                <div>
                  <FieldLabel>Node type</FieldLabel>
                  <input
                    value={nodeType}
                    onChange={(event) => {
                      setNodeType(event.target.value)
                    }}
                    placeholder="VictoriaMetrics"
                    className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {typeOptions.map((typeName) => (
                    <button
                      key={typeName}
                      type="button"
                      onClick={() => {
                        setNodeType(typeName)
                      }}
                      className={`rounded-md border px-2 py-1 font-mono text-[10px] ${
                        typeKey(typeName) === typeKey(nodeType)
                          ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                          : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                      }`}
                    >
                      {typeName}
                    </button>
                  ))}
                </div>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <FieldLabel>Quantity</FieldLabel>
                    <input
                      type="number"
                      min={MIN_NODE_QUANTITY}
                      max={MAX_NODE_QUANTITY}
                      value={quantity}
                      onChange={(event) => setQuantity(Number(event.target.value))}
                      className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-md bg-[var(--theme-accent)] px-3 py-1.5 font-mono text-[10px] font-semibold text-[var(--theme-accent-text)]"
                  >
                    Create
                  </button>
                </div>
                <p className="font-mono text-[10px] text-[var(--theme-muted)]">
                  {currentQuantity > 0
                    ? `${currentQuantity} ${nodeType.trim() || 'node'} already in region ${activeRegion}. Create adds this many new ones.`
                    : 'Creates this many new nodes of the chosen type.'}
                </p>
              </form>
            </CollapsibleSection>

            <CollapsibleSection
              title="Nodes"
              className="space-y-1"
              open={sectionOpen('Nodes')}
              onOpenChange={(open) => setSectionOpen('Nodes', open)}
              action={
                <button
                  type="button"
                  onClick={addNode}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--theme-accent)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--theme-accent-text)]"
                >
                  <Plus size={12} /> Add
                </button>
              }
            >
              {nodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={(event) => {
                    if (event.shiftKey || event.metaKey || event.ctrlKey) toggleNodeSelection(node.id)
                    else selectNode(node.id)
                  }}
                  className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                    (selectedNodeIds ?? []).includes(node.id) ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]' : 'border-[var(--theme-border)] bg-[var(--theme-panel)]/40'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: node.color }} />
                    <span className="font-mono text-[11px] text-[var(--theme-text)]">{node.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[var(--theme-muted)]">
                    {nodeIsFailed(node.id, failedNodeIds)
                      ? 'failed'
                      : isFailoverNode(node)
                        ? failoverNodeIsActive(node, nodes, edges, failedNodeIds, interruptedEdgeIds)
                          ? 'failover on'
                          : 'failover'
                        : node.hasDetailView
                          ? 'detail'
                          : node.shape}
                  </span>
                </button>
              ))}
            </CollapsibleSection>

            {(selectedNodeIds?.length ?? 0) > 1 && (
              <CollapsibleSection
                title="Layout"
                open={sectionOpen('Layout')}
                onOpenChange={(open) => setSectionOpen('Layout', open)}
              >
                <p className="font-mono text-[10px] text-[var(--theme-muted)]">
                  {selectedNodeIds.length} nodes selected. Drag any selected node to move the group.
                </p>
                <SnapHeightControl key={(selectedNodeIds ?? []).join('|')} />
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['x', 'min', 'Left'],
                      ['x', 'center', 'Center X'],
                      ['x', 'max', 'Right'],
                      ['z', 'min', 'Front'],
                      ['z', 'center', 'Center Z'],
                      ['z', 'max', 'Back'],
                    ] as const
                  ).map(([axis, mode, label]) => (
                    <button
                      key={`${axis}-${mode}`}
                      type="button"
                      onClick={() => alignSelection(axis, mode)}
                      className="rounded-md border border-[var(--theme-border)] px-1 py-1 font-mono text-[9px] text-[var(--theme-text)]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => distributeSelection('x')} className="rounded-md border border-[var(--theme-border)] px-1 py-1 font-mono text-[9px] text-[var(--theme-text)]">
                    Distribute X
                  </button>
                  <button type="button" onClick={() => distributeSelection('z')} className="rounded-md border border-[var(--theme-border)] px-1 py-1 font-mono text-[9px] text-[var(--theme-text)]">
                    Distribute Z
                  </button>
                </div>
              </CollapsibleSection>
            )}

            {selectedNode ? (
              <CollapsibleSection
                title="Edit node"
                className="space-y-3"
                open={sectionOpen('Edit node')}
                onOpenChange={(open) => setSectionOpen('Edit node', open)}
                action={
                  <button type="button" onClick={() => removeNode(selectedNode.id)} className="rounded-md p-1 text-red-400 hover:bg-red-500/10">
                    <Trash2 size={14} />
                  </button>
                }
              >
                <NodeEditor
                  node={selectedNode}
                  nodes={nodes}
                  failed={failedNodeIds.includes(selectedNode.id)}
                  allowDetailView={!detailNodeId}
                  onChange={(patch) => updateNode(selectedNode.id, patch)}
                  onFail={(failed) => setNodeFailed(selectedNode.id, failed)}
                  onToggleDetailView={(enabled) => setNodeDetailView(selectedNode.id, enabled)}
                  onOpenDetailView={() => enterDetailView(selectedNode.id)}
                />
              </CollapsibleSection>
            ) : (
              <p className="font-mono text-[10px] text-[var(--theme-muted)]">Select a node to edit its name, color, and shape.</p>
            )}
          </>
        )}

        {tab === 'save' && (
          <section className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Save / Load</div>
            <TopologyPanel />
          </section>
        )}

        {tab === 'export' && (
          <section className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Export</div>
            <ExportPanel sceneRef={sceneRef} />
          </section>
        )}

        {tab === 'vectors' && (
          <>
            <CollapsibleSection
              title="Flow"
              open={sectionOpen('Flow')}
              onOpenChange={(open) => setSectionOpen('Flow', open)}
            >
              <div>
                <FieldLabel>Vector</FieldLabel>
                <select
                  value={interruptEdgeId ?? ''}
                  onChange={(event) => setInterruptEdgeId(event.target.value || null)}
                  className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
                  aria-label="Vector to interrupt"
                >
                  {interruptibleEdges.map((edge) => (
                    <option key={edge.id} value={edge.id}>
                      {edgeLabel(edge.id)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={toggleInterruptFlow}
                className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
                  interruptActive
                    ? 'border-[#E9BC67] text-[#E9BC67]'
                    : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                }`}
              >
                {interruptActive ? 'Restore flow' : 'Interrupt flow'}
              </button>
              <div>
                <FieldLabel>Node</FieldLabel>
                <select
                  value={failNodeId ?? ''}
                  onChange={(event) => setFailNodeId(event.target.value || null)}
                  className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
                  aria-label="Node to fail"
                >
                  {failCandidates.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={toggleFailNode}
                className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
                  failActive ? 'border-[#F27570] text-[#F27570]' : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                }`}
              >
                {failActive ? 'Restore node' : 'Fail node'}
              </button>
              <RandomInterruptControl />
            </CollapsibleSection>

            <CollapsibleSection
              title="Vectors"
              open={sectionOpen('Vectors')}
              onOpenChange={(open) => setSectionOpen('Vectors', open)}
            >
              <EdgeCreator nodes={nodes} onAdd={addEdge} onAddFree={addFreeEdge} />
              <p className="font-mono text-[10px] leading-4 text-[var(--theme-muted)]">
                Click a vector on the canvas to select it. Drag the center handle to reshape it, or drag either end onto a node or the canvas. An end snaps onto a node when it comes close.
              </p>
              <div className="space-y-1">
                {edges.map((edge) => {
                  const source = edgeEndLabel(edge, 'source', nodes)
                  const target = edgeEndLabel(edge, 'target', nodes)
                  return (
                    <button
                      key={edge.id}
                      type="button"
                      onClick={() => selectEdge(edge.id)}
                      className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                        selectedEdgeId === edge.id ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]' : 'border-[var(--theme-border)] bg-[var(--theme-panel)]/40'
                      }`}
                    >
                      <span className="truncate font-mono text-[10px] text-[var(--theme-text)]">
                        {source} → {target}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[10px] text-[var(--theme-muted)]">
                        {isFailoverEdge(edge)
                          ? failoverIsActive(edge, interruptedEdgeIds, edges, nodes, failedNodeIds)
                            ? 'failover on'
                            : 'failover'
                          : interruptedEdgeIds.includes(edge.id) ||
                              failedNodeIds.includes(edge.source) ||
                              failedNodeIds.includes(edge.target)
                            ? 'interrupted'
                            : edge.flowDirection}
                      </span>
                    </button>
                  )
                })}
              </div>
            </CollapsibleSection>

            {selectedEdge ? (
              <CollapsibleSection
                title="Edit vector"
                className="space-y-3"
                open={sectionOpen('Edit vector')}
                onOpenChange={(open) => setSectionOpen('Edit vector', open)}
                action={
                  <button type="button" onClick={() => removeEdge(selectedEdge.id)} className="rounded-md p-1 text-red-400 hover:bg-red-500/10">
                    <Trash2 size={14} />
                  </button>
                }
              >
                <EdgeEditor
                  edge={selectedEdge}
                  nodes={nodes}
                  edges={edges}
                  interrupted={interruptedEdgeIds.includes(selectedEdge.id)}
                  onChange={(patch) => {
                    const nextSource = patch.source ?? selectedEdge.source
                    const nextTarget = patch.target ?? selectedEdge.target
                    if (patch.source !== undefined && patch.source !== selectedEdge.source) {
                      const point =
                        selectedEdge.sourcePoint ??
                        nodes.find((node) => node.id === selectedEdge.source)?.position ??
                        [0, 0.2, 0]
                      updateEdge(
                        selectedEdge.id,
                        setEdgeEnd(selectedEdge, 'source', isFreeEdgeEnd(patch.source) ? null : patch.source, point),
                      )
                      return
                    }
                    if (patch.target !== undefined && patch.target !== selectedEdge.target) {
                      const point =
                        selectedEdge.targetPoint ??
                        nodes.find((node) => node.id === selectedEdge.target)?.position ??
                        [2, 0.2, 0]
                      updateEdge(
                        selectedEdge.id,
                        setEdgeEnd(selectedEdge, 'target', isFreeEdgeEnd(patch.target) ? null : patch.target, point),
                      )
                      return
                    }
                    if (nextSource && nextTarget && nextSource === nextTarget) return
                    updateEdge(selectedEdge.id, patch)
                  }}
                  onInterrupt={(interrupted) => setEdgeInterrupted(selectedEdge.id, interrupted)}
                />
              </CollapsibleSection>
            ) : (
              <p className="font-mono text-[10px] text-[var(--theme-muted)]">Select a vector to edit its color, size, flow, and packets.</p>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

function NodeEditor({
  node,
  nodes,
  failed,
  allowDetailView,
  onChange,
  onFail,
  onToggleDetailView,
  onOpenDetailView,
}: {
  node: NodeConfig
  nodes: NodeConfig[]
  failed: boolean
  allowDetailView: boolean
  onChange: (patch: Partial<NodeConfig>) => void
  onFail: (failed: boolean) => void
  onToggleDetailView: (enabled: boolean) => void
  onOpenDetailView: () => void
}) {
  const watchOptions = primaryNodes(nodes).filter((entry) => entry.id !== node.id)
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ background: node.color }} />
        <span className="text-xs font-medium text-[var(--theme-text)]">{node.label}</span>
      </div>
      <div>
        <FieldLabel>Label</FieldLabel>
        <input
          value={node.label}
          onChange={(event) => onChange({ label: event.target.value })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
        />
      </div>
      <div>
        <FieldLabel>Subtitle</FieldLabel>
        <input
          value={node.subtitle}
          onChange={(event) => onChange({ subtitle: event.target.value })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
        />
      </div>
      <div>
        <FieldLabel>Color</FieldLabel>
        <ColorField value={node.color} onChange={(color) => onChange({ color })} />
      </div>
      <div>
        <FieldLabel>Shape</FieldLabel>
        <select
          value={node.shape}
          onChange={(event) => onChange({ shape: event.target.value as NodeShape })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none"
        >
          {NODE_SHAPES.map((shape) => (
            <option key={shape} value={shape}>
              {shape}
            </option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel>Icon</FieldLabel>
        <select
          value={node.icon ?? ''}
          onChange={(event) => onChange({ icon: (event.target.value || undefined) as NodeIcon | undefined })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          <option value="">None</option>
          {NODE_ICONS.map((icon) => (
            <option key={icon} value={icon}>
              {icon}
            </option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel>Node type</FieldLabel>
        <select
          value={node.kind ?? 'primary'}
          onChange={(event) => {
            const kind = event.target.value as NodeKind
            if (kind === 'failover') {
              onChange({
                kind,
                failoverFor: node.failoverFor ?? watchOptions[0]?.id,
                failoverForIds: watchedIds(node).length > 0 ? watchedIds(node) : watchOptions[0] ? [watchOptions[0].id] : [],
              })
              return
            }
            onChange({ kind: 'primary', failoverFor: undefined, failoverForIds: undefined })
          }}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          {NODE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </div>
      {isFailoverNode(node) ? (
        <div>
          <FieldLabel>Activates when</FieldLabel>
          <div className="max-h-32 space-y-1 overflow-auto rounded-md border border-[var(--theme-border)] p-1.5">
            {watchOptions.map((entry) => {
              const checked = watchedIds(node).includes(entry.id)
              return (
                <label key={entry.id} className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = checked
                        ? watchedIds(node).filter((id) => id !== entry.id)
                        : [...watchedIds(node), entry.id]
                      onChange({ failoverFor: next[0], failoverForIds: next })
                    }}
                  />
                  {entry.label}
                </label>
              )
            })}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onFail(!failed)}
          className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
            failed ? 'border-[#F27570] text-[#F27570]' : 'border-[var(--theme-border)] text-[var(--theme-text)]'
          }`}
        >
          {failed ? 'Restore node' : 'Fail node'}
        </button>
      )}
      <div>
        <label className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
          <input
            type="checkbox"
            checked={Boolean(node.hasPulseRing)}
            onChange={(event) => onChange({ hasPulseRing: event.target.checked })}
          />
          Pulse ring
        </label>
      </div>
      {allowDetailView && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
            <input
              type="checkbox"
              checked={Boolean(node.hasDetailView)}
              onChange={(event) => onToggleDetailView(event.target.checked)}
            />
            Detailed view
          </label>
          {node.hasDetailView && (
            <button
              type="button"
              onClick={onOpenDetailView}
              className="h-8 w-full rounded-md border border-[var(--theme-accent)] font-mono text-[10px] text-[var(--theme-accent)]"
            >
              Open detailed view
            </button>
          )}
        </div>
      )}
      <div>
        <FieldLabel>Position</FieldLabel>
        <p className="rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-2 font-mono text-[10px] leading-5 text-[var(--theme-muted)]">
          Drag this node in the scene to move it freely.
          <span className="mt-1 block text-[var(--theme-muted)]">
            {node.position.map((value) => value.toFixed(2)).join('  ·  ')}
          </span>
        </p>
      </div>
    </>
  )
}

function EdgeCreator({
  nodes,
  onAdd,
  onAddFree,
}: {
  nodes: NodeConfig[]
  onAdd: (source: string, target: string) => void
  onAddFree: () => void
}) {
  const sourceId = nodes[0]?.id ?? ''
  const targetId = nodes[1]?.id ?? nodes[0]?.id ?? ''
  return (
    <form
      className="grid grid-cols-[1fr_1fr_auto] gap-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        const data = new FormData(form)
        const source = String(data.get('source') ?? '')
        const target = String(data.get('target') ?? '')
        if (source && target) onAdd(source, target)
      }}
    >
      <select
        name="source"
        defaultValue={sourceId}
        className="rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-1.5 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
      >
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.label}
          </option>
        ))}
      </select>
      <select
        name="target"
        defaultValue={targetId}
        className="rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-1.5 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
      >
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.label}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-md bg-[#10b981] px-2 font-mono text-[10px] font-semibold text-[#071014]">
        Link
      </button>
      <button
        type="button"
        onClick={onAddFree}
        className="col-span-3 rounded-md border border-[var(--theme-border)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
      >
        Free vector
      </button>
    </form>
  )
}

function EdgeEditor({
  edge,
  nodes,
  edges,
  interrupted,
  onChange,
  onInterrupt,
}: {
  edge: EdgeConfig
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  interrupted: boolean
  onChange: (patch: Partial<EdgeConfig>) => void
  onInterrupt: (interrupted: boolean) => void
}) {
  const watchOptions = primaryEdges(edges).filter((entry) => entry.id !== edge.id)
  const edgeName = (entry: EdgeConfig) => edgeDisplayName(entry, nodes)

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel>Source</FieldLabel>
          <select
            value={edge.source}
            onChange={(event) => onChange({ source: event.target.value })}
            className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
          >
            <option value="">Canvas</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel>Target</FieldLabel>
          <select
            value={edge.target}
            onChange={(event) => onChange({ target: event.target.value })}
            className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
          >
            <option value="">Canvas</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <FieldLabel>Vector type</FieldLabel>
        <select
          value={edge.kind ?? 'flow'}
          onChange={(event) => {
            const kind = event.target.value as EdgeKind
            if (kind === 'failover') {
              onChange({
                kind,
                failoverFor: edge.failoverFor ?? watchOptions[0]?.id,
                failoverForIds: watchedIds(edge).length > 0 ? watchedIds(edge) : watchOptions[0] ? [watchOptions[0].id] : [],
                lineStyle: edge.lineStyle ?? 'dotted',
              })
              return
            }
            onChange({ kind: 'flow', failoverFor: undefined, failoverForIds: undefined })
          }}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          {EDGE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind === 'failover' ? 'failover' : 'flow'}
            </option>
          ))}
        </select>
      </div>
      {isFailoverEdge(edge) ? (
        <div>
          <FieldLabel>Activates when</FieldLabel>
          <div className="max-h-32 space-y-1 overflow-auto rounded-md border border-[var(--theme-border)] p-1.5">
            {watchOptions.map((entry) => {
              const checked = watchedIds(edge).includes(entry.id)
              return (
                <label key={entry.id} className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = checked
                        ? watchedIds(edge).filter((id) => id !== entry.id)
                        : [...watchedIds(edge), entry.id]
                      onChange({ failoverFor: next[0], failoverForIds: next })
                    }}
                  />
                  {edgeName(entry)}
                </label>
              )
            })}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onInterrupt(!interrupted)}
          className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
            interrupted
              ? 'border-[#E9BC67] text-[#E9BC67]'
              : 'border-[var(--theme-border)] text-[var(--theme-text)]'
          }`}
        >
          {interrupted ? 'Restore flow' : 'Interrupt flow'}
        </button>
      )}
      <div>
        <FieldLabel>Flow direction</FieldLabel>
        <select
          value={edge.flowDirection}
          onChange={(event) => onChange({ flowDirection: event.target.value as FlowDirection })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          {FLOW_DIRECTIONS.map((direction) => (
            <option key={direction} value={direction}>
              {direction}
            </option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel>Link color</FieldLabel>
        <ColorField value={edge.color} onChange={(color) => onChange({ color })} />
      </div>
      {edge.flowDirection !== 'forward' && (
        <div>
          <FieldLabel>Response color</FieldLabel>
          <ColorField
            value={edge.responseColor ?? DEFAULT_RESPONSE_COLOR}
            onChange={(responseColor) => onChange({ responseColor })}
          />
        </div>
      )}
      <div>
        <FieldLabel>Line width</FieldLabel>
        <AxisSlider
          label="Width"
          ariaLabel="Line width"
          value={edgeLineWidth(edge)}
          min={MIN_LINE_WIDTH}
          max={MAX_LINE_WIDTH}
          step={0.002}
          numberStep={0.001}
          decimals={3}
          onChange={(lineWidth) => onChange({ lineWidth })}
        />
      </div>
      <div>
        <FieldLabel>Line style</FieldLabel>
        <select
          value={edgeLineStyle(edge)}
          onChange={(event) => onChange({ lineStyle: event.target.value as LineStyle })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          {LINE_STYLES.map((style) => (
            <option key={style} value={style}>
              {style}
            </option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel>Packet size</FieldLabel>
        <AxisSlider
          label="Size"
          ariaLabel="Packet size"
          value={edgePacketSize(edge)}
          min={MIN_PACKET_SIZE}
          max={MAX_PACKET_SIZE}
          step={0.005}
          numberStep={0.001}
          decimals={3}
          onChange={(packetSize) => onChange({ packetSize })}
        />
      </div>
      <div>
        <FieldLabel>Packet shape</FieldLabel>
        <select
          value={edgePacketShape(edge)}
          onChange={(event) => onChange({ packetShape: event.target.value as PacketShape })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)]"
        >
          {PACKET_SHAPES.map((shape) => (
            <option key={shape} value={shape}>
              {shape === 'arrow' ? 'arrowhead' : shape}
            </option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel>Signal tag</FieldLabel>
        <input
          value={edge.signalTag}
          onChange={(event) => onChange({ signalTag: event.target.value })}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
        />
      </div>
      <div>
        <FieldLabel>Packet speed</FieldLabel>
        <AxisSlider
          label="Speed"
          value={edge.packetSpeed}
          min={MIN_PACKET_SPEED}
          max={MAX_PACKET_SPEED}
          onChange={(packetSpeed) => onChange({ packetSpeed })}
        />
      </div>
      {isFreeEdgeEnd(edge.source) && edge.sourcePoint ? (
        <div>
          <FieldLabel>Source point</FieldLabel>
          <Vec3Editor
            value={edge.sourcePoint}
            min={-48}
            max={48}
            onChange={(sourcePoint) => onChange({ source: '', sourcePoint })}
          />
        </div>
      ) : null}
      {isFreeEdgeEnd(edge.target) && edge.targetPoint ? (
        <div>
          <FieldLabel>Target point</FieldLabel>
          <Vec3Editor
            value={edge.targetPoint}
            min={-48}
            max={48}
            onChange={(targetPoint) => onChange({ target: '', targetPoint })}
          />
        </div>
      ) : null}
      <div>
        <FieldLabel>Curve offset</FieldLabel>
        <Vec3Editor
          value={edge.curveOffset}
          min={-CURVE_OFFSET_LIMIT}
          max={CURVE_OFFSET_LIMIT}
          onChange={(curveOffset) => onChange({ curveOffset })}
        />
      </div>
      <p className="font-mono text-[10px] leading-4 text-[var(--theme-muted)]">
        Drag the canvas handles to reshape this vector. An end snaps onto a nearby node, or it can sit on the canvas.
      </p>
    </>
  )
}
