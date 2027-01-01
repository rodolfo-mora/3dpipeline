import assert from 'node:assert/strict'
import test from 'node:test'
import { copySelection, pasteClipboard, pasteOffsetForRegion } from '../src/lib/clipboard.ts'
import { failoverIsActive, normalizeFailoverFields } from '../src/lib/failover.ts'
import { captureIncidentStep, normalizeIncidentSteps } from '../src/lib/incidents.ts'
import { alignNodes, distributeNodes } from '../src/lib/layout.ts'
import { failoverNodeIsActive, normalizeNodeFailoverFields, watchedIds } from '../src/lib/nodeFailover.ts'
import { searchTopology } from '../src/lib/search.ts'
import { topologyToSvg } from '../src/lib/svgExport.ts'
import {
  MAX_IMPORT_BYTES,
  MAX_PIPELINE_NODES,
  defaultRegion,
  regionAt,
  regionCenter,
  setRegionLayout,
  worldLimit,
} from '../src/lib/constants.ts'
import { canvasMoveKey, floorMoveFrom2D, floorMoveFromOrbit } from '../src/lib/canvasMove.ts'
import { DETAIL_VIEW_MARK_HINT } from '../src/lib/detailViewMark.ts'
import { nextGroupLabelName } from '../src/lib/groupLabels.ts'
import { resolveVectorDrawEnd, vectorDrawEndsMatch } from '../src/lib/vectorDraw.ts'
import { applyNodeTypeQuantity } from '../src/lib/nodeQuantity.ts'
import { parsePipelineJson } from '../src/lib/validation.ts'
import {
  captureDetailCanvas,
  pruneDetailViews,
  writeDetailCanvas,
} from '../src/lib/detailViews.ts'
import type { EdgeConfig, NodeConfig } from '../src/types/pipeline.ts'

function node(id: string, x: number, z: number, extra: Partial<NodeConfig> = {}): NodeConfig {
  return {
    id,
    label: extra.label ?? id,
    subtitle: extra.subtitle ?? '',
    color: '#69BFE0',
    shape: 'box',
    position: [x, 0.2, z],
    ...extra,
  }
}

function edge(id: string, source: string, target: string, extra: Partial<EdgeConfig> = {}): EdgeConfig {
  return {
    id,
    source,
    target,
    color: '#69BFE0',
    curveOffset: [0, 0, 0],
    packetSpeed: 1,
    signalTag: extra.signalTag ?? 'metrics',
    flowDirection: 'forward',
    ...extra,
  }
}

test('failover helpers watch more than one primary', () => {
  assert.deepEqual(watchedIds({ failoverFor: 'a', failoverForIds: ['a', 'b'] }), ['a', 'b'])
  const nodes = [
    node('vl', 0, 0),
    node('vm', 2, 0),
    node('kafka', 1, 2, { kind: 'failover', failoverFor: 'vl', failoverForIds: ['vl', 'vm'] }),
  ]
  const normalized = normalizeNodeFailoverFields(nodes[2]!, nodes)
  assert.deepEqual(normalized.failoverForIds, ['vl', 'vm'])
  assert.equal(failoverNodeIsActive(normalized, nodes, [], ['vm'], []), true)

  const edges = [
    edge('primary-a', 'vl', 'vm'),
    edge('primary-b', 'vm', 'grafana'),
    edge('backup', 'vl', 'kafka', { kind: 'failover', failoverFor: 'primary-a', failoverForIds: ['primary-a', 'primary-b'] }),
  ]
  const failover = normalizeFailoverFields(edges[2]!, edges)
  assert.equal(failoverIsActive(failover, ['primary-b'], edges), true)
})

test('align and distribute keep a shared floor layout', () => {
  const nodes = [node('a', 0, 0), node('b', 4, 2), node('c', 8, 5)]
  const aligned = alignNodes(nodes, ['a', 'b', 'c'], 'z', 'min', 1)
  assert.equal(aligned[1]?.position[2], 0)
  const distributed = distributeNodes(nodes, ['a', 'b', 'c'], 'x', 1)
  assert.equal(distributed[1]?.position[0], 4)
})

test('copy and paste assign new ids', () => {
  const nodes = [node('a', 0, 0), node('b', 2, 0)]
  const edges = [edge('ab', 'a', 'b')]
  const clipboard = copySelection(nodes, edges, [], ['a', 'b'], null)
  assert.ok(clipboard)
  const pasted = pasteClipboard(clipboard!)
  assert.equal(pasted.nodes.length, 2)
  assert.notEqual(pasted.nodes[0]?.id, 'a')
  assert.equal(pasted.edges[0]?.source, pasted.nodes[0]?.id)
})

test('paste moves a copied selection into the current region', () => {
  const nodes = [node('a', -32, -32), node('b', -28, -32)]
  const clipboard = copySelection(nodes, [], [], ['a', 'b'], null)
  assert.ok(clipboard)
  const sameRegion = pasteClipboard(clipboard!, pasteOffsetForRegion(clipboard!, 1))
  assert.equal(sameRegion.nodes[0]?.position[0], -30.8)
  assert.equal(sameRegion.nodes[0]?.position[2], -30.8)
  const otherRegion = pasteClipboard(clipboard!, pasteOffsetForRegion(clipboard!, 9))
  assert.equal(otherRegion.nodes[0]?.position[0], 32)
  assert.equal(otherRegion.nodes[0]?.position[2], 32)
  assert.equal(otherRegion.nodes[1]?.position[0], 36)
  assert.equal(otherRegion.nodes[1]?.position[2], 32)
})

test('incident steps and search stay usable', () => {
  const step = captureIncidentStep(
    {
      trafficMode: 'high',
      alertActive: true,
      alertSourceId: 'vm',
      alertTargetId: 'alertmanager',
      interruptedEdgeIds: ['e1'],
      failedNodeIds: ['vl'],
    },
    'Outage',
  )
  assert.equal(normalizeIncidentSteps([step])[0]?.label, 'Outage')
  const hits = searchTopology('kafka', [node('k', 0, 0, { label: 'Kafka' })], [])
  assert.equal(hits[0]?.id, 'k')
  const svg = topologyToSvg([node('a', 0, 0)], [], [], { backgroundColor: '#070c0e', labelColor: '#EDE6D9' })
  assert.match(svg, /<svg /)
  assert.doesNotMatch(svg, /data-detail-view-mark/)
  const marked = topologyToSvg([node('vm', 0, 0, { hasDetailView: true })], [], [], {
    backgroundColor: '#070c0e',
    labelColor: '#EDE6D9',
  })
  assert.match(marked, /data-detail-view-mark/)
})

function topologyJson(nodes: NodeConfig[], edges: EdgeConfig[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ nodes, edges, ...extra })
}

test('import JSON clamps packet speed and drops unknown fields', () => {
  setRegionLayout(9)
  const snapshot = parsePipelineJson(
    topologyJson(
      [{ ...node('a', 90, 0), extra: 'drop-me' } as NodeConfig],
      [edge('ab', 'a', 'a', { packetSpeed: 40 })],
      { spinSpeed: 99, packetBomb: true },
    ),
  )
  assert.equal(snapshot.nodes[0]?.position[0], 48)
  assert.equal(snapshot.edges[0]?.packetSpeed, 1.5)
  assert.equal(snapshot.spinSpeed, 3)
  assert.equal('extra' in (snapshot.nodes[0] ?? {}), false)
  assert.equal('packetBomb' in snapshot, false)
  const spinning = parsePipelineJson(topologyJson([], [], { animationSpin: false }))
  assert.equal(spinning.animationSpin, false)
  assert.throws(() => parsePipelineJson(topologyJson([], [], { animationSpin: 'yes' })), /valid nodes and edges/)
  setRegionLayout(9)
})

test('region quantity changes the map size and clamp limits', () => {
  setRegionLayout(9)
  assert.equal(worldLimit(), 48)
  assert.deepEqual(regionCenter(1), { x: -32, z: -32 })
  assert.equal(regionAt(32, 32), 9)
  assert.equal(defaultRegion(), 5)

  setRegionLayout(4)
  assert.equal(worldLimit(), 32)
  assert.deepEqual(regionCenter(1), { x: -16, z: -16 })
  assert.equal(regionAt(16, 16), 4)
  assert.equal(defaultRegion(), 3)

  setRegionLayout(1)
  assert.equal(worldLimit(), 16)
  assert.deepEqual(regionCenter(1), { x: 0, z: 0 })
  assert.equal(regionAt(12, -8), 1)

  setRegionLayout(25)
  assert.equal(worldLimit(), 80)
  assert.deepEqual(regionCenter(1), { x: -64, z: -64 })
  assert.equal(regionAt(64, 64), 25)
  assert.equal(defaultRegion(), 13)

  const large = parsePipelineJson(topologyJson([node('a', 90, 0)], [], { regionCount: 25 }))
  assert.equal(large.regionCount, 25)
  assert.equal(large.nodes[0]?.position[0], 80)
  assert.throws(() => parsePipelineJson(topologyJson([], [], { regionCount: 8 })), /valid nodes and edges/)
  setRegionLayout(9)
})

test('WASD pans the 2D and 3D views', () => {
  const up = floorMoveFrom2D(new Set(['w']), 4)
  assert.equal(up.x, 0)
  assert.equal(up.z, -4)
  const right2d = floorMoveFrom2D(new Set(['d']), 4)
  assert.equal(right2d.x, 4)
  assert.equal(right2d.z, 0)
  const forward = floorMoveFromOrbit(0, new Set(['w']), 4)
  assert.equal(Number(forward.x.toFixed(5)), 0)
  assert.equal(Number(forward.z.toFixed(5)), -4)
  const right = floorMoveFromOrbit(0, new Set(['d']), 4)
  assert.equal(Number(right.x.toFixed(5)), 4)
  assert.equal(Number(right.z.toFixed(5)), 0)
  assert.equal(canvasMoveKey({ key: 'w', metaKey: true, ctrlKey: false, altKey: false } as KeyboardEvent), null)
})

test('Proxy nodes use the proxy shape and icon', () => {
  const created = applyNodeTypeQuantity([], [], 'Proxy', 1, 5)
  assert.equal('error' in created, false)
  if ('error' in created) return
  assert.equal(created.nodes[0]?.shape, 'proxy')
  assert.equal(created.nodes[0]?.icon, 'proxy')
  assert.equal(created.nodes[0]?.nodeType, 'Proxy')

  const snapshot = parsePipelineJson(
    topologyJson([node('p', 0, 0, { label: 'Proxy', shape: 'proxy', icon: 'proxy', nodeType: 'Proxy' })], []),
  )
  assert.equal(snapshot.nodes[0]?.shape, 'proxy')
  assert.equal(snapshot.nodes[0]?.icon, 'proxy')
})

test('import JSON keeps detailed views and rejects orphan canvases', () => {
  setRegionLayout(9)
  const snapshot = parsePipelineJson(
    topologyJson(
      [node('vm', 0, 0, { label: 'VictoriaMetrics', hasDetailView: true })],
      [],
      {
        regionCount: 9,
        detailViews: {
          vm: {
            nodes: [node('cpu', 90, 0, { label: 'CPU', hasDetailView: true })],
            edges: [],
            groupLabels: [],
          },
        },
      },
    ),
  )
  assert.equal(snapshot.nodes[0]?.hasDetailView, true)
  assert.equal(snapshot.detailViews?.vm?.nodes[0]?.label, 'CPU')
  assert.equal(snapshot.detailViews?.vm?.nodes[0]?.hasDetailView, undefined)
  assert.equal(snapshot.detailViews?.vm?.nodes[0]?.position[0], 16)
  const views = writeDetailCanvas(
    snapshot.detailViews ?? {},
    'vm',
    captureDetailCanvas(
      [...(snapshot.detailViews?.vm?.nodes ?? []), node('mem', 1, 1, { label: 'Memory' })],
      [],
      [],
      null,
    ),
  )
  assert.equal(views.vm?.nodes.length, 2)
  assert.equal(snapshot.nodes[0]?.label, 'VictoriaMetrics')
  assert.equal(pruneDetailViews(views, snapshot.nodes).vm?.nodes.length, 2)
  assert.throws(
    () =>
      parsePipelineJson(
        topologyJson([node('vm', 0, 0)], [], {
          detailViews: { missing: { nodes: [], edges: [] } },
        }),
      ),
    /valid nodes and edges/,
  )
  const overflow = Array.from({ length: MAX_PIPELINE_NODES + 1 }, (_, index) => node(`d${index}`, 0, 0))
  assert.throws(
    () =>
      parsePipelineJson(
        topologyJson([node('vm', 0, 0, { hasDetailView: true })], [], {
          detailViews: { vm: { nodes: overflow, edges: [] } },
        }),
      ),
    /valid nodes and edges/,
  )
  setRegionLayout(9)
})

test('import JSON rejects oversized files, graphs, and labels', () => {
  assert.throws(() => parsePipelineJson(`{"nodes":[],"edges":[],"pad":"${'x'.repeat(MAX_IMPORT_BYTES)}"}`), /too large/)
  const nodes = Array.from({ length: MAX_PIPELINE_NODES + 1 }, (_, index) => node(`n${index}`, 0, 0))
  assert.throws(() => parsePipelineJson(topologyJson(nodes, [])), /at most 256 nodes/)
  assert.throws(
    () => parsePipelineJson(topologyJson([node('a', 0, 0, { label: 'L'.repeat(201) })], [])),
    /valid nodes and edges/,
  )
})

test('detailed-view badge hint tells you to double-click', () => {
  assert.match(DETAIL_VIEW_MARK_HINT, /Double-click/)
})

test('vector draw ends snap onto a picked node', () => {
  const nodes = [node('a', 0, 0), node('b', 4, 0)]
  const start = resolveVectorDrawEnd([0.1, 0.2, 0], nodes, 'a', 'floor')
  const free = resolveVectorDrawEnd([8, 0.2, 3], nodes, null, 'floor')
  assert.equal(start.nodeId, 'a')
  assert.equal(free.nodeId, null)
  assert.equal(vectorDrawEndsMatch(start, resolveVectorDrawEnd([0, 0.2, 0], nodes, 'a', 'floor')), true)
  assert.equal(vectorDrawEndsMatch(start, free), false)
})

test('next default label name stays unique', () => {
  assert.equal(nextGroupLabelName([]), 'Label')
  assert.equal(nextGroupLabelName([{ id: 'l1', text: 'Label', nodeIds: [] }]), 'Label 2')
  assert.equal(
    nextGroupLabelName([
      { id: 'l1', text: 'Label', nodeIds: [] },
      { id: 'l2', text: 'Label 2', nodeIds: [] },
    ]),
    'Label 3',
  )
})
