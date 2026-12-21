import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clonePreset, getPresetById, OBSERVABILITY_PRESET } from '../data/presets'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_SPIN_SPEED,
  STORAGE_KEY,
  clampNodePosition,
  clampSpinSpeed,
} from '../lib/constants'
import { createId } from '../lib/ids'
import { isHexColor, isPipelineSnapshot } from '../lib/validation'
import type {
  EdgeConfig,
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
  backgroundColor: string
  spinSpeed: number
  presetId: string
  selectedNodeId: string | null
  selectedEdgeId: string | null
  editMode: boolean
  trafficMode: TrafficMode
  alertActive: boolean
  autoRotate: boolean
  selectedSignal: string | null
  history: PipelineSnapshot[]
  toast: string | null
  selectNode: (id: string | null) => void
  selectEdge: (id: string | null) => void
  setEditMode: (open: boolean) => void
  toggleEditMode: () => void
  setTrafficMode: (mode: TrafficMode) => void
  toggleTrafficMode: () => void
  setAlertActive: (active: boolean) => void
  toggleAlert: () => void
  toggleAutoRotate: () => void
  setBackgroundColor: (color: string) => void
  setSpinSpeed: (speed: number) => void
  setSelectedSignal: (signal: string | null) => void
  setToast: (message: string | null) => void
  addNode: () => void
  checkpointHistory: () => void
  moveNode: (id: string, position: Vec3) => void
  updateNode: (id: string, patch: Partial<NodeConfig>) => void
  removeNode: (id: string) => void
  addEdge: (source: string, target: string) => void
  updateEdge: (id: string, patch: Partial<EdgeConfig>) => void
  removeEdge: (id: string) => void
  undo: () => void
  resetToPreset: () => void
  loadPreset: (presetId: string) => void
  importSnapshot: (snapshot: PipelineSnapshot) => void
  exportSnapshot: () => PipelineSnapshot
}

function readPresetId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('presetId' in value)) return null
  return typeof value.presetId === 'string' ? value.presetId : null
}

function readBackgroundColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('backgroundColor' in value)) return null
  return isHexColor(value.backgroundColor) ? value.backgroundColor : null
}

function readSpinSpeed(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('spinSpeed' in value)) return null
  return typeof value.spinSpeed === 'number' && Number.isFinite(value.spinSpeed)
    ? clampSpinSpeed(value.spinSpeed)
    : null
}

function persistedTopology(value: unknown): PipelineSnapshot | null {
  if (typeof value !== 'object' || value === null) return null
  const topology = {
    nodes: 'nodes' in value ? value.nodes : undefined,
    edges: 'edges' in value ? value.edges : undefined,
  }
  return isPipelineSnapshot(topology) ? topology : null
}

function snapshotOf(nodes: NodeConfig[], edges: EdgeConfig[]): PipelineSnapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
  }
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
        const { nodes, edges, history } = get()
        set({
          history: [...history.slice(-(MAX_HISTORY - 1)), snapshotOf(nodes, edges)],
        })
      }

      return {
        nodes: initial.nodes,
        edges: initial.edges,
        backgroundColor: DEFAULT_BACKGROUND_COLOR,
        spinSpeed: DEFAULT_SPIN_SPEED,
        presetId: OBSERVABILITY_PRESET.id,
        selectedNodeId: null,
        selectedEdgeId: null,
        editMode: false,
        trafficMode: 'normal',
        alertActive: false,
        autoRotate: true,
        selectedSignal: null,
        history: [],
        toast: null,

        selectNode: (id) =>
          set({
            selectedNodeId: id,
            selectedEdgeId: id ? null : get().selectedEdgeId,
          }),
        selectEdge: (id) =>
          set({
            selectedEdgeId: id,
            selectedNodeId: id ? null : get().selectedNodeId,
          }),
        setEditMode: (open) => set({ editMode: open }),
        toggleEditMode: () => set({ editMode: !get().editMode }),
        setTrafficMode: (mode) => set({ trafficMode: mode }),
        toggleTrafficMode: () =>
          set({ trafficMode: get().trafficMode === 'normal' ? 'high' : 'normal' }),
        setAlertActive: (active) => set({ alertActive: active }),
        toggleAlert: () => set({ alertActive: !get().alertActive }),
        toggleAutoRotate: () => set({ autoRotate: !get().autoRotate }),
        setBackgroundColor: (color) => set({ backgroundColor: color }),
        setSpinSpeed: (speed) => set({ spinSpeed: clampSpinSpeed(speed) }),
        setSelectedSignal: (signal) => set({ selectedSignal: signal }),
        setToast: (message) => set({ toast: message }),

        addNode: () => {
          pushHistory()
          const node = defaultNode(get().nodes.length)
          set({
            nodes: [...get().nodes, node],
            selectedNodeId: node.id,
            selectedEdgeId: null,
            editMode: true,
            presetId: 'custom',
          })
        },

        checkpointHistory: () => {
          pushHistory()
        },

        moveNode: (id, position) => {
          set({
            nodes: get().nodes.map((node) =>
              node.id === id ? { ...node, position: clampNodePosition(position) } : node,
            ),
            presetId: 'custom',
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
            selectedNodeId: get().selectedNodeId === id ? null : get().selectedNodeId,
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
            selectedNodeId: null,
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
            history: history.slice(0, -1),
            selectedNodeId: null,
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
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            spinSpeed: DEFAULT_SPIN_SPEED,
            presetId: OBSERVABILITY_PRESET.id,
            selectedNodeId: null,
            selectedEdgeId: null,
            selectedSignal: null,
            alertActive: false,
            trafficMode: 'normal',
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
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            spinSpeed: DEFAULT_SPIN_SPEED,
            presetId: preset.id,
            selectedNodeId: null,
            selectedEdgeId: null,
            selectedSignal: null,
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
            backgroundColor: snapshot.backgroundColor ?? get().backgroundColor,
            presetId: 'custom',
            selectedNodeId: null,
            selectedEdgeId: null,
            selectedSignal: null,
            toast: 'Imported topology JSON.',
          })
        },

        exportSnapshot: () => ({
          ...snapshotOf(get().nodes, get().edges),
          backgroundColor: get().backgroundColor,
        }),
      }
    },
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        nodes: state.nodes,
        edges: state.edges,
        presetId: state.presetId,
        backgroundColor: isHexColor(state.backgroundColor) ? state.backgroundColor : DEFAULT_BACKGROUND_COLOR,
        spinSpeed: clampSpinSpeed(state.spinSpeed),
      }),
      merge: (persisted, current) => {
        const topology = persistedTopology(persisted)
        if (!topology) return current
        const presetId = readPresetId(persisted) ?? current.presetId
        const backgroundColor = readBackgroundColor(persisted) ?? current.backgroundColor
        const spinSpeed = readSpinSpeed(persisted) ?? current.spinSpeed
        return {
          ...current,
          nodes: topology.nodes.map((node) => ({
            ...node,
            position: clampNodePosition(node.position),
          })),
          edges: topology.edges,
          presetId,
          backgroundColor,
          spinSpeed,
        }
      },
    },
  ),
)
