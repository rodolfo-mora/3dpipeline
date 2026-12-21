import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clonePreset, getPresetById, OBSERVABILITY_PRESET } from '../data/presets'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_EDITOR_WIDTH,
  DEFAULT_LABEL_COLOR,
  DEFAULT_SPIN_SPEED,
  STORAGE_KEY,
  clampCameraView,
  clampEditorWidth,
  clampLabelPosition,
  clampNodePosition,
  clampSpinSpeed,
} from '../lib/constants'
import { createId } from '../lib/ids'
import {
  defaultGroupLabelPosition,
  isGroupLabel,
  pruneGroupLabels,
  syncGroupLabelsForNodes,
} from '../lib/groupLabels'
import { applyNodeTypeQuantity } from '../lib/nodeQuantity'
import { isCameraView, isHexColor, isPipelineSnapshot, isTrafficMode } from '../lib/validation'
import type {
  CameraView,
  EdgeConfig,
  GroupLabel,
  NodeConfig,
  PipelineSnapshot,
  TrafficMode,
  Vec3,
} from '../types/pipeline'
import { DEFAULT_RESPONSE_COLOR } from '../types/pipeline'

const MAX_HISTORY = 40

interface PipelineState {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels: GroupLabel[]
  backgroundColor: string
  labelColor: string
  spinSpeed: number
  cameraView: CameraView | null
  cameraSyncId: number
  presetId: string
  savedPipelineId: string | null
  savedPipelineName: string | null
  selectedNodeId: string | null
  selectedNodeIds: string[]
  selectedEdgeId: string | null
  editMode: boolean
  editorWidth: number
  trafficMode: TrafficMode
  alertActive: boolean
  autoRotate: boolean
  selectedSignal: string | null
  history: PipelineSnapshot[]
  toast: string | null
  selectNode: (id: string | null) => void
  selectNodes: (ids: string[]) => void
  toggleNodeSelection: (id: string) => void
  selectEdge: (id: string | null) => void
  setEditMode: (open: boolean) => void
  toggleEditMode: () => void
  setEditorWidth: (width: number) => void
  setTrafficMode: (mode: TrafficMode) => void
  toggleTrafficMode: () => void
  setAlertActive: (active: boolean) => void
  toggleAlert: () => void
  toggleAutoRotate: () => void
  setBackgroundColor: (color: string) => void
  setLabelColor: (color: string) => void
  setSpinSpeed: (speed: number) => void
  setCameraView: (view: CameraView) => void
  setSelectedSignal: (signal: string | null) => void
  setToast: (message: string | null) => void
  addNode: () => void
  setNodeTypeQuantity: (typeName: string, quantity: number) => void
  addGroupLabel: (text: string) => void
  updateGroupLabel: (id: string, patch: Partial<Pick<GroupLabel, 'text' | 'nodeIds'>>) => void
  toggleGroupLabelNode: (id: string, nodeId: string) => void
  moveGroupLabel: (id: string, position: Vec3) => void
  removeGroupLabel: (id: string) => void
  checkpointHistory: () => void
  moveNode: (id: string, position: Vec3) => void
  moveNodes: (updates: { id: string; position: Vec3 }[]) => void
  snapSelectedToHeight: (height: number) => void
  updateNode: (id: string, patch: Partial<NodeConfig>) => void
  removeNode: (id: string) => void
  addEdge: (source: string, target: string) => void
  updateEdge: (id: string, patch: Partial<EdgeConfig>) => void
  removeEdge: (id: string) => void
  undo: () => void
  resetToPreset: () => void
  loadPreset: (presetId: string) => void
  importSnapshot: (snapshot: PipelineSnapshot) => void
  loadSavedPipeline: (id: string, name: string, snapshot: PipelineSnapshot) => void
  setSavedPipeline: (id: string | null, name: string | null) => void
  exportSnapshot: () => PipelineSnapshot
}

function nodeSelection(ids: string[]): { selectedNodeIds: string[]; selectedNodeId: string | null } {
  const selectedNodeIds = [...new Set(ids)]
  return {
    selectedNodeIds,
    selectedNodeId: selectedNodeIds[selectedNodeIds.length - 1] ?? null,
  }
}

function readPresetId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('presetId' in value)) return null
  return typeof value.presetId === 'string' ? value.presetId : null
}

function readOptionalString(value: unknown, key: string): string | null | undefined {
  if (typeof value !== 'object' || value === null || !(key in value)) return undefined
  const field = (value as Record<string, unknown>)[key]
  if (field === null) return null
  return typeof field === 'string' ? field : undefined
}

function readBackgroundColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('backgroundColor' in value)) return null
  return isHexColor(value.backgroundColor) ? value.backgroundColor : null
}

function readLabelColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('labelColor' in value)) return null
  return isHexColor(value.labelColor) ? value.labelColor : null
}

function readEditorWidth(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('editorWidth' in value)) return null
  return typeof value.editorWidth === 'number' && Number.isFinite(value.editorWidth)
    ? clampEditorWidth(value.editorWidth)
    : null
}

function readSpinSpeed(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('spinSpeed' in value)) return null
  return typeof value.spinSpeed === 'number' && Number.isFinite(value.spinSpeed)
    ? clampSpinSpeed(value.spinSpeed)
    : null
}

function readCameraView(value: unknown): CameraView | null {
  if (typeof value !== 'object' || value === null || !('cameraView' in value)) return null
  return isCameraView(value.cameraView) ? clampCameraView(value.cameraView) : null
}

function readBoolean(value: unknown, key: string): boolean | null {
  if (typeof value !== 'object' || value === null || !(key in value)) return null
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'boolean' ? field : null
}

function readTrafficMode(value: unknown): TrafficMode | null {
  if (typeof value !== 'object' || value === null || !('trafficMode' in value)) return null
  return isTrafficMode(value.trafficMode) ? value.trafficMode : null
}

function readSelectedSignal(value: unknown): string | null | undefined {
  if (typeof value !== 'object' || value === null || !('selectedSignal' in value)) return undefined
  if (value.selectedSignal === null) return null
  return typeof value.selectedSignal === 'string' ? value.selectedSignal : undefined
}

function persistedTopology(value: unknown): PipelineSnapshot | null {
  if (typeof value !== 'object' || value === null) return null
  const topology = {
    nodes: 'nodes' in value ? value.nodes : undefined,
    edges: 'edges' in value ? value.edges : undefined,
  }
  if (!isPipelineSnapshot(topology)) return null
  const groupLabels =
    'groupLabels' in value && Array.isArray(value.groupLabels) ? value.groupLabels.filter(isGroupLabel) : []
  return { ...topology, groupLabels: pruneGroupLabels(groupLabels, topology.nodes) }
}

function snapshotOf(nodes: NodeConfig[], edges: EdgeConfig[], groupLabels: GroupLabel[]): PipelineSnapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
    groupLabels: structuredClone(groupLabels),
  }
}

function cleanLabelText(value: string): string {
  return value.trim().slice(0, 40)
}

function defaultNode(index: number): NodeConfig {
  const angle = index * 0.9
  return {
    id: createId('node'),
    label: `Node ${index + 1}`,
    subtitle: 'Custom service',
    color: '#69BFE0',
    shape: 'box',
    position: [Math.cos(angle) * 4, 0.2, Math.sin(angle) * 4],
  }
}

function colorsMatch(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function defaultEdge(source: string, target: string, color: string): EdgeConfig {
  return {
    id: createId('edge'),
    source,
    target,
    color,
    responseColor: DEFAULT_RESPONSE_COLOR,
    curveOffset: [0, 1.2, 0] satisfies Vec3,
    packetSpeed: 0.35,
    signalTag: 'telemetry',
    flowDirection: 'forward',
  }
}

const initial = clonePreset(OBSERVABILITY_PRESET)

export const usePipelineStore = create<PipelineState>()(
  persist(
    (set, get) => {
      const pushHistory = () => {
        const { nodes, edges, groupLabels, history } = get()
        set({
          history: [...history.slice(-(MAX_HISTORY - 1)), snapshotOf(nodes, edges, groupLabels)],
        })
      }

      return {
        nodes: initial.nodes,
        edges: initial.edges,
        groupLabels: [],
        backgroundColor: DEFAULT_BACKGROUND_COLOR,
        labelColor: DEFAULT_LABEL_COLOR,
        spinSpeed: DEFAULT_SPIN_SPEED,
        cameraView: null,
        cameraSyncId: 0,
        presetId: OBSERVABILITY_PRESET.id,
        savedPipelineId: null,
        savedPipelineName: null,
        selectedNodeId: null,
        selectedNodeIds: [],
        selectedEdgeId: null,
        editMode: false,
        editorWidth: DEFAULT_EDITOR_WIDTH,
        trafficMode: 'normal',
        alertActive: false,
        autoRotate: true,
        selectedSignal: null,
        history: [],
        toast: null,

        selectNode: (id) =>
          set({
            ...nodeSelection(id ? [id] : []),
            selectedEdgeId: id ? null : get().selectedEdgeId,
          }),
        selectNodes: (ids) =>
          set({
            ...nodeSelection(ids),
            selectedEdgeId: null,
            editMode: ids.length > 0 ? true : get().editMode,
          }),
        toggleNodeSelection: (id) => {
          const current = get().selectedNodeIds ?? []
          const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
          set({
            ...nodeSelection(next),
            selectedEdgeId: null,
          })
        },
        selectEdge: (id) =>
          set({
            selectedEdgeId: id,
            ...nodeSelection(id ? [] : get().selectedNodeIds),
          }),
        setEditMode: (open) => set({ editMode: open }),
        toggleEditMode: () => set({ editMode: !get().editMode }),
        setEditorWidth: (width) => set({ editorWidth: clampEditorWidth(width, window.innerWidth) }),
        setTrafficMode: (mode) => set({ trafficMode: mode }),
        toggleTrafficMode: () =>
          set({ trafficMode: get().trafficMode === 'normal' ? 'high' : 'normal' }),
        setAlertActive: (active) => set({ alertActive: active }),
        toggleAlert: () => set({ alertActive: !get().alertActive }),
        toggleAutoRotate: () => set({ autoRotate: !get().autoRotate }),
        setBackgroundColor: (color) => set({ backgroundColor: color }),
        setLabelColor: (color) => set({ labelColor: color }),
        setSpinSpeed: (speed) => set({ spinSpeed: clampSpinSpeed(speed) }),
        setCameraView: (view) => set({ cameraView: clampCameraView(view) }),
        setSelectedSignal: (signal) => set({ selectedSignal: signal }),
        setToast: (message) => set({ toast: message }),

        addNode: () => {
          pushHistory()
          const node = defaultNode(get().nodes.length)
          set({
            nodes: [...get().nodes, node],
            groupLabels: pruneGroupLabels(get().groupLabels, [...get().nodes, node]),
            ...nodeSelection([node.id]),
            selectedEdgeId: null,
            editMode: true,
            presetId: 'custom',
          })
        },

        setNodeTypeQuantity: (typeName, quantity) => {
          const result = applyNodeTypeQuantity(get().nodes, get().edges, typeName, quantity)
          if ('error' in result) {
            set({ toast: result.error })
            return
          }
          pushHistory()
          const remainingIds = new Set(result.nodes.map((node) => node.id))
          const keptSelection = get().selectedNodeIds.filter((id) => remainingIds.has(id))
          const fallbackId = result.nodes.find((node) => node.nodeType === result.typeName)?.id
          set({
            nodes: result.nodes,
            edges: result.edges,
            groupLabels: syncGroupLabelsForNodes(get().groupLabels, get().nodes, result.nodes),
            ...nodeSelection(keptSelection.length > 0 ? keptSelection : fallbackId ? [fallbackId] : []),
            selectedEdgeId: null,
            editMode: true,
            presetId: 'custom',
            toast: `${result.typeName} × ${result.quantity}`,
          })
        },

        addGroupLabel: (text) => {
          const cleaned = cleanLabelText(text)
          if (!cleaned) {
            set({ toast: 'Enter a label name.' })
            return
          }
          pushHistory()
          const label: GroupLabel = {
            id: createId('label'),
            text: cleaned,
            nodeIds: [],
            position: clampLabelPosition(defaultGroupLabelPosition(get().groupLabels.length)),
          }
          set({
            groupLabels: [...get().groupLabels, label],
            editMode: true,
            presetId: 'custom',
            toast: `Created label ${cleaned}. Drag it in the scene to place it.`,
          })
        },

        updateGroupLabel: (id, patch) => {
          set({
            groupLabels: get().groupLabels.map((label) =>
              label.id === id
                ? {
                    ...label,
                    text: patch.text === undefined ? label.text : cleanLabelText(patch.text) || label.text,
                    nodeIds: patch.nodeIds ?? label.nodeIds,
                  }
                : label,
            ),
            presetId: 'custom',
          })
        },

        toggleGroupLabelNode: (id, nodeId) => {
          pushHistory()
          set({
            groupLabels: get().groupLabels.map((label) => {
              if (label.id !== id) return label
              const tagged = label.nodeIds.includes(nodeId)
              return {
                ...label,
                nodeIds: tagged ? label.nodeIds.filter((entry) => entry !== nodeId) : [...label.nodeIds, nodeId],
              }
            }),
            presetId: 'custom',
          })
        },

        moveGroupLabel: (id, position) => {
          set({
            groupLabels: get().groupLabels.map((label) =>
              label.id === id ? { ...label, position: clampLabelPosition(position) } : label,
            ),
            presetId: 'custom',
          })
        },

        removeGroupLabel: (id) => {
          pushHistory()
          set({
            groupLabels: get().groupLabels.filter((label) => label.id !== id),
            presetId: 'custom',
          })
        },

        checkpointHistory: () => {
          pushHistory()
        },

        moveNode: (id, position) => {
          get().moveNodes([{ id, position }])
        },

        moveNodes: (updates) => {
          const positions = new Map(updates.map((update) => [update.id, clampNodePosition(update.position)]))
          set({
            nodes: get().nodes.map((node) => {
              const position = positions.get(node.id)
              return position ? { ...node, position } : node
            }),
            presetId: 'custom',
          })
        },

        snapSelectedToHeight: (height) => {
          const ids = get().selectedNodeIds ?? []
          if (ids.length < 2) {
            set({ toast: 'Select two or more nodes to snap.' })
            return
          }
          if (!Number.isFinite(height)) {
            set({ toast: 'Enter a valid height.' })
            return
          }
          pushHistory()
          const y = clampNodePosition([0, height, 0])[1]
          const selected = new Set(ids)
          set({
            nodes: get().nodes.map((node) =>
              selected.has(node.id)
                ? { ...node, position: clampNodePosition([node.position[0], y, node.position[2]]) }
                : node,
            ),
            presetId: 'custom',
            toast: `Snapped ${ids.length} nodes to height ${y.toFixed(2)}.`,
          })
        },

        updateNode: (id, patch) => {
          const previous = get().nodes.find((node) => node.id === id)
          const nextColor = patch.color
          const colorChanged =
            previous !== undefined &&
            typeof nextColor === 'string' &&
            !colorsMatch(nextColor, previous.color)

          set({
            nodes: get().nodes.map((node) => (node.id === id ? { ...node, ...patch, id } : node)),
            edges: colorChanged
              ? get().edges.map((edge) => {
                  if (edge.source !== id && edge.target !== id) return edge
                  return {
                    ...edge,
                    color: nextColor,
                    responseColor:
                      edge.responseColor && previous && colorsMatch(edge.responseColor, previous.color)
                        ? nextColor
                        : edge.responseColor,
                  }
                })
              : get().edges,
            presetId: 'custom',
          })
        },

        removeNode: (id) => {
          pushHistory()
          set({
            nodes: get().nodes.filter((node) => node.id !== id),
            edges: get().edges.filter((edge) => edge.source !== id && edge.target !== id),
            groupLabels: pruneGroupLabels(
              get().groupLabels,
              get().nodes.filter((node) => node.id !== id),
            ),
            ...nodeSelection(get().selectedNodeIds.filter((entry) => entry !== id)),
            presetId: 'custom',
          })
        },

        addEdge: (source, target) => {
          if (source === target) {
            set({ toast: 'Choose two different nodes for a connection.' })
            return
          }
          const exists = get().edges.some(
            (edge) =>
              (edge.source === source && edge.target === target) ||
              (edge.source === target && edge.target === source),
          )
          if (exists) {
            set({ toast: 'Those nodes are already connected.' })
            return
          }
          pushHistory()
          const sourceColor = get().nodes.find((node) => node.id === source)?.color ?? '#69BFE0'
          const edge = defaultEdge(source, target, sourceColor)
          set({
            edges: [...get().edges, edge],
            selectedEdgeId: edge.id,
            ...nodeSelection([]),
            editMode: true,
            presetId: 'custom',
          })
        },

        updateEdge: (id, patch) => {
          set({
            edges: get().edges.map((edge) => (edge.id === id ? { ...edge, ...patch, id } : edge)),
            presetId: 'custom',
          })
        },

        removeEdge: (id) => {
          pushHistory()
          set({
            edges: get().edges.filter((edge) => edge.id !== id),
            selectedEdgeId: get().selectedEdgeId === id ? null : get().selectedEdgeId,
            presetId: 'custom',
          })
        },

        undo: () => {
          const { history } = get()
          const previous = history[history.length - 1]
          if (!previous) {
            set({ toast: 'Nothing to undo.' })
            return
          }
          set({
            nodes: structuredClone(previous.nodes),
            edges: structuredClone(previous.edges),
            groupLabels: structuredClone(previous.groupLabels ?? []),
            history: history.slice(0, -1),
            ...nodeSelection([]),
            selectedEdgeId: null,
            presetId: 'custom',
          })
        },

        resetToPreset: () => {
          pushHistory()
          const cloned = clonePreset(OBSERVABILITY_PRESET)
          set({
            nodes: cloned.nodes,
            edges: cloned.edges,
            groupLabels: [],
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            labelColor: DEFAULT_LABEL_COLOR,
            spinSpeed: DEFAULT_SPIN_SPEED,
            cameraView: null,
            cameraSyncId: get().cameraSyncId + 1,
            presetId: OBSERVABILITY_PRESET.id,
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedSignal: null,
            alertActive: false,
            trafficMode: 'normal',
            autoRotate: true,
            editMode: false,
            toast: 'Restored Observability Pipeline preset.',
          })
        },

        loadPreset: (presetId) => {
          const preset = getPresetById(presetId)
          if (!preset) return
          pushHistory()
          const cloned = clonePreset(preset)
          set({
            nodes: cloned.nodes,
            edges: cloned.edges,
            groupLabels: [],
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            labelColor: DEFAULT_LABEL_COLOR,
            spinSpeed: DEFAULT_SPIN_SPEED,
            cameraView: null,
            cameraSyncId: get().cameraSyncId + 1,
            presetId: preset.id,
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedSignal: null,
            autoRotate: true,
            editMode: false,
            toast: `Loaded ${preset.name}.`,
          })
        },

        importSnapshot: (snapshot) => {
          pushHistory()
          set({
            nodes: structuredClone(snapshot.nodes).map((node) => ({
              ...node,
              position: clampNodePosition(node.position),
            })),
            edges: structuredClone(snapshot.edges),
            groupLabels: pruneGroupLabels(structuredClone(snapshot.groupLabels ?? []), snapshot.nodes),
            backgroundColor: snapshot.backgroundColor ?? get().backgroundColor,
            labelColor: snapshot.labelColor ?? get().labelColor,
            presetId: 'custom',
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedSignal: null,
            toast: 'Imported topology JSON.',
          })
        },

        loadSavedPipeline: (id, name, snapshot) => {
          pushHistory()
          set({
            nodes: structuredClone(snapshot.nodes).map((node) => ({
              ...node,
              position: clampNodePosition(node.position),
            })),
            edges: structuredClone(snapshot.edges),
            groupLabels: pruneGroupLabels(structuredClone(snapshot.groupLabels ?? []), snapshot.nodes),
            backgroundColor: snapshot.backgroundColor ?? get().backgroundColor,
            labelColor: snapshot.labelColor ?? get().labelColor,
            presetId: 'custom',
            savedPipelineId: id,
            savedPipelineName: name,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedSignal: null,
            toast: `Loaded ${name}.`,
          })
        },

        setSavedPipeline: (id, name) => set({ savedPipelineId: id, savedPipelineName: name }),

        exportSnapshot: () => ({
          ...snapshotOf(get().nodes, get().edges, get().groupLabels),
          backgroundColor: get().backgroundColor,
          labelColor: get().labelColor,
        }),
      }
    },
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        nodes: state.nodes,
        edges: state.edges,
        groupLabels: state.groupLabels,
        presetId: state.presetId,
        savedPipelineId: state.savedPipelineId,
        savedPipelineName: state.savedPipelineName,
        backgroundColor: isHexColor(state.backgroundColor) ? state.backgroundColor : DEFAULT_BACKGROUND_COLOR,
        labelColor: isHexColor(state.labelColor) ? state.labelColor : DEFAULT_LABEL_COLOR,
        spinSpeed: clampSpinSpeed(state.spinSpeed),
        cameraView: state.cameraView ? clampCameraView(state.cameraView) : null,
        editMode: state.editMode,
        editorWidth: clampEditorWidth(state.editorWidth),
        trafficMode: state.trafficMode,
        alertActive: state.alertActive,
        autoRotate: state.autoRotate,
        selectedSignal: state.selectedSignal,
      }),
      merge: (persisted, current) => {
        const topology = persistedTopology(persisted)
        if (!topology) return current
        const presetId = readPresetId(persisted) ?? current.presetId
        const savedPipelineId = readOptionalString(persisted, 'savedPipelineId')
        const savedPipelineName = readOptionalString(persisted, 'savedPipelineName')
        const backgroundColor = readBackgroundColor(persisted) ?? current.backgroundColor
        const labelColor = readLabelColor(persisted) ?? current.labelColor
        const spinSpeed = readSpinSpeed(persisted) ?? current.spinSpeed
        const cameraView = readCameraView(persisted)
        const editMode = readBoolean(persisted, 'editMode') ?? current.editMode
        const editorWidth = readEditorWidth(persisted) ?? current.editorWidth
        const trafficMode = readTrafficMode(persisted) ?? current.trafficMode
        const alertActive = readBoolean(persisted, 'alertActive') ?? current.alertActive
        const autoRotate = readBoolean(persisted, 'autoRotate') ?? current.autoRotate
        const selectedSignal = readSelectedSignal(persisted)
        const signalStillPresent =
          selectedSignal && topology.edges.some((edge) => edge.signalTag === selectedSignal)
        return {
          ...current,
          nodes: topology.nodes.map((node) => ({
            ...node,
            position: clampNodePosition(node.position),
          })),
          edges: topology.edges,
          groupLabels: topology.groupLabels ?? [],
          presetId,
          savedPipelineId: savedPipelineId === undefined ? current.savedPipelineId : savedPipelineId,
          savedPipelineName: savedPipelineName === undefined ? current.savedPipelineName : savedPipelineName,
          backgroundColor,
          labelColor,
          spinSpeed,
          cameraView,
          editMode,
          editorWidth,
          trafficMode,
          alertActive,
          autoRotate,
          selectedSignal:
            selectedSignal === undefined ? current.selectedSignal : signalStillPresent ? selectedSignal : null,
        }
      },
    },
  ),
)
