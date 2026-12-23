/** Shared set-building pieces: trusses, light shafts, haze, particles, crowds and the reflective floor. */
import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import type { Vec3 } from './sculpt'

export type Tick = (time: number, dt: number) => void

export function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true) {
  const element = document.createElement('canvas')
  element.width = w
  element.height = h
  const context = element.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  draw(context)
  const texture = new THREE.CanvasTexture(element)
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export const softDot = () =>
  paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,.42)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })

export const light = (color: THREE.ColorRepresentation, power = 1) => new THREE.Color(color).multiplyScalar(power)

export function neon(color: THREE.ColorRepresentation, power = 4) {
  return new THREE.MeshBasicMaterial({ color: light(color, power) })
}

export function bars(list: [Vec3, Vec3, number][], material: THREE.Material, sides = 6) {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, sides), material, list.length)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const q = new THREE.Quaternion()
  const m = new THREE.Matrix4()
  list.forEach(([from, to, r], i) => {
    a.fromArray(from)
    b.fromArray(to)
    const length = a.distanceTo(b)
    const mid = a.clone().add(b).multiplyScalar(0.5)
    q.setFromUnitVectors(up, b.sub(a).normalize())
    mesh.setMatrixAt(i, m.compose(mid, q, new THREE.Vector3(r, length, r)))
  })
  return mesh
}

/** Box-section lattice truss between two points. */
export function trussBars(from: Vec3, to: Vec3, size = 0.34, r = 0.022): [Vec3, Vec3, number][] {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const dir = b.clone().sub(a)
  const length = dir.length()
  dir.normalize()
  const side = new THREE.Vector3(0, 1, 0).cross(dir)
  if (side.lengthSq() < 0.01) side.set(1, 0, 0)
  side.normalize().multiplyScalar(size / 2)
  const rise = dir.clone().cross(side).normalize().multiplyScalar(size / 2)
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]
  const at = (corner: number, t: number): Vec3 => {
    const [s, h] = corners[corner % 4]
    return a.clone().addScaledVector(dir, t * length).addScaledVector(side, s).addScaledVector(rise, h).toArray() as Vec3
  }
  const list: [Vec3, Vec3, number][] = []
  const cells = Math.max(2, Math.round(length / (size * 1.25)))
  for (let c = 0; c < 4; c++) {
    list.push([at(c, 0), at(c, 1), r])
    for (let i = 0; i < cells; i++) {
      const flip = (i + c) % 2
      list.push([at(c + flip, i / cells), at(c + 1 - flip, (i + 1) / cells), r * 0.55])
    }
  }
  return list
}

/** Additive light cone. The apex sits at the origin and the beam travels along -y. */
export function shaft(length: number, radius: number, color: THREE.ColorRepresentation, power = 0.5) {
  const geometry = new THREE.CylinderGeometry(radius * 0.1, radius, length, 40, 1, true)
  geometry.translate(0, -length / 2, 0)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { tint: { value: new THREE.Color(color) }, power: { value: power } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vT;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vT = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 tint; uniform float power;
      varying vec3 vN; varying vec3 vV; varying float vT;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
        float fall = pow(clamp(vT, 0.0, 1.0), 1.7);
        gl_FragColor = vec4(tint * power * edge * fall, 1.0);
      }`,
  })
  return new THREE.Mesh(geometry, material)
}

export function aim(object: THREE.Object3D, from: Vec3, to: Vec3) {
  object.position.set(...from)
  const dir = new THREE.Vector3(...to).sub(object.position).normalize()
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir)
  return object
}

export function hazeCard(texture: THREE.Texture, color: THREE.ColorRepresentation, opacity: number, w: number, h: number, at: Vec3) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  )
  sprite.scale.set(w, h, 1)
  sprite.position.set(...at)
  return sprite
}

export interface ParticleOptions {
  count: number
  size: Vec3
  centre?: Vec3
  color: THREE.ColorRepresentation
  power?: number
  scale?: number
  velocity?: Vec3
  /** Stretches points into vertical streaks, for rain. */
  streak?: boolean
  random: () => number
}

/** Drifting motes computed entirely in the vertex shader. */
export function particles(o: ParticleOptions) {
  const position = new Float32Array(o.count * 3)
  const seed = new Float32Array(o.count)
  for (let i = 0; i < o.count; i++) {
    for (let k = 0; k < 3; k++) position[i * 3 + k] = o.random() * o.size[k]
    seed[i] = o.random()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 },
      box: { value: new THREE.Vector3(...o.size) },
      centre: { value: new THREE.Vector3(...(o.centre ?? [0, o.size[1] / 2, 0])) },
      velocity: { value: new THREE.Vector3(...(o.velocity ?? [0.04, 0.08, 0.02])) },
      tint: { value: light(o.color, o.power ?? 1.5) },
      scale: { value: o.scale ?? 14 },
    },
    vertexShader: /* glsl */ `
      attribute float seed; uniform float time, scale; uniform vec3 box, centre, velocity; varying float vA;
      void main() {
        vec3 p = position + velocity * time * (0.5 + seed);
        p.x += sin(time * 0.4 + seed * 40.0) * 0.18; p.z += cos(time * 0.33 + seed * 60.0) * 0.18;
        p = mod(p, box) - box * 0.5 + centre;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = (0.35 + 0.65 * sin(time * (0.6 + seed) + seed * 90.0) * 0.5 + 0.3) * smoothstep(1.2, 4.0, -mv.z);
        gl_PointSize = scale * (0.35 + seed) / max(0.4, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 tint; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5; ${o.streak ? 'd.x *= 9.0;' : ''}
        float a = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(tint * a * a * vA, 1.0);
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return { points, tick: (time: number) => void (material.uniforms.time.value = time) }
}

/** Spectators on concentric tiers. The bounce runs on the GPU. */
export function crowd(o: { inner: number; tiers: number; rise: number; depth: number; base: number; spacing: number; tint: string[]; random: () => number; arc?: (angle: number) => boolean; quality: number }) {
  const spots: [number, number, number, number][] = []
  const spacing = o.spacing * (o.quality === 0 ? 1.7 : o.quality === 1 ? 1.25 : 1)
  for (let t = 0; t < o.tiers; t++) {
    const r = o.inner + t * o.depth
    const n = Math.floor((Math.PI * 2 * r) / spacing)
    for (let i = 0; i < n; i++) {
      const a = ((i + o.random() * 0.4) / n) * Math.PI * 2
      if (o.random() < 0.08 || (o.arc && !o.arc(a))) continue
      spots.push([Math.sin(a) * r, o.base + t * o.rise, Math.cos(a) * r, a])
    }
  }
  const profile = [
    [0, 0],
    [0.21, 0.02],
    [0.23, 0.3],
    [0.25, 0.52],
    [0.2, 0.62],
    [0.07, 0.66],
    [0.07, 0.7],
    [0.12, 0.76],
    [0.125, 0.86],
    [0.08, 0.96],
    [0, 0.98],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const geometry = new THREE.LatheGeometry(profile, o.quality === 0 ? 5 : 7)
  geometry.scale(1, 1, 0.72)
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 })
  const time = { value: 0 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crowdTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float crowdTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float crowdSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
        transformed.y += max(0.0, sin(crowdTime * (3.0 + crowdSeed * 3.0) + crowdSeed * 30.0)) * 0.13 * step(0.35, crowdSeed);
        transformed.x += sin(crowdTime * 1.4 + crowdSeed * 20.0) * 0.05 * position.y;`,
      )
  }
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const c = new THREE.Color()
  spots.forEach(([x, y, z, a], i) => {
    const k = 0.92 + o.random() * 0.26
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, a + Math.PI), new THREE.Vector3(k, k, k)))
    mesh.setColorAt(i, c.set(o.tint[Math.floor(o.random() * o.tint.length)]).multiplyScalar(0.1 + o.random() * 0.28))
  })
  mesh.frustumCulled = false
  return { mesh, tick: (t: number) => void (time.value = t) }
}

/** Additive mirror with distance blur, laid just above a lit floor so shadows still read. */
export function wetFloor(radius: number, resolution: number, strength: number, sides = 64) {
  const shader = {
    name: 'WetFloor',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, strength: { value: strength }, radius: { value: radius } },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP;
      void main() { vUv = textureMatrix * vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform vec3 color; uniform float strength, radius; varying vec4 vUv; varying vec2 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main() {
        vec2 uv = vUv.xy / vUv.w;
        float grain = hash(floor(vP * 260.0));
        float spread = 0.0028 + 0.0022 * grain;
        vec3 sum = vec3(0.0);
        for (int i = -2; i <= 2; i++) for (int j = -1; j <= 1; j++)
          sum += min(texture2D(tDiffuse, uv + vec2(float(j) * 0.6, float(i)) * spread).rgb, vec3(3.0));
        float fade = 1.0 - smoothstep(radius * 0.55, radius, length(vP));
        gl_FragColor = vec4(sum / 15.0 * color * strength * fade * (0.8 + 0.2 * grain), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }
  const mirror = new Reflector(new THREE.CircleGeometry(radius, sides), { textureWidth: resolution, textureHeight: resolution, color: 0xffffff, shader, multisample: 0, clipBias: 0.002 })
  const material = mirror.material as THREE.ShaderMaterial
  material.transparent = true
  material.blending = THREE.AdditiveBlending
  material.depthWrite = false
  mirror.rotation.x = -Math.PI / 2
  mirror.renderOrder = 2
  return mirror
}

/** Soft occlusion under a fighter. */
export function contactShadow(texture: THREE.Texture) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshBasicMaterial({ map: texture, color: 0x000000, transparent: true, opacity: 0.78, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.006
  mesh.renderOrder = 1
  return mesh
}

/** Dark studio with strip lights. Prefiltered, it gives the armour its long highlights. */
export function studioScene(left: THREE.ColorRepresentation, right: THREE.ColorRepresentation, top: THREE.ColorRepresentation, power = 1) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#05070b')
  const panel = (w: number, h: number, at: Vec3, color: THREE.ColorRepresentation, k: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: light(color, k * power), side: THREE.DoubleSide }))
    mesh.position.set(...at)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  panel(5, 2.2, [0, 7, 2.5], top, 7)
  panel(1.1, 7, [-5.5, 1.5, 4.5], '#ffffff', 3.4)
  panel(0.6, 6, [4.8, 1.4, 5.2], '#ffe9d2', 2.6)
  panel(1.4, 8, [-7, 1, -3], left, 9)
  panel(1.4, 8, [7, 1, -3], right, 9)
  panel(8, 0.5, [0, 3.2, -7], '#ffffff', 2)
  panel(14, 14, [0, -6, 0], '#0d1118', 1)
  return scene
}
