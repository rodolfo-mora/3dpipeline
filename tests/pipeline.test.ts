import assert from 'node:assert/strict'
import test from 'node:test'
import { copySelection, pasteClipboard } from '../src/lib/clipboard.ts'
import { failoverIsActive, normalizeFailoverFields } from '../src/lib/failover.ts'
import { captureIncidentStep, normalizeIncidentSteps } from '../src/lib/incidents.ts'
import { alignNodes, distributeNodes } from '../src/lib/layout.ts'
import { failoverNodeIsActive, normalizeNodeFailoverFields, watchedIds } from '../src/lib/nodeFailover.ts'
import { searchTopology } from '../src/lib/search.ts'
import { topologyToSvg } from '../src/lib/svgExport.ts'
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
})
