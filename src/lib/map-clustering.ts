import type { Property } from '@/lib/types'

export const BUCHAREST_CENTER: [number, number] = [44.4356, 26.1025]
export const CLUSTER_MAX_ZOOM = 15
export const CLUSTER_CELL_PX = 68

const BUCHAREST_ZONE_CENTERS: Record<string, [number, number]> = {
  dorobanti: [44.4594, 26.0958],
  victoriei: [44.4512, 26.0876],
  'piata victoriei': [44.4512, 26.0876],
  floreasca: [44.4685, 26.0975],
  aviatorilor: [44.4653, 26.0864],
  aviatiei: [44.4828, 26.0942],
  primaverii: [44.4658, 26.0912],
  herastrau: [44.4782, 26.0817],
  herestrau: [44.4782, 26.0817],
  kiseleff: [44.4622, 26.0812],
  baneasa: [44.4924, 26.0824],
  pipera: [44.4984, 26.1252],
  'barbu vacarescu': [44.4752, 26.1064],
  romana: [44.4462, 26.0969],
  'piata romana': [44.4462, 26.0969],
  universitate: [44.4356, 26.1027],
  unirii: [44.4274, 26.1033],
  'piata unirii': [44.4274, 26.1033],
  'centru civic': [44.4264, 26.1052],
  centru: [44.4314, 26.1012],
  parlament: [44.4276, 26.0874],
  cotroceni: [44.4342, 26.0684],
  '13 septembrie': [44.4228, 26.0715],
  tineretului: [44.4106, 26.1054],
  timpuri: [44.4162, 26.1135],
  'timpuri noi': [44.4162, 26.1135],
  berceni: [44.3885, 26.1182],
  vitan: [44.4207, 26.1281],
  dristor: [44.4192, 26.1398],
  titan: [44.4194, 26.1587],
  pantelimon: [44.4435, 26.1664],
  colentina: [44.4625, 26.1384],
  obor: [44.4494, 26.1252],
  mosilor: [44.4426, 26.1148],
  stefan: [44.4532, 26.1065],
  'stefan cel mare': [44.4532, 26.1065],
  iancului: [44.4414, 26.1311],
  'mihai bravu': [44.4261, 26.1342],
  militari: [44.4336, 26.0328],
  lujerului: [44.4341, 26.0338],
  'drumul taberei': [44.4203, 26.0316],
  ghencea: [44.4135, 26.0414],
  rahova: [44.4038, 26.0693],
  crangasi: [44.4522, 26.0474],
  grozavesti: [44.4423, 26.0601],
  politehnica: [44.4387, 26.0524],
  'bucurestii noi': [44.4915, 26.0442],
  dambovita: [44.4302, 26.0955],
  'sector 1': [44.4754, 26.0825],
  'sector 2': [44.4525, 26.1345],
  'sector 3': [44.4215, 26.1455],
  'sector 4': [44.3985, 26.1125],
  'sector 5': [44.4115, 26.0695],
  'sector 6': [44.4325, 26.0315],
}

export function normalizeZoneKey(value: string | null | undefined): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export function hasExactCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  )
}

function deterministicJitter(id: string): [number, number] {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i)
    hash |= 0
  }
  const dLat = (((hash % 11) - 5) * 0.00055)
  const dLng = ((((hash >> 4) % 11) - 5) * 0.00075)
  return [dLat, dLng]
}

export interface LocatedProperty extends Property {
  resolvedLat: number
  resolvedLng: number
  isExactLocation: boolean
}

export function resolvePropertyCoordinates(property: Property): LocatedProperty {
  if (hasExactCoordinates(property.lat, property.lng)) {
    return {
      ...property,
      resolvedLat: property.lat as number,
      resolvedLng: property.lng as number,
      isExactLocation: true,
    }
  }

  const zoneKey = normalizeZoneKey(property.zone)
  const sectorKey = normalizeZoneKey(property.sector)
  const base =
    BUCHAREST_ZONE_CENTERS[zoneKey] ||
    BUCHAREST_ZONE_CENTERS[sectorKey] ||
    BUCHAREST_CENTER
  const [dLat, dLng] = deterministicJitter(property.id || property.slug)

  return {
    ...property,
    resolvedLat: Number((base[0] + dLat).toFixed(6)),
    resolvedLng: Number((base[1] + dLng).toFixed(6)),
    isExactLocation: false,
  }
}

export interface MapBoundsBox {
  south: number
  west: number
  north: number
  east: number
}

export function isPointInBounds(
  lat: number,
  lng: number,
  bounds: MapBoundsBox,
): boolean {
  return (
    lat >= bounds.south &&
    lat <= bounds.north &&
    lng >= bounds.west &&
    lng <= bounds.east
  )
}

export interface ClusterPoint {
  id: string
  resolvedLat: number
  resolvedLng: number
}

export interface MapCluster<T extends ClusterPoint> {
  id: string
  lat: number
  lng: number
  members: T[]
}

export interface ClusteringResult<T extends ClusterPoint> {
  clusters: MapCluster<T>[]
  singles: T[]
}

export function projectToPixels(
  lat: number,
  lng: number,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * 2 ** zoom
  const x = ((lng + 180) / 360) * scale
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat))
  const sin = Math.sin((clampedLat * Math.PI) / 180)
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
  return { x, y }
}

export function clusterPoints<T extends ClusterPoint>(
  points: T[],
  zoom: number,
  options: { highlightedId?: string | null; cellPx?: number } = {},
): ClusteringResult<T> {
  const radiusPx = options.cellPx ?? CLUSTER_CELL_PX
  if (zoom >= CLUSTER_MAX_ZOOM || points.length < 2) {
    return { clusters: [], singles: [...points] }
  }

  const projected = points.map((point) => ({
    point,
    ...projectToPixels(point.resolvedLat, point.resolvedLng, zoom),
  }))
  const assigned = new Set<string>()
  const clusters: MapCluster<T>[] = []
  const singles: T[] = []

  for (const seed of projected) {
    if (assigned.has(seed.point.id)) continue
    if (seed.point.id === options.highlightedId) {
      assigned.add(seed.point.id)
      singles.push(seed.point)
      continue
    }
    const members = projected.filter(
      (candidate) =>
        !assigned.has(candidate.point.id) &&
        candidate.point.id !== options.highlightedId &&
        Math.hypot(candidate.x - seed.x, candidate.y - seed.y) <= radiusPx,
    )
    for (const member of members) assigned.add(member.point.id)
    if (members.length === 1) {
      singles.push(seed.point)
      continue
    }
    const memberPoints = members.map((m) => m.point)
    clusters.push({
      id: `cluster:${zoom}:${seed.point.id}`,
      lat: memberPoints.reduce((sum, m) => sum + m.resolvedLat, 0) / memberPoints.length,
      lng: memberPoints.reduce((sum, m) => sum + m.resolvedLng, 0) / memberPoints.length,
      members: memberPoints,
    })
  }

  clusters.sort((a, b) => (a.members[0]?.id ?? '').localeCompare(b.members[0]?.id ?? ''))
  const order = new Map(points.map((point, index) => [point.id, index]))
  singles.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  return { clusters, singles }
}
