/**
 * Small hard-surface modelling kit. Body volumes are lofted "forms"; armour is cut from those forms as
 * curved plates with real thickness, chamfered rims and engraved panel lines.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

export type Vec3 = [number, number, number]
/** [y, half width, front depth, back depth, centre z] */
export type Ring = [number, number, number, number, number?]
/** Angle 0 is the front (+z) and grows towards +x. v runs bottom to top. */
export type Form = (theta: number, v: number, out: THREE.Vector3) => THREE.Vector3

const lerp = THREE.MathUtils.lerp

export function form(rings: Ring[], exponent = 2.4): Form {
  const first = rings[0]
  const last = rings[rings.length - 1]
  const value = (i: number, k: number) => rings[i][k] ?? 0
  const slope = (i: number, k: number) => {
    const a = Math.max(0, i - 1)
    const b = Math.min(rings.length - 1, i + 1)
    return (value(b, k) - value(a, k)) / (rings[b][0] - rings[a][0])
  }
  const at = (y: number, k: number) => {
    let i = 0
    while (i < rings.length - 2 && y > rings[i + 1][0]) i++
    const h = rings[i + 1][0] - rings[i][0]
    const t = (y - rings[i][0]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (
      (2 * t3 - 3 * t2 + 1) * value(i, k) +
      (t3 - 2 * t2 + t) * h * slope(i, k) +
      (3 * t2 - 2 * t3) * value(i + 1, k) +
      (t3 - t2) * h * slope(i + 1, k)
    )
  }
  const power = 2 / exponent
  return (theta, v, out) => {
    const y = lerp(first[0], last[0], v)
    const s = Math.sin(theta)
    const c = Math.cos(theta)
    return out.set(
      Math.sign(s) * Math.pow(Math.abs(s), power) * at(y, 1),
      y,
      Math.sign(c) * Math.pow(Math.abs(c), power) * at(y, c >= 0 ? 2 : 3) + at(y, 4),
    )
  }
}

export interface PlateOptions {
  a: [number, number]
  v: [number, number]
  thick?: number
  bevel?: number
  /** Gap between the form and the underside of the plate. */
  lift?: number
  bottom?: (u: number) => number
  top?: (u: number) => number
  start?: (v: number) => number
  end?: (v: number) => number
  groovesU?: number[]
  groovesV?: number[]
  bulge?: (u: number, v: number) => number
  segU?: number
  segV?: number
  /** Decals keep 0..1 coordinates and have no side walls. */
  decal?: boolean
}

interface Line {
  p: number
  h: number
  shade: number
}

function gridLines(segments: number, edge: number, grooves: number[], decal: boolean): Line[] {
  const lines: Line[] = []
  for (let i = 0; i <= segments; i++) {
    const p = lerp(decal ? 0 : edge, decal ? 1 : 1 - edge, i / segments)
    if (!grooves.some((g) => Math.abs(g - p) < edge * 1.4)) lines.push({ p, h: 1, shade: 1 })
  }
  for (const g of grooves) {
    const w = edge * 0.6
    lines.push(
      { p: g - w, h: 1, shade: 1.12 },
      { p: g - w * 0.45, h: 0.35, shade: 0.12 },
      { p: g + w * 0.45, h: 0.35, shade: 0.12 },
      { p: g + w, h: 1, shade: 1.12 },
    )
  }
  lines.sort((x, y) => x.p - y.p)
  if (decal) return lines
  return [
    { p: 0, h: -0.6, shade: 0.2 },
    { p: 0, h: 0.5, shade: 1.25 },
    ...lines,
    { p: 1, h: 0.5, shade: 1.25 },
    { p: 1, h: -0.6, shade: 0.2 },
  ]
}

export function plate(surface: Form, o: PlateOptions): THREE.BufferGeometry {
  const thick = o.thick ?? 0.016
  const bevel = o.bevel ?? 0.007
  const lift = o.lift ?? 0.004
  const decal = o.decal ?? false
  const point = (u: number, v: number, out: THREE.Vector3) => {
    const vv = lerp(o.v[0] + (o.bottom?.(u) ?? 0), o.v[1] + (o.top?.(u) ?? 0), v)
    const uu = lerp(o.a[0] + (o.start?.(v) ?? 0), o.a[1] + (o.end?.(v) ?? 0), u)
    return surface(uu, THREE.MathUtils.clamp(vv, 0, 1), out)
  }
  const p = new THREE.Vector3()
  const q = new THREE.Vector3()
  const du = new THREE.Vector3()
  const dv = new THREE.Vector3()
  let width = 0
  let height = 0
  for (let i = 0; i < 8; i++) {
    width += point(i / 8, 0.5, p).distanceTo(point((i + 1) / 8, 0.5, q))
    height += point(0.5, i / 8, p).distanceTo(point(0.5, (i + 1) / 8, q))
  }
  const us = gridLines(o.segU ?? 10, Math.min(0.2, bevel / width), o.groovesU ?? [], decal)
  const vs = gridLines(o.segV ?? 8, Math.min(0.2, bevel / height), o.groovesV ?? [], decal)
  const position: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const index: number[] = []
  const e = 0.004
  for (const lv of vs) {
    for (const lu of us) {
      const u0 = Math.max(0, lu.p - e)
      const u1 = Math.min(1, lu.p + e)
      const v0 = Math.max(0, lv.p - e)
      const v1 = Math.min(1, lv.p + e)
      du.copy(point(u1, lv.p, q)).sub(point(u0, lv.p, p))
      dv.copy(point(lu.p, v1, q)).sub(point(lu.p, v0, p))
      du.cross(dv).normalize()
      point(lu.p, lv.p, p)
      const h = lift + thick * Math.min(lu.h, lv.h) + (o.bulge?.(lu.p, lv.p) ?? 0)
      p.addScaledVector(du, h)
      position.push(p.x, p.y, p.z)
      uv.push(decal ? lu.p : lu.p * width * 3, decal ? lv.p : lv.p * height * 3)
      const shade = Math.min(lu.shade, lv.shade) < 1 ? Math.min(lu.shade, lv.shade) : Math.max(lu.shade, lv.shade)
      color.push(shade, shade, shade)
    }
  }
  const n = us.length
  for (let j = 0; j < vs.length - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i
      index.push(a, a + 1, a + n + 1, a, a + n + 1, a + n)
    }
  }
  return finish(position, uv, color, index)
}

/** Closed volume of a form, used for the graphite under-body. */
export function solid(surface: Form, shade = 1, segU = 28, segV = 12): THREE.BufferGeometry {
  const position: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const index: number[] = []
  const p = new THREE.Vector3()
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      surface((i / segU) * Math.PI * 2, j / segV, p)
      position.push(p.x, p.y, p.z)
      uv.push((i / segU) * 3, (j / segV) * 2)
      color.push(shade, shade, shade)
    }
  }
  const n = segU + 1
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * n + i
      index.push(a, a + 1, a + n + 1, a, a + n + 1, a + n)
    }
  }
  for (const j of [0, segV]) {
    const y = position[j * n * 3 + 1]
    const centre = position.length / 3
    position.push(0, y, (position[j * n * 3 + 2] + position[(j * n + segU / 2) * 3 + 2]) / 2)
    uv.push(0.5, 0.5)
    color.push(shade, shade, shade)
    for (let i = 0; i < segU; i++) {
      const a = j * n + i
      if (j === 0) index.push(centre, a + 1, a)
      else index.push(centre, a, a + 1)
    }
  }
  return finish(position, uv, color, index)
}

function finish(position: number[], uv: number[], color: number[], index: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  const creased = toCreasedNormals(geometry, 0.62)
  if (creased !== geometry) geometry.dispose()
  return creased
}

export function block(w: number, h: number, d: number, r = 0.008, segments = 2) {
  return new RoundedBoxGeometry(w, h, d, segments, r)
}

/** Cylinder with chamfered rims. axis is the direction of its length. */
export function drum(radius: number, length: number, axis: 'x' | 'y' | 'z' = 'x', chamfer = 0.008, sides = 28) {
  const h = length / 2
  const profile = [
    new THREE.Vector2(0, -h),
    new THREE.Vector2(radius - chamfer, -h),
    new THREE.Vector2(radius, -h + chamfer),
    new THREE.Vector2(radius, h - chamfer),
    new THREE.Vector2(radius - chamfer, h),
    new THREE.Vector2(0, h),
  ]
  const lathe = new THREE.LatheGeometry(profile, sides)
  const g = toCreasedNormals(lathe, 0.6)
  if (g !== lathe) lathe.dispose()
  if (axis === 'x') g.rotateZ(Math.PI / 2)
  if (axis === 'z') g.rotateX(Math.PI / 2)
  return g
}

export function ringGeo(radius: number, tube: number, axis: 'x' | 'y' | 'z' = 'y', sides = 32) {
  const g = new THREE.TorusGeometry(radius, tube, 8, sides)
  if (axis === 'x') g.rotateY(Math.PI / 2)
  if (axis === 'y') g.rotateX(Math.PI / 2)
  return g
}

/** Bevelled extrusion of an outline, centred on z. */
export function cut(points: [number, number][], depth: number, bevel = 0.006) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 6,
  })
  g.translate(0, 0, -depth / 2 + bevel)
  return g
}

export function rod(a: Vec3, b: Vec3, radius: number, sides = 12) {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const g = new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), sides)
  const dir = to.clone().sub(from).normalize()
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return g
}

export function cable(points: Vec3[], radius: number) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  return new THREE.TubeGeometry(curve, 18, radius, 8)
}

export type MaterialKey = 'armor' | 'dark' | 'ivory' | 'steel' | 'black' | 'glow' | 'number' | 'nameplate'
export type PartGeometry = Partial<Record<MaterialKey, THREE.BufferGeometry>>

/** Collects the pieces that move with one joint and merges them by material. */
export class Part {
  private pieces = new Map<MaterialKey, THREE.BufferGeometry[]>()

  add(key: MaterialKey, source: THREE.BufferGeometry, at?: Vec3, turn?: Vec3, shade = 1): this {
    const g = source.index ? source.toNonIndexed() : source
    if (g !== source) source.dispose()
    if (turn) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)))
    if (at) g.translate(...at)
    if (!g.getAttribute('color')) {
      const data = new Float32Array(g.getAttribute('position').count * 3).fill(shade)
      g.setAttribute('color', new THREE.BufferAttribute(data, 3))
    }
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
    }
    g.clearGroups()
    const list = this.pieces.get(key)
    if (list) list.push(g)
    else this.pieces.set(key, [g])
    return this
  }

  build(mirror = false): PartGeometry {
    const result: PartGeometry = {}
    for (const [key, list] of this.pieces) {
      const merged = mergeGeometries(list)
      if (!merged) throw new Error(`Could not merge robot part: ${key}`)
      list.forEach((g) => g.dispose())
      if (mirror) mirrorX(merged, key === 'number' || key === 'nameplate')
      merged.computeBoundingSphere()
      result[key] = merged
    }
    return result
  }
}

function mirrorX(g: THREE.BufferGeometry, keepText: boolean) {
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const attribute = g.getAttribute(name) as THREE.BufferAttribute
    const size = attribute.itemSize
    const array = attribute.array
    for (let i = 0; i < attribute.count; i++) {
      if (name === 'position' || name === 'normal') array[i * size] *= -1
      if (name === 'uv' && keepText) array[i * size] = 1 - array[i * size]
    }
    // Swap two corners of each triangle so the faces still point outwards.
    for (let t = 0; t < attribute.count; t += 3) {
      for (let k = 0; k < size; k++) {
        const b = (t + 1) * size + k
        const c = (t + 2) * size + k
        const keep = array[b]
        array[b] = array[c]
        array[c] = keep
      }
    }
  }
}

/** Releases every geometry, material and texture under a node exactly once. */
export function disposeTree(root: THREE.Object3D) {
  const seen = new Set<{ dispose(): void }>()
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.geometry) seen.add(mesh.geometry)
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const material of materials) {
      seen.add(material)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) seen.add(value)
      if (material instanceof THREE.ShaderMaterial) {
        for (const u of Object.values(material.uniforms)) if (u.value instanceof THREE.Texture) seen.add(u.value)
      }
    }
    if (node instanceof THREE.InstancedMesh || node instanceof THREE.Light) seen.add(node)
  })
  seen.forEach((item) => item.dispose())
  root.removeFromParent()
}
