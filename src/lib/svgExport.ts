import { detailViewMarkSvg } from './detailViewMark'
import { edgeCurveGeometry, sampleEdgeCurve } from './edgeGeometry'
import type { EdgeConfig, GroupLabel, NodeConfig } from '../types/pipeline'

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function topologyToSvg(
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  groupLabels: GroupLabel[],
  options: { backgroundColor: string; labelColor: string },
): string {
  const points = [
    ...nodes.map((node) => node.position),
    ...groupLabels.map((label) => label.position),
    ...edges.flatMap((edge) => {
      const geometry = edgeCurveGeometry(edge, nodes)
      return geometry ? [geometry.start, geometry.end, geometry.mid] : []
    }),
  ]
  const xs = points.map((point) => point[0])
  const zs = points.map((point) => point[2])
  const minX = (xs.length ? Math.min(...xs) : -8) - 3
  const maxX = (xs.length ? Math.max(...xs) : 8) + 3
  const minZ = (zs.length ? Math.min(...zs) : -8) - 3
  const maxZ = (zs.length ? Math.max(...zs) : 8) + 3
  const width = Math.max(160, (maxX - minX) * 28)
  const height = Math.max(120, (maxZ - minZ) * 28)
  const project = (x: number, z: number) => ({
    x: ((x - minX) / (maxX - minX)) * width,
    y: ((z - minZ) / (maxZ - minZ)) * height,
  })

  const edgeMarkup = edges
    .map((edge) => {
      const geometry = edgeCurveGeometry(edge, nodes)
      if (!geometry) return ''
      const samples = sampleEdgeCurve(geometry.start, geometry.control, geometry.end, 24)
      if (samples.length < 2) return ''
      const d = samples
        .map((point, index) => {
          const screen = project(point[0], point[2])
          return `${index === 0 ? 'M' : 'L'} ${screen.x.toFixed(1)} ${screen.y.toFixed(1)}`
        })
        .join(' ')
      return `<path d="${d}" fill="none" stroke="${escapeXml(edge.color)}" stroke-width="2" />`
    })
    .join('')

  const nodeMarkup = nodes
    .map((node) => {
      const point = project(node.position[0], node.position[2])
      const mark = node.hasDetailView ? detailViewMarkSvg(point.x + 9, point.y - 9) : ''
      return `<g>
        <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="10" fill="${escapeXml(node.color)}" />
        ${mark}
        <text x="${point.x.toFixed(1)}" y="${(point.y + 22).toFixed(1)}" text-anchor="middle" fill="${escapeXml(options.labelColor)}" font-family="ui-monospace, monospace" font-size="11">${escapeXml(node.label)}</text>
      </g>`
    })
    .join('')

  const labelMarkup = groupLabels
    .map((label) => {
      const point = project(label.position[0], label.position[2])
      return `<text x="${point.x.toFixed(1)}" y="${point.y.toFixed(1)}" text-anchor="middle" fill="${escapeXml(label.color ?? options.labelColor)}" font-family="ui-monospace, monospace" font-size="${label.fontSize ?? 12}">${escapeXml(label.text)}</text>`
    })
    .join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(0)}" height="${height.toFixed(0)}" viewBox="0 0 ${width.toFixed(0)} ${height.toFixed(0)}">
  <rect width="100%" height="100%" fill="${escapeXml(options.backgroundColor)}" />
  ${edgeMarkup}
  ${nodeMarkup}
  ${labelMarkup}
</svg>`
}
