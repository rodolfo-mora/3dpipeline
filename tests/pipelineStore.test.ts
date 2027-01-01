import assert from 'node:assert/strict'
import test from 'node:test'
import { getRegionCount, setRegionLayout } from '../src/lib/constants.ts'

const memory = new Map<string, string>()

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value)
    },
    removeItem: (key: string) => {
      memory.delete(key)
    },
  },
})

Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    location: { pathname: '/', origin: 'http://127.0.0.1:5173' },
    innerWidth: 1280,
  },
})

const { usePipelineStore } = await import('../src/store/usePipelineStore.ts')

async function waitForHydration() {
  if (usePipelineStore.persist.hasHydrated()) return
  await new Promise<void>((resolve) => {
    usePipelineStore.persist.onFinishHydration(() => resolve())
  })
}

test('detailed views swap canvases and keep the parent map', async () => {
  await waitForHydration()
  setRegionLayout(9)
  const store = usePipelineStore.getState()
  store.flyToRegion(5)
  const parentCount = store.nodes.length
  const parentLabels = store.nodes.map((node) => node.label)
  const parentRegion = usePipelineStore.getState().activeRegion
  const parentAlertSource = usePipelineStore.getState().alertSourceId
  const parentAlertTarget = usePipelineStore.getState().alertTargetId

  store.setNodeDetailView('vm', true)
  usePipelineStore.getState().enterDetailView('vm')

  let live = usePipelineStore.getState()
  assert.equal(live.detailNodeId, 'vm')
  assert.equal(live.regionCount, 1)
  assert.equal(live.activeRegion, 1)
  assert.equal(getRegionCount(), 1)
  assert.equal(live.nodes.length, 0)
  assert.equal(live.parentNodes.length, parentCount)

  live.addNode()
  live = usePipelineStore.getState()
  assert.equal(live.nodes.length, 1)
  assert.ok(Math.abs(live.nodes[0]?.position[0] ?? 99) <= 16)
  assert.ok(Math.abs(live.nodes[0]?.position[2] ?? 99) <= 16)
  const innerId = live.nodes[0]?.id
  live.enterDetailView(innerId ?? '')
  assert.equal(usePipelineStore.getState().detailNodeId, 'vm')
  assert.equal(usePipelineStore.getState().nodes.length, 1)

  const exported = usePipelineStore.getState().exportSnapshot()
  assert.equal(exported.nodes.length, parentCount)
  assert.equal(exported.activeRegion, parentRegion)
  assert.equal(exported.regionCount, 9)
  assert.equal(exported.detailViews?.vm?.nodes.length, 1)
  assert.equal(getRegionCount(), 1)

  usePipelineStore.getState().leaveDetailView()
  live = usePipelineStore.getState()
  assert.equal(live.detailNodeId, null)
  assert.equal(live.nodes.length, parentCount)
  assert.deepEqual(
    live.nodes.map((node) => node.label),
    parentLabels,
  )
  assert.equal(live.activeRegion, parentRegion)
  assert.equal(live.regionCount, 9)
  assert.equal(getRegionCount(), 9)
  assert.equal(live.alertSourceId, parentAlertSource)
  assert.equal(live.alertTargetId, parentAlertTarget)

  live.enterDetailView('vm')
  live = usePipelineStore.getState()
  assert.equal(live.nodes.length, 1)
  assert.equal(live.nodes[0]?.id, innerId)
  live.leaveDetailView()
  assert.equal(usePipelineStore.getState().nodes.length, parentCount)
})

test('selecting a label clears node and vector selection', async () => {
  await waitForHydration()
  setRegionLayout(9)
  const store = usePipelineStore.getState()
  store.addGroupLabel('Testing')
  const labelId = usePipelineStore.getState().groupLabels.at(-1)?.id
  assert.ok(labelId)
  usePipelineStore.getState().selectNode('vm')
  usePipelineStore.getState().selectLabel(labelId)
  const live = usePipelineStore.getState()
  const epoch = live.selectionEpoch
  assert.equal(live.selectedLabelId, labelId)
  assert.equal(live.selectedNodeId, null)
  assert.equal(live.selectedEdgeId, null)
  assert.equal(live.editMode, true)
  live.selectLabel(labelId)
  assert.equal(usePipelineStore.getState().selectionEpoch, epoch + 1)
  live.selectNode(null)
  assert.equal(usePipelineStore.getState().selectedLabelId, null)
  live.removeGroupLabel(labelId)
})

test('drawing a vector keeps draw mode and stores the chosen ends', async () => {
  await waitForHydration()
  setRegionLayout(9)
  usePipelineStore.setState({ embedMode: false, editMode: false, vectorDrawMode: false })
  const before = usePipelineStore.getState().edges.length
  usePipelineStore.getState().setVectorDrawMode(true)
  usePipelineStore.getState().addDrawnEdge(
    { nodeId: 'vm', point: [0, 0.2, 0] },
    { nodeId: null, point: [3.2, 0.2, 1.4] },
  )
  const live = usePipelineStore.getState()
  const edge = live.edges.at(-1)
  assert.equal(live.vectorDrawMode, true)
  assert.equal(live.editMode, true)
  assert.equal(live.edges.length, before + 1)
  assert.equal(edge?.source, 'vm')
  assert.equal(edge?.target, '')
  assert.deepEqual(edge?.targetPoint, [3.2, 0.2, 1.4])
  live.removeEdge(edge!.id)
  live.setVectorDrawMode(false)
})

test('embeds can open and leave a detailed view without editing it', async () => {
  await waitForHydration()
  setRegionLayout(9)
  usePipelineStore.getState().setNodeDetailView('vm', true)
  const snapshot = usePipelineStore.getState().exportSnapshot()
  usePipelineStore.getState().loadSharedPipeline('Observability', snapshot)
  let live = usePipelineStore.getState()
  assert.equal(live.embedMode, true)
  assert.equal(live.editMode, false)
  assert.equal(live.nodes.find((node) => node.id === 'vm')?.hasDetailView, true)

  live.setNodeDetailView('vm', false)
  live = usePipelineStore.getState()
  assert.equal(live.nodes.find((node) => node.id === 'vm')?.hasDetailView, true)

  live.enterDetailView('vm')
  live = usePipelineStore.getState()
  assert.equal(live.detailNodeId, 'vm')
  assert.equal(live.regionCount, 1)
  assert.equal(getRegionCount(), 1)

  live.leaveDetailView()
  live = usePipelineStore.getState()
  assert.equal(live.detailNodeId, null)
  assert.equal(live.regionCount, 9)
  assert.equal(getRegionCount(), 9)
  assert.equal(live.embedMode, true)
  usePipelineStore.setState({ embedMode: false, editMode: false })
  setRegionLayout(9)
})
