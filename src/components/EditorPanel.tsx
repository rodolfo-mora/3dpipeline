import { AlertTriangle, ChevronDown, Plus, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode, type RefObject } from 'react'
import {
  MAX_LABEL_DISTANCE,
  MAX_LABEL_FONT_SIZE,
  MAX_LINE_WIDTH,
  MAX_NODE_SIZE,
  MAX_PACKET_SIZE,
  MIN_LABEL_DISTANCE,
  MIN_LABEL_FONT_SIZE,
  MIN_LINE_WIDTH,
  MIN_NODE_SIZE,
  MIN_PACKET_SIZE,
  clampLabelDistance,
  clampNodeSize,
} from '../lib/constants'
import { edgeLineStyle, edgeLineWidth, edgePacketShape, edgePacketSize } from '../lib/links'
import { THEME_PRESETS } from '../lib/theme'
import { derivedFloorHex } from '../lib/threeScene'
import { MAX_NODE_QUANTITY, MIN_NODE_QUANTITY, nodeTypeName, nodesOfType, typeKey } from '../lib/nodeQuantity'
import { usePipelineStore } from '../store/usePipelineStore'
import { ExportPanel } from './ExportPanel'
import type { PipelineSceneHandle } from './PipelineScene3D'
import { SnapHeightControl } from './SnapHeightControl'
import { TopologyPanel } from './TopologyPanel'
import {
  COLOR_PALETTE,
  COLOR_SWATCHES,
  DEFAULT_RESPONSE_COLOR,
  FLOW_DIRECTIONS,
  LINE_STYLES,
  NODE_SHAPES,
  PACKET_SHAPES,
  type EdgeConfig,
  type FlowDirection,
  type LineStyle,
  type NodeConfig,
  type NodeShape,
  type PacketShape,
  type Vec3,
} from '../types/pipeline'

const EDITOR_TABS = [
  { id: 'scene', label: 'Scene' },
  { id: 'nodes', label: 'Nodes' },
  { id: 'vectors', label: 'Vectors' },
  { id: 'labels', label: 'Labels' },
  { id: 'traffic', label: 'Traffic' },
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
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(true)

  return (
    <section className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">{title}</span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-[var(--theme-muted)] transition-transform ${open ? '' : '-rotate-90'}`}
        />
      </button>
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
  const updateNode = usePipelineStore((state) => state.updateNode)
  const removeNode = usePipelineStore((state) => state.removeNode)
  const addEdge = usePipelineStore((state) => state.addEdge)
  const updateEdge = usePipelineStore((state) => state.updateEdge)
  const removeEdge = usePipelineStore((state) => state.removeEdge)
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
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const toggleTrafficMode = usePipelineStore((state) => state.toggleTrafficMode)
  const toggleAlert = usePipelineStore((state) => state.toggleAlert)
  const setAlertSourceId = usePipelineStore((state) => state.setAlertSourceId)
  const setAlertTargetId = usePipelineStore((state) => state.setAlertTargetId)

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId) ?? null
  const [nodeType, setNodeType] = useState('VictoriaMetrics')
  const [quantity, setQuantity] = useState(1)
  const [labelText, setLabelText] = useState('')
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null)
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
    return options
  }, [nodes])
  const currentQuantity = nodesOfType(nodes, nodeType).length
  const selectedNodeKey = (selectedNodeIds ?? []).join('|')
  const selectionToken = selectedEdgeId ? `edge:${selectedEdgeId}` : selectedNodeKey ? `nodes:${selectedNodeKey}` : ''
  const [tab, setTab] = useState<EditorTab>(() => {
    if (selectedEdgeId) return 'vectors'
    if (selectedNodeKey) return 'nodes'
    return 'scene'
  })
  const [seenSelection, setSeenSelection] = useState(selectionToken)
  if (selectionToken !== seenSelection) {
    setSeenSelection(selectionToken)
    if (selectedEdgeId) setTab('vectors')
    else if (selectedNodeKey) setTab('nodes')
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
            onClick={() => setEditMode(false)}
            className="rounded-md border border-[var(--theme-border)] p-1.5 text-[var(--theme-text)] hover:bg-[var(--theme-surface)]"
            title="Close editor"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 border-b border-[var(--theme-border)] px-3 py-2">
        {EDITOR_TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTab(entry.id)}
            className={`rounded-md px-1 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${
              tab === entry.id ? 'bg-[var(--theme-surface)] text-[var(--theme-accent)]' : 'text-[var(--theme-muted)] hover:text-[var(--theme-text)]'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {tab === 'scene' && (
          <>
            <CollapsibleSection title="Background walls">
              <ColorField value={backgroundColor} onChange={setBackgroundColor} />
            </CollapsibleSection>

            <CollapsibleSection title="Floor">
              <ColorField value={floorColor} onChange={setFloorColor} />
            </CollapsibleSection>

            <CollapsibleSection title="Node label color">
              <ColorField value={labelColor} onChange={setLabelColor} />
            </CollapsibleSection>

            <CollapsibleSection title="Theme" className="space-y-3">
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

            <CollapsibleSection title="Node label size">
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
            </CollapsibleSection>

            <CollapsibleSection title="Node label distance">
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
            </CollapsibleSection>

            <CollapsibleSection title="Node size">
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
            </CollapsibleSection>
          </>
        )}

        {tab === 'labels' && (
        <section className="space-y-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
          <FieldLabel>Labels</FieldLabel>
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
                  onClick={() => setSelectedLabelId(label.id)}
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
                    setSelectedLabelId(null)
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
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Nodes</h2>
            <button
              type="button"
              onClick={addNode}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--theme-accent)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--theme-accent-text)]"
            >
              <Plus size={12} /> Add
            </button>
          </div>
          <form
            className="mb-3 space-y-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3"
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
                  const nextType = event.target.value
                  setNodeType(nextType)
                  const nextCount = nodesOfType(nodes, nextType).length
                  if (nextCount > 0) setQuantity(nextCount)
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
                    setQuantity(Math.max(1, nodesOfType(nodes, typeName).length))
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
                ? `${currentQuantity} ${nodeType.trim() || 'node'} currently in the scene.`
                : 'Creates this many nodes of the chosen type.'}
            </p>
          </form>
          <div className="space-y-1">
            {nodes.map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={(event) => {
                  if (event.shiftKey || event.metaKey || event.ctrlKey) toggleNodeSelection(node.id)
                  else selectNode(node.id)
                }}
                className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                  (selectedNodeIds ?? []).includes(node.id) ? 'border-[var(--theme-accent)] bg-[var(--theme-surface)]' : 'border-[var(--theme-border)] bg-[var(--theme-surface)]/40'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: node.color }} />
                  <span className="font-mono text-[11px] text-[var(--theme-text)]">{node.label}</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--theme-muted)]">{node.shape}</span>
              </button>
            ))}
          </div>
        </section>

        {(selectedNodeIds?.length ?? 0) > 1 && (
          <div className="space-y-2">
            <p className="font-mono text-[10px] text-[var(--theme-muted)]">
              {selectedNodeIds.length} nodes selected. Drag any selected node to move the group.
            </p>
            <SnapHeightControl key={(selectedNodeIds ?? []).join('|')} />
          </div>
        )}

        {selectedNode ? (
          <NodeEditor
            node={selectedNode}
            onChange={(patch) => updateNode(selectedNode.id, patch)}
            onRemove={() => removeNode(selectedNode.id)}
          />
        ) : (
          <p className="font-mono text-[10px] text-[var(--theme-muted)]">Select a node to edit its name, color, and shape.</p>
        )}
          </>
        )}

        {tab === 'traffic' && (
          <>
            <CollapsibleSection title="Load">
              <button
                type="button"
                onClick={toggleTrafficMode}
                title={
                  trafficMode === 'high'
                    ? 'Return packet volume and speed to normal traffic'
                    : 'Increase packets, speed, and the EPS counter'
                }
                className={`inline-flex w-full items-center justify-center rounded-[5px] border px-2 py-1.5 font-mono text-[10px] ${
                  trafficMode === 'high'
                    ? 'border-[#E9BC67] text-[#E9BC67]'
                    : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                }`}
              >
                {trafficMode === 'high' ? 'High Load Spike' : 'Normal Traffic'}
              </button>
            </CollapsibleSection>

            <CollapsibleSection title="Alert" className="space-y-2">
              <button
                type="button"
                onClick={toggleAlert}
                title={
                  alertActive
                    ? 'Clear the active incident'
                    : 'Send an alert from the chosen source to the destination'
                }
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-[5px] border px-2 py-1.5 font-mono text-[10px] ${
                  alertActive
                    ? 'border-[#F27570] text-[#F27570]'
                    : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                }`}
              >
                <AlertTriangle size={12} />
                {alertActive ? 'Resolve Alert' : 'Trigger Alert'}
              </button>
              <div>
                <FieldLabel>From</FieldLabel>
                <select
                  value={alertSourceId ?? ''}
                  onChange={(event) => setAlertSourceId(event.target.value || null)}
                  title="Choose the node where the alert starts"
                  className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none"
                  aria-label="Alert source"
                >
                  <option value="">Source</option>
                  {nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel>To</FieldLabel>
                <select
                  value={alertTargetId ?? ''}
                  onChange={(event) => setAlertTargetId(event.target.value || null)}
                  title="Choose the node where the alert ends"
                  className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none"
                  aria-label="Alert destination"
                >
                  <option value="">Destination</option>
                  {nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.label}
                    </option>
                  ))}
                </select>
              </div>
            </CollapsibleSection>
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
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Vectors</h2>
          </div>
          <EdgeCreator nodes={nodes} onAdd={addEdge} />
          <div className="mt-2 space-y-1">
            {edges.map((edge) => {
              const source = nodes.find((node) => node.id === edge.source)?.label ?? edge.source
              const target = nodes.find((node) => node.id === edge.target)?.label ?? edge.target
              return (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => selectEdge(edge.id)}
                  className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                    selectedEdgeId === edge.id ? 'border-[var(--theme-accent)] bg-[var(--theme-surface)]' : 'border-[var(--theme-border)] bg-[var(--theme-surface)]/40'
                  }`}
                >
                  <span className="truncate font-mono text-[10px] text-[var(--theme-text)]">
                    {source} → {target}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-[var(--theme-muted)]">{edge.flowDirection}</span>
                </button>
              )
            })}
          </div>
        </section>

        {selectedEdge ? (
          <EdgeEditor
            edge={selectedEdge}
            nodes={nodes}
            onChange={(patch) => updateEdge(selectedEdge.id, patch)}
            onRemove={() => removeEdge(selectedEdge.id)}
          />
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
  onChange,
  onRemove,
}: {
  node: NodeConfig
  onChange: (patch: Partial<NodeConfig>) => void
  onRemove: () => void
}) {
  return (
    <section className="space-y-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: node.color }} />
          <span className="text-xs font-medium text-[var(--theme-text)]">Edit node</span>
        </div>
        <button type="button" onClick={onRemove} className="rounded-md p-1 text-red-400 hover:bg-red-500/10">
          <Trash2 size={14} />
        </button>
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
      <div className="grid grid-cols-2 gap-2">
        <label className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
          <input
            type="checkbox"
            checked={Boolean(node.hasPulseRing)}
            onChange={(event) => onChange({ hasPulseRing: event.target.checked })}
          />
          Pulse ring
        </label>
        <label className="flex items-center gap-2 font-mono text-[10px] text-[var(--theme-text)]">
          <input
            type="checkbox"
            checked={Boolean(node.hasAlertRing)}
            onChange={(event) => onChange({ hasAlertRing: event.target.checked })}
          />
          Alert ring
        </label>
      </div>
      <div>
        <FieldLabel>Position</FieldLabel>
        <p className="rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-2 font-mono text-[10px] leading-5 text-[var(--theme-muted)]">
          Drag this node in the scene to move it freely.
          <span className="mt-1 block text-[var(--theme-muted)]">
            {node.position.map((value) => value.toFixed(2)).join('  ·  ')}
          </span>
        </p>
      </div>
    </section>
  )
}

function EdgeCreator({
  nodes,
  onAdd,
}: {
  nodes: NodeConfig[]
  onAdd: (source: string, target: string) => void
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
    </form>
  )
}

function EdgeEditor({
  edge,
  nodes,
  onChange,
  onRemove,
}: {
  edge: EdgeConfig
  nodes: NodeConfig[]
  onChange: (patch: Partial<EdgeConfig>) => void
  onRemove: () => void
}) {
  return (
    <section className="space-y-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--theme-text)]">Edit vector</span>
        <button type="button" onClick={onRemove} className="rounded-md p-1 text-red-400 hover:bg-red-500/10">
          <Trash2 size={14} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel>Source</FieldLabel>
          <select
            value={edge.source}
            onChange={(event) => onChange({ source: event.target.value })}
            className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
          >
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
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </select>
        </div>
      </div>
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
          min={0.05}
          max={1.5}
          onChange={(packetSpeed) => onChange({ packetSpeed })}
        />
      </div>
      <div>
        <FieldLabel>Curve offset</FieldLabel>
        <Vec3Editor
          value={edge.curveOffset}
          min={-6}
          max={6}
          onChange={(curveOffset) => onChange({ curveOffset })}
        />
      </div>
    </section>
  )
}
