import { Plus, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MAX_NODE_QUANTITY, MIN_NODE_QUANTITY, nodeTypeName, nodesOfType, typeKey } from '../lib/nodeQuantity'
import { usePipelineStore } from '../store/usePipelineStore'
import { SnapHeightControl } from './SnapHeightControl'
import {
  COLOR_PALETTE,
  COLOR_SWATCHES,
  DEFAULT_RESPONSE_COLOR,
  FLOW_DIRECTIONS,
  NODE_SHAPES,
  type EdgeConfig,
  type FlowDirection,
  type NodeConfig,
  type NodeShape,
  type Vec3,
} from '../types/pipeline'

function FieldLabel({ children }: { children: string }) {
  return <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">{children}</label>
}

function ColorField({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  const selected = value.toLowerCase()

  return (
    <div className="space-y-2">
      <div>
        <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-500">Presets</div>
        <div className="flex flex-wrap gap-1.5">
          {COLOR_PALETTE.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Use preset color ${color}`}
              onClick={() => onChange(color)}
              className={`h-6 w-6 rounded-full border ${selected === color.toLowerCase() ? 'border-white' : 'border-[#2c2c35]'}`}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-500">Palette</div>
        <div className="grid grid-cols-8 gap-1.5">
          {COLOR_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Use palette color ${color}`}
              onClick={() => onChange(color)}
              className={`h-6 w-6 rounded-md border ${selected === color.toLowerCase() ? 'border-white' : 'border-[#2c2c35]'}`}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={normalizeHex(value)} onChange={(event) => onChange(event.target.value)} />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-[#2c2c35] bg-[#121214] px-2 py-1.5 font-mono text-xs text-zinc-200 outline-none focus:border-sky-400"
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
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-zinc-400">
        <span>{label}</span>
        <input
          type="number"
          step={0.1}
          value={Number(value.toFixed(2))}
          onChange={(event) => onChange(Number(event.target.value))}
          className="w-16 rounded border border-[#2c2c35] bg-[#121214] px-1 py-0.5 text-right text-zinc-200 outline-none"
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={0.05}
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

export function EditorPanel() {
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const selectedEdgeId = usePipelineStore((state) => state.selectedEdgeId)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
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
  const setLabelColor = usePipelineStore((state) => state.setLabelColor)
  const undo = usePipelineStore((state) => state.undo)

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

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#2c2c35] bg-[#1a1a1f]">
      <div className="flex items-center justify-between border-b border-[#2c2c35] px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-zinc-100">Editor</div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Live topology</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            className="rounded-md border border-[#2c2c35] p-1.5 text-zinc-300 hover:bg-[#121214]"
            title="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="rounded-md border border-[#2c2c35] p-1.5 text-zinc-300 hover:bg-[#121214]"
            title="Close editor"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <section className="space-y-2 rounded-lg border border-[#2c2c35] bg-[#121214] p-3">
          <FieldLabel>Background</FieldLabel>
          <ColorField value={backgroundColor} onChange={setBackgroundColor} />
        </section>

        <section className="space-y-2 rounded-lg border border-[#2c2c35] bg-[#121214] p-3">
          <FieldLabel>Label color</FieldLabel>
          <ColorField value={labelColor} onChange={setLabelColor} />
        </section>

        <section className="space-y-2 rounded-lg border border-[#2c2c35] bg-[#121214] p-3">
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
              className="min-w-0 flex-1 rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="rounded-md bg-[#38bdf8] px-2 py-1 font-mono text-[10px] font-semibold text-[#0d0d10]"
            >
              Create
            </button>
          </form>
          {groupLabels.length === 0 ? (
            <p className="font-mono text-[10px] text-zinc-500">Create a label, then drag it anywhere in the scene.</p>
          ) : (
            <div className="space-y-1">
              {groupLabels.map((label) => (
                <button
                  key={label.id}
                  type="button"
                  onClick={() => setSelectedLabelId(label.id)}
                  className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left ${
                    selectedLabel?.id === label.id ? 'border-sky-400 bg-[#1a1a1f]' : 'border-[#2c2c35] bg-[#1a1a1f]/40'
                  }`}
                >
                  <span className="font-mono text-xs text-zinc-200">{label.text}</span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {label.nodeIds.length > 0 ? `${label.nodeIds.length} nodes` : 'Free'}
                  </span>
                </button>
              ))}
            </div>
          )}
          {selectedLabel && (
            <div className="space-y-2 rounded-md border border-[#2c2c35] bg-[#1a1a1f] p-2">
              <div className="flex items-center gap-1.5">
                <input
                  value={selectedLabel.text}
                  onChange={(event) => updateGroupLabel(selectedLabel.id, { text: event.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-[#2c2c35] bg-[#121214] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-sky-400"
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
              <p className="font-mono text-[10px] text-zinc-500">Optional: tag nodes in this group.</p>
              <div className="max-h-36 space-y-1 overflow-auto">
                {nodes.map((node) => (
                  <label key={node.id} className="flex items-center gap-2 font-mono text-[11px] text-zinc-300">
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

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">Nodes</h2>
            <button
              type="button"
              onClick={addNode}
              className="inline-flex items-center gap-1 rounded-md bg-[#38bdf8] px-2 py-1 font-mono text-[10px] font-semibold text-[#0d0d10]"
            >
              <Plus size={12} /> Add
            </button>
          </div>
          <form
            className="mb-3 space-y-2 rounded-lg border border-[#2c2c35] bg-[#121214] p-3"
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
                className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-sky-400"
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
                      ? 'border-sky-400 text-sky-300'
                      : 'border-[#2c2c35] text-zinc-300'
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
                  className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-sky-400"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-[#38bdf8] px-3 py-1.5 font-mono text-[10px] font-semibold text-[#0d0d10]"
              >
                Create
              </button>
            </div>
            <p className="font-mono text-[10px] text-zinc-500">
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
                  (selectedNodeIds ?? []).includes(node.id) ? 'border-sky-400 bg-[#121214]' : 'border-[#2c2c35] bg-[#121214]/40'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: node.color }} />
                  <span className="font-mono text-xs text-zinc-200">{node.label}</span>
                </span>
                <span className="font-mono text-[10px] text-zinc-500">{node.shape}</span>
              </button>
            ))}
          </div>
        </section>

        {(selectedNodeIds?.length ?? 0) > 1 && (
          <div className="space-y-2">
            <p className="font-mono text-[10px] text-zinc-500">
              {selectedNodeIds.length} nodes selected. Drag any selected node to move the group.
            </p>
            <SnapHeightControl key={(selectedNodeIds ?? []).join('|')} />
          </div>
        )}

        {selectedNode && (
          <NodeEditor
            node={selectedNode}
            onChange={(patch) => updateNode(selectedNode.id, patch)}
            onRemove={() => removeNode(selectedNode.id)}
          />
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">Vectors</h2>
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
                    selectedEdgeId === edge.id ? 'border-sky-400 bg-[#121214]' : 'border-[#2c2c35] bg-[#121214]/40'
                  }`}
                >
                  <span className="truncate font-mono text-[11px] text-zinc-200">
                    {source} → {target}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-500">{edge.flowDirection}</span>
                </button>
              )
            })}
          </div>
        </section>

        {selectedEdge && (
          <EdgeEditor
            edge={selectedEdge}
            nodes={nodes}
            onChange={(patch) => updateEdge(selectedEdge.id, patch)}
            onRemove={() => removeEdge(selectedEdge.id)}
          />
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
    <section className="space-y-3 rounded-lg border border-[#2c2c35] bg-[#121214] p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: node.color }} />
          <span className="text-sm font-medium text-zinc-100">Edit node</span>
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
          className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 text-sm text-zinc-100 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <FieldLabel>Subtitle</FieldLabel>
        <input
          value={node.subtitle}
          onChange={(event) => onChange({ subtitle: event.target.value })}
          className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 text-sm text-zinc-100 outline-none focus:border-sky-400"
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
          className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none"
        >
          {NODE_SHAPES.map((shape) => (
            <option key={shape} value={shape}>
              {shape}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex items-center gap-2 font-mono text-[11px] text-zinc-300">
          <input
            type="checkbox"
            checked={Boolean(node.hasPulseRing)}
            onChange={(event) => onChange({ hasPulseRing: event.target.checked })}
          />
          Pulse ring
        </label>
        <label className="flex items-center gap-2 font-mono text-[11px] text-zinc-300">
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
        <p className="rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-2 font-mono text-[11px] leading-5 text-zinc-400">
          Drag this node in the 3D scene to move it freely.
          <span className="mt-1 block text-zinc-500">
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
        className="rounded-md border border-[#2c2c35] bg-[#121214] px-1.5 py-1.5 font-mono text-[10px] text-zinc-200"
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
        className="rounded-md border border-[#2c2c35] bg-[#121214] px-1.5 py-1.5 font-mono text-[10px] text-zinc-200"
      >
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.label}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-md bg-[#10b981] px-2 font-mono text-[10px] font-semibold text-[#0d0d10]">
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
    <section className="space-y-3 rounded-lg border border-[#2c2c35] bg-[#121214] p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-zinc-100">Edit vector</span>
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
            className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-[11px] text-zinc-100"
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
            className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-[11px] text-zinc-100"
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
          className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100"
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
        <FieldLabel>Signal tag</FieldLabel>
        <input
          value={edge.signalTag}
          onChange={(event) => onChange({ signalTag: event.target.value })}
          className="w-full rounded-md border border-[#2c2c35] bg-[#1a1a1f] px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-sky-400"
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
