import * as THREE from 'three'
import type { Vec3 } from './sculpt'
import { aim, bars, crowd, hazeCard, light, neon, paint, particles, seeded, shaft, softDot, studioScene, trussBars, wetFloor, type Tick } from './stage'

export interface Environment {
  group: THREE.Group
  tick: Tick
  /** Called with the camera each frame, so the cage never hides the fight. */
  look?: (camera: THREE.Camera) => void
  studio: THREE.Scene
  background: THREE.Color
  fog: [near: number, far: number]
  exposure: number
}

export const BACKDROP = '#080a0e'
export const ARENA_COUNT = 7
/** Opening orbit angle of the hero camera. The set is turned to face it. */
export const HERO_ANGLE = 0.34
const FLOOR = -1.15
const APOTHEM = 5.5
const CORNER = APOTHEM / Math.cos(Math.PI / 8)

function spot(group: THREE.Group, color: THREE.ColorRepresentation, intensity: number, from: Vec3, to: Vec3, angle: number, penumbra = 0.7, shadow = 0) {
  const lamp = new THREE.SpotLight(color, intensity, 0, angle, penumbra, 1.4)
  lamp.position.set(...from)
  lamp.target.position.set(...to)
  if (shadow) {
    lamp.castShadow = true
    lamp.shadow.mapSize.set(shadow, shadow)
    lamp.shadow.camera.near = 1
    lamp.shadow.camera.far = 24
    lamp.shadow.radius = 5
    lamp.shadow.bias = -0.0004
    lamp.shadow.normalBias = 0.018
  }
  group.add(lamp, lamp.target)
  return lamp
}

const steel = (color = '#20252d', roughness = 0.45) => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness })

function box(group: THREE.Group, size: Vec3, at: Vec3, material: THREE.Material, turn?: Vec3) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.position.set(...at)
  if (turn) mesh.rotation.set(...turn)
  group.add(mesh)
  return mesh
}

/* ---------------------------------------------------------- hero stage */

export function heroStage(quality: number): Environment {
  const group = new THREE.Group()
  group.rotation.y = HERO_ANGLE
  const ticks: Tick[] = []
  const random = seeded(7)
  const cyan = '#19c8ff'
  const red = '#ff1f2f'

  spot(group, '#fff1e2', 30, [-1.9, 4.3, 4.6], [0, 1.1, 0], 0.42, 0.8, quality > 1 ? 2048 : 1024)
  spot(group, cyan, 62, [-3.4, 2.7, -2.7], [0, 1.25, 0], 0.5, 0.6)
  spot(group, red, 66, [3.3, 2.5, -2.6], [0, 1.2, 0], 0.5, 0.6)
  spot(group, '#bcd4ff', 7, [3.6, 1.7, 3.8], [0, 1.0, 0], 0.5, 0.9)
  spot(group, '#ffffff', 20, [0, 5.4, -1.8], [0, 1.4, 0], 0.4, 0.8)
  group.add(new THREE.HemisphereLight('#5a7da8', '#160a0d', 0.16))

  const plates = paint(1024, 1024, (c) => {
    c.fillStyle = '#14181f'
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${random() > 0.5 ? '130,150,180' : '0,0,0'},${random() * 0.07})`
      c.fillRect(random() * 1024, random() * 1024, 2 + random() * 60, 1 + random() * 2)
    }
    c.strokeStyle = '#05070a'
    c.lineWidth = 5
    for (let r = 130; r < 512; r += 96) {
      c.beginPath()
      c.arc(512, 512, r, 0, Math.PI * 2)
      c.stroke()
    }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      c.beginPath()
      c.moveTo(512 + Math.cos(a) * 130, 512 + Math.sin(a) * 130)
      c.lineTo(512 + Math.cos(a) * 512, 512 + Math.sin(a) * 512)
      c.stroke()
    }
  })
  const floorMaterial = new THREE.MeshStandardMaterial({ map: plates, metalness: 0.6, roughness: 0.42, envMapIntensity: 0.35 })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 96), floorMaterial)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  group.add(floor)
  if (quality > 0) {
    const mirror = wetFloor(6, quality > 1 ? 1024 : 512, 0.5)
    mirror.position.y = 0.004
    group.add(mirror)
  }
  // Concentric LED inlays, split cyan and red like the corners of a fight.
  const arc = (r: number, width: number, start: number, length: number, color: string, power: number) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(r, r + width, 96, 1, start, length), neon(color, power))
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.012
    mesh.renderOrder = 3
    group.add(mesh)
    return mesh
  }
  arc(0.98, 0.014, Math.PI * 0.55, Math.PI * 0.9, cyan, 1.5)
  arc(0.98, 0.014, -Math.PI * 0.45, Math.PI * 0.9, red, 1.5)
  arc(1.75, 0.03, Math.PI * 0.6, Math.PI * 0.8, cyan, 1.3)
  arc(1.75, 0.03, -Math.PI * 0.4, Math.PI * 0.8, red, 1.3)
  for (let i = 0; i < 36; i++) arc(1.32, 0.09, (i / 36) * Math.PI * 2, 0.045, '#9fb6d6', 0.5)

  // Presentation gate behind the fighter: segmented ring, louvred wall and light blades.
  const gate = new THREE.Group()
  gate.position.set(0, 1.45, -3.1)
  group.add(gate)
  const dark = steel('#1b2029', 0.38)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12
    const segment = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.12, 6, 10, Math.PI / 6 - 0.05), dark)
    segment.rotation.z = a
    gate.add(segment)
    const edge = new THREE.Mesh(new THREE.TorusGeometry(1.57, 0.012, 6, 14, Math.PI / 6 - 0.09), neon(Math.cos(a + 0.26) < 0 ? cyan : red, 1.1))
    edge.rotation.z = a + 0.02
    edge.position.z = 0.1
    gate.add(edge)
  }
  const wall = steel('#10141b', 0.5)
  for (let i = -9; i <= 9; i++) {
    const x = i * 0.46
    box(group, [0.36, 5.4, 0.16], [x, 2.3, -4.1 + Math.abs(i) * 0.09], wall, [0, -i * 0.055, 0])
    if (Math.abs(i) > 2 && i % 2 === 0) box(group, [0.018, 3.4 - Math.abs(i) * 0.16, 0.02], [x + 0.23, 2.1, -3.95 + Math.abs(i) * 0.09], neon(i < 0 ? cyan : red, 1.1))
  }
  // Low wall washers lift the set out of black without touching the fighter.
  spot(group, cyan, 9, [-2.6, 0.15, -2.2], [-1.7, 2, -4], 0.95, 1)
  spot(group, red, 11, [2.6, 0.15, -2.2], [1.7, 2, -4], 0.95, 1)
  // Overhead truss rig.
  const rig = [
    ...trussBars([-4.4, 2.46, -1.9], [4.4, 2.46, -1.9]),
    ...trussBars([-2.05, -0.1, -2.3], [-2.05, 3.6, -2.3], 0.28),
    ...trussBars([2.05, -0.1, -2.3], [2.05, 3.6, -2.3], 0.28),
    ...trussBars([-3.6, 4.0, 0.4], [3.6, 4.0, 0.4]),
  ]
  group.add(bars(rig, steel('#59626f', 0.35)))
  const lens = neon('#dfeaff', 1.8)
  const housing = steel('#0d1015', 0.5)
  const beams: [THREE.Mesh, number, number][] = []
  for (let i = 0; i < 8; i++) {
    const x = -2.45 + (i * 4.9) / 7
    const color = i < 3 ? cyan : i > 4 ? red : '#dfeaff'
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.24, 18), housing)
    can.position.set(x, 2.2, -1.86)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 12), i < 3 || i > 4 ? neon(color, 2.4) : lens)
    bulb.position.set(x, 2.14, -1.74)
    group.add(can, bulb)
    const beam = shaft(5, 0.62, color, 0.085)
    aim(beam, [x, 2.15, -1.86], [x * 0.35, 0, -1.4])
    group.add(beam)
    beams.push([beam, x, i])
  }
  ticks.push((t) => {
    for (const [beam, x, i] of beams) aim(beam, [x, 2.15, -1.86], [x * 0.35 + Math.sin(t * 0.35 + i * 1.3) * 0.75, 0, -1.4 + Math.cos(t * 0.27 + i) * 0.5])
  })
  // Fine laser lines cross behind the shoulders.
  const lasers = bars(
    Array.from({ length: 10 }, (_, i) => {
      const s = i % 2 ? 1 : -1
      const k = Math.floor(i / 2)
      return [[s * 4.4, 0.3 + k * 0.16, -2.6], [-s * (0.6 + k * 0.7), 3.4, -2.9], 0.0035] as [Vec3, Vec3, number]
    }),
    new THREE.MeshBasicMaterial({ color: light('#ff3040', 1.5), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    4,
  )
  group.add(lasers)
  // Haze and the bokeh of a full stadium.
  const dot = softDot()
  group.add(
    hazeCard(dot, cyan, 0.05, 5, 5, [-1.9, 1.5, -2.2]),
    hazeCard(dot, red, 0.055, 5, 5, [1.9, 1.4, -2.2]),
    hazeCard(dot, '#7f9cc4', 0.03, 6, 1.8, [0, 0.35, -1.3]),
  )
  const drift = [hazeCard(dot, '#5f86b8', 0.03, 5, 1.2, [-1, 0.3, 0.9]), hazeCard(dot, '#a8434d', 0.03, 5, 1.2, [1.2, 0.35, 0.7])]
  group.add(...drift)
  ticks.push((t) => drift.forEach((s, i) => (s.position.x = Math.sin(t * 0.12 + i * 2.4) * 1.1)))
  const dust = particles({ count: quality ? 420 : 160, size: [7, 4.2, 6], color: '#a9d2ff', power: 0.9, scale: 11, random })
  const sparks = particles({ count: quality ? 70 : 30, size: [5, 3.4, 3], centre: [0, 1.6, -0.6], color: '#ff5a35', power: 3.4, scale: 9, velocity: [0.05, 0.32, 0.04], random })
  group.add(dust.points, sparks.points)
  ticks.push(dust.tick, sparks.tick)
  return {
    group,
    tick: (t, dt) => ticks.forEach((f) => f(t, dt)),
    studio: studioScene('#14b8ff', '#ff2030', '#fff6ea', 0.8),
    background: new THREE.Color(BACKDROP),
    fog: [5, 13],
    exposure: 1.02,
  }
}

/* ------------------------------------------------------------- octagon */

interface CageStyle {
  canvas: string
  ink: string
  trim: string
  led: [string, string]
  apron: string
}

function octagon(style: CageStyle, quality: number) {
  const group = new THREE.Group()
  const random = seeded(21)
  const mat = paint(quality > 0 ? 2048 : 1024, quality > 0 ? 2048 : 1024, (c) => {
    const w = c.canvas.width
    c.scale(w / 1000, w / 1000)
    c.fillStyle = style.canvas
    c.fillRect(0, 0, 1000, 1000)
    const glow = c.createRadialGradient(500, 500, 40, 500, 500, 500)
    glow.addColorStop(0, 'rgba(255,255,255,.12)')
    glow.addColorStop(1, 'rgba(0,0,0,.4)')
    c.fillStyle = glow
    c.fillRect(0, 0, 1000, 1000)
    const oct = (r: number) => {
      c.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4
        c.lineTo(500 + Math.cos(a) * r, 500 + Math.sin(a) * r)
      }
      c.closePath()
    }
    c.lineWidth = 9
    c.strokeStyle = style.trim
    oct(440)
    c.stroke()
    c.lineWidth = 2.5
    c.strokeStyle = style.ink
    oct(424)
    c.stroke()
    c.globalAlpha = 0.9
    c.lineWidth = 4
    oct(150)
    c.stroke()
    c.lineWidth = 1.5
    oct(138)
    c.stroke()
    // Corner blocks for red and blue.
    for (const [a, color] of [
      [Math.PI, '#c81e2c'],
      [0, '#1b62d8'],
    ] as const) {
      c.save()
      c.translate(500, 500)
      c.rotate(a)
      c.fillStyle = color
      c.beginPath()
      c.moveTo(330, -70)
      c.lineTo(404, -96)
      c.lineTo(404, 96)
      c.lineTo(330, 70)
      c.closePath()
      c.fill()
      c.restore()
    }
    c.fillStyle = style.ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'italic 900 104px "Barlow Condensed", "Arial Narrow", sans-serif'
    c.fillText('AGENT', 500, 458)
    c.fillStyle = style.trim
    c.fillText('FIGHT', 500, 548)
    c.globalAlpha = 0.5
    c.fillStyle = style.ink
    c.font = '700 26px "Barlow Condensed", "Arial Narrow", sans-serif'
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate(500, 500)
      c.rotate((i * Math.PI) / 4 + Math.PI / 2)
      c.fillText('AUTONOMOUS COMBAT LEAGUE', 0, 392)
      c.restore()
    }
    // Scuffs keep the canvas from looking printed yesterday.
    c.globalAlpha = 1
    for (let i = 0; i < 420; i++) {
      c.strokeStyle = `rgba(${random() > 0.45 ? '255,255,255' : '0,0,0'},${random() * 0.07})`
      c.lineWidth = 1 + random() * 5
      const x = 500 + (random() - 0.5) * 760
      const y = 500 + (random() - 0.5) * 760
      const a = random() * 6.3
      c.beginPath()
      c.arc(x, y, 10 + random() * 60, a, a + 0.3 + random())
      c.stroke()
    }
  })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(CORNER, 8, Math.PI / 8), new THREE.MeshStandardMaterial({ map: mat, roughness: 0.62, metalness: 0.08, envMapIntensity: 0.4 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  group.add(floor)
  if (quality > 1) {
    const mirror = wetFloor(CORNER, 512, 0.06, 8)
    mirror.rotation.z = Math.PI / 8
    mirror.position.y = 0.004
    group.add(mirror)
  }
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(CORNER + 0.75, CORNER + 0.95, -FLOOR - 0.03, 8, 1, false, Math.PI / 8), steel(style.apron, 0.55))
  apron.position.y = FLOOR / 2 - 0.02
  apron.receiveShadow = true
  group.add(apron)

  const mesh = paint(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256)
    c.strokeStyle = '#fff'
    c.lineWidth = 9
    for (let i = -256; i <= 512; i += 64) {
      c.beginPath()
      c.moveTo(i, 0)
      c.lineTo(i + 256, 256)
      c.moveTo(i + 256, 0)
      c.lineTo(i, 256)
      c.stroke()
    }
  })
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping
  mesh.repeat.set(11, 4.6)
  const side = 2 * APOTHEM * Math.tan(Math.PI / 8)
  const height = 1.75
  const pad = new THREE.MeshStandardMaterial({ color: '#15181e', roughness: 0.5, metalness: 0.15 })
  const walls: { material: THREE.MeshStandardMaterial; rail: THREE.Mesh; normal: THREE.Vector3; rest: number }[] = []
  const posts: { material: THREE.MeshStandardMaterial; cap: THREE.Mesh; normal: THREE.Vector3 }[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const nx = Math.sin(a)
    const nz = Math.cos(a)
    const material = new THREE.MeshStandardMaterial({ map: mesh, color: '#8893a3', metalness: 0.6, roughness: 0.4, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(side - 0.2, height), material)
    wall.position.set(nx * APOTHEM, height / 2, nz * APOTHEM)
    wall.rotation.y = a
    wall.renderOrder = 4
    group.add(wall)
    const railMaterial = pad.clone()
    railMaterial.transparent = true
    const rail = box(group, [side, 0.1, 0.13], [nx * APOTHEM, height, nz * APOTHEM], railMaterial, [0, a, 0])
    walls.push({ material, rail, normal: new THREE.Vector3(nx, 0, nz), rest: 0.42 })
    box(group, [side + 0.05, 0.035, 0.06], [nx * (APOTHEM + 0.03), 0.03, nz * (APOTHEM + 0.03)], neon(i > 0 && i < 4 ? style.led[1] : i > 4 ? style.led[0] : '#ffffff', i % 4 === 0 ? 0.9 : 2.2), [0, a, 0])
    box(group, [side + 0.6, 0.05, 0.03], [nx * (APOTHEM + 0.86), -0.32, nz * (APOTHEM + 0.86)], neon(i > 0 && i < 4 ? style.led[1] : i > 4 ? style.led[0] : '#ffffff', 1.3), [0, a, 0])
    const pa = a + Math.PI / 8
    const postMaterial = pad.clone()
    postMaterial.transparent = true
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, height + 0.1, 14), postMaterial)
    post.position.set(Math.sin(pa) * CORNER, height / 2, Math.cos(pa) * CORNER)
    post.castShadow = true
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.05, 14), neon(Math.sin(pa) > 0 ? style.led[1] : style.led[0], 2))
    cap.position.set(post.position.x, height + 0.08, post.position.z)
    group.add(post, cap)
    posts.push({ material: postMaterial, cap, normal: new THREE.Vector3(Math.sin(pa), 0, Math.cos(pa)) })
  }
  const look = (camera: THREE.Camera) => {
    for (const w of walls) {
      // Panels between the lens and the fight fade away.
      const outside = camera.position.dot(w.normal) - APOTHEM
      const near = THREE.MathUtils.smoothstep(outside, -1.6, 0.2)
      w.material.opacity = w.rest * (1 - near * 0.93)
      ;(w.rail.material as THREE.MeshStandardMaterial).opacity = 1 - near * 0.8
    }
    for (const p of posts) {
      const near = THREE.MathUtils.smoothstep(camera.position.dot(p.normal) - CORNER, -2.6, -0.6)
      p.material.opacity = 1 - near * 0.88
      p.cap.visible = near < 0.5
    }
  }
  return { group, look }
}

/* -------------------------------------------------------------- arenas */

interface Look {
  cage: CageStyle
  key: string
  rims: [string, string]
  sky: string
  ground: string
  background: string
  fog: [number, number]
  exposure: number
  power?: number
}

const LOOKS: Look[] = [
  // Genesis Arena
  { cage: { canvas: '#262b33', ink: '#e8edf5', trim: '#e02b38', led: ['#ff2436', '#1f8dff'], apron: '#171b22' }, key: '#fff4e6', rims: ['#2ab4ff', '#ff3340'], sky: '#6f8fbf', ground: '#1a1216', background: '#070a10', fog: [16, 46], exposure: 1 },
  // Neon District
  { cage: { canvas: '#241f36', ink: '#bdf6ff', trim: '#ff2f9e', led: ['#ff2f9e', '#19e3ff'], apron: '#120f1d' }, key: '#dbe2ff', rims: ['#19e3ff', '#ff2f9e'], sky: '#8a5bd0', ground: '#1b0d2b', background: '#0d0820', fog: [20, 95], exposure: 1.02 },
  // The Foundry
  { cage: { canvas: '#2b2521', ink: '#ffdcae', trim: '#ff7a1a', led: ['#ff5a10', '#ffb31a'], apron: '#1d1613' }, key: '#ffe0bd', rims: ['#ffab4d', '#ff4a12'], sky: '#8a5a3a', ground: '#4a1c08', background: '#210b04', fog: [12, 58], exposure: 1 },
  // Zero Gravity
  { cage: { canvas: '#5b6674', ink: '#eef4ff', trim: '#4aa3ff', led: ['#ff4b55', '#4bb8ff'], apron: '#59636f' }, key: '#ffffff', rims: ['#9fd0ff', '#ffc08a'], sky: '#8fa8d0', ground: '#28344a', background: '#02040a', fog: [80, 400], exposure: 0.86 },
  // Underground
  { cage: { canvas: '#2b2a25', ink: '#e9e2c4', trim: '#c9b22a', led: ['#ff3b30', '#b7e23a'], apron: '#1c1b17' }, key: '#ffe7b0', rims: ['#d3d06a', '#ff6a3a'], sky: '#6f7350', ground: '#1b1a10', background: '#0a0b07', fog: [9, 27], exposure: 1.05 },
  // Digital Core
  { cage: { canvas: '#0b1722', ink: '#7ff6ff', trim: '#8f5bff', led: ['#8f5bff', '#19f0ff'], apron: '#071018' }, key: '#d8f6ff', rims: ['#19f0ff', '#9a5bff'], sky: '#2f7fa8', ground: '#12082a', background: '#030a14', fog: [18, 62], exposure: 1.02 },
  // Colosseum X
  { cage: { canvas: '#46392a', ink: '#fff0cf', trim: '#a51e22', led: ['#ff3a2a', '#ffc04a'], apron: '#4a3b2a' }, key: '#ffe6bd', rims: ['#ffb45a', '#7fa4ff'], sky: '#a8895f', ground: '#3a2614', background: '#120d12', fog: [22, 78], exposure: 1 },
]

type Builder = (g: THREE.Group, ticks: Tick[], quality: number, look: Look) => void

function lightGrid(g: THREE.Group, ticks: Tick[], look: Look, y: number, span: number) {
  const rig = [
    ...trussBars([-span, y, -span], [span, y, -span], 0.5, 0.035),
    ...trussBars([-span, y, span], [span, y, span], 0.5, 0.035),
    ...trussBars([-span, y, -span], [-span, y, span], 0.5, 0.035),
    ...trussBars([span, y, -span], [span, y, span], 0.5, 0.035),
  ]
  g.add(bars(rig, steel('#4a525e', 0.4)))
  const bulb = neon(look.key, 5)
  const beams: [THREE.Mesh, number][] = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const x = Math.sin(a) * span
    const z = Math.cos(a) * span
    const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), bulb)
    lampHead.position.set(x, y - 0.35, z)
    g.add(lampHead)
    const beam = shaft(y + 1.5, 1.5, i % 3 === 0 ? look.key : look.rims[i % 2], i % 3 === 0 ? 0.045 : 0.075)
    aim(beam, [x, y - 0.35, z], [x * 0.2, 0, z * 0.2])
    g.add(beam)
    beams.push([beam, a])
  }
  ticks.push((t) => {
    for (const [beam, a] of beams) {
      const p = beam.position
      aim(beam, [p.x, p.y, p.z], [p.x * 0.3 + Math.sin(t * 0.4 + a * 3) * 2.2, 0, p.z * 0.3 + Math.cos(t * 0.33 + a * 2) * 2.2])
    }
  })
}

function addCrowd(g: THREE.Group, ticks: Tick[], options: Parameters<typeof crowd>[0]) {
  const c = crowd(options)
  g.add(c.mesh)
  ticks.push(c.tick)
}

function groundDisc(g: THREE.Group, radius: number, color: string, roughness = 0.6, metalness = 0.4) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshStandardMaterial({ color, roughness, metalness }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = FLOOR
  mesh.receiveShadow = true
  g.add(mesh)
}

function tiers(g: THREE.Group, inner: number, count: number, rise: number, depth: number, base: number, color: string, strip?: THREE.Material) {
  const profile: THREE.Vector2[] = [new THREE.Vector2(inner - depth / 2, FLOOR)]
  for (let i = 0; i < count; i++) {
    const r = inner - depth / 2 + i * depth
    profile.push(new THREE.Vector2(r, base + i * rise), new THREE.Vector2(r + depth, base + i * rise))
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 64).toNonIndexed(), new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, flatShading: true })))
  if (!strip) return
  for (let i = 0; i < count; i += 4) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(inner - depth / 2 + i * depth, 0.022, 5, 96), strip)
    ring.rotation.x = Math.PI / 2
    ring.position.y = base + i * rise - 0.03
    g.add(ring)
  }
}

const screenTexture = (ink: string, back: string) =>
  paint(512, 256, (c) => {
    c.fillStyle = back
    c.fillRect(0, 0, 512, 256)
    c.fillStyle = ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'italic 900 118px "Barlow Condensed", "Arial Narrow", sans-serif'
    c.fillText('AGENT', 256, 82)
    c.fillText('FIGHT', 256, 182)
    c.fillStyle = 'rgba(0,0,0,.35)'
    for (let y = 0; y < 256; y += 4) c.fillRect(0, y, 512, 1.5)
  })

const genesis: Builder = (g, ticks, quality, look) => {
  const random = seeded(101)
  groundDisc(g, 40, '#11151c')
  tiers(g, 10.4, 16, 0.42, 0.95, -0.75, '#12161e', neon('#2e8fe0', 0.9))
  addCrowd(g, ticks, { inner: 10.5, tiers: 16, rise: 0.42, depth: 0.95, base: -0.75, spacing: 0.62, tint: ['#5c6f8f', '#8a3038', '#30466e', '#7b7f88', '#a3917d', '#272c36'], random, quality })
  lightGrid(g, ticks, look, 7.4, 5.6)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.4), new THREE.MeshBasicMaterial({ map: screenTexture('#ffffff', i % 2 ? '#b3131f' : '#0e4fa8'), color: light('#ffffff', 1.05), fog: false }))
    screen.position.set(Math.sin(a) * 21, 9.4, Math.cos(a) * 21)
    screen.lookAt(0, 3, 0)
    g.add(screen)
  }
  const phones = particles({ count: 260, size: [50, 7, 50], centre: [0, 3.4, 0], color: '#dbe9ff', power: 2.2, scale: 26, velocity: [0, 0, 0], random })
  g.add(phones.points)
  ticks.push(phones.tick)
}

const neonDistrict: Builder = (g, ticks, quality) => {
  const random = seeded(202)
  const roof = new THREE.MeshStandardMaterial({ color: '#181426', roughness: 0.28, metalness: 0.6 })
  box(g, [30, 1, 30], [0, FLOOR - 0.5, 0], roof).receiveShadow = true
  const windows = paint(256, 512, (c) => {
    c.fillStyle = '#05060c'
    c.fillRect(0, 0, 256, 512)
    for (let y = 6; y < 512; y += 14) {
      for (let x = 6; x < 256; x += 16) {
        if (random() < 0.52) continue
        c.fillStyle = ['#ffd9a0', '#8fe6ff', '#ff8fd0', '#8f7bff'][Math.floor(random() * 4)]
        c.globalAlpha = 0.25 + random() * 0.75
        c.fillRect(x, y, 9, 7)
      }
    }
  })
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#1a1a2c', roughness: 0.6, emissiveMap: windows, emissive: '#ffffff', emissiveIntensity: 0.85 }), 110)
  const m = new THREE.Matrix4()
  for (let i = 0; i < 110; i++) {
    const a = (i / 110) * Math.PI * 2 + random() * 0.05
    const r = 27 + random() * 42
    const h = 16 + random() * 34
    m.compose(new THREE.Vector3(Math.sin(a) * r, h / 2 - 22, Math.cos(a) * r), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.round(a * 4) * 0.4), new THREE.Vector3(4 + random() * 5, h, 4 + random() * 5))
    towers.setMatrixAt(i, m)
  }
  towers.frustumCulled = false
  g.add(towers)
  const colors = ['#ff2f9e', '#19e3ff', '#8f5bff', '#ffcf3a']
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    const r = 21 + (i % 3) * 3
    const frame = new THREE.Group()
    frame.position.set(Math.sin(a) * r, 1.5 + random() * 6, Math.cos(a) * r)
    frame.lookAt(0, 2, 0)
    const w = 1.2 + random() * 1.6
    const h = 2 + random() * 3.4
    box(frame, [w + 0.4, h + 0.4, 0.2], [0, 0, -0.2], steel('#0c0b16'))
    const tube = neon(colors[i % 4], 2.8)
    for (const s of [1, -1]) {
      box(frame, [0.06, h, 0.06], [(s * w) / 2, 0, 0], tube)
      box(frame, [w, 0.06, 0.06], [0, (s * h) / 2, 0], tube)
    }
    for (let k = 0; k < 3; k++) box(frame, [w * (0.3 + random() * 0.45), 0.1, 0.05], [0, h * (0.25 - k * 0.25), 0], neon(colors[(i + k + 1) % 4], 2.2))
    g.add(frame)
  }
  // Roof plant, parapet lights and a standing crowd.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    box(g, [30, 0.9, 0.35], [Math.sin(a) * 15, FLOOR + 0.45, Math.cos(a) * 15], steel('#1d1830'), [0, a, 0])
    box(g, [30, 0.05, 0.06], [Math.sin(a) * 14.8, FLOOR + 0.94, Math.cos(a) * 14.8], neon(colors[i], 2.6), [0, a, 0])
    const b = a + Math.PI / 4
    box(g, [2.6, 2.2, 2.2], [Math.sin(b) * 17.5, FLOOR + 1.1, Math.cos(b) * 17.5], steel('#262138', 0.6), [0, b, 0])
  }
  addCrowd(g, ticks, { inner: 9.4, tiers: 4, rise: 0.14, depth: 0.85, base: FLOOR, spacing: 0.66, tint: ['#4b3a78', '#a13a78', '#2a6c86', '#3b3550'], random, quality })
  g.add(bars([...trussBars([-7, FLOOR, -7], [-7, 6.4, -7], 0.45, 0.03), ...trussBars([7, FLOOR, -7], [7, 6.4, -7], 0.45, 0.03), ...trussBars([-7, 6.2, -7], [7, 6.2, -7], 0.45, 0.03)], steel('#564f74', 0.4)))
  const rain = particles({ count: quality ? 1300 : 400, size: [26, 12, 26], color: '#9fc8ff', power: 0.7, scale: 30, velocity: [-0.6, -9, 0], streak: true, random })
  g.add(rain.points)
  ticks.push(rain.tick)
}

const foundry: Builder = (g, ticks, quality) => {
  const random = seeded(303)
  groundDisc(g, 44, '#1b1512', 0.8)
  const heat = { value: 0 }
  const molten = new THREE.ShaderMaterial({
    uniforms: { time: heat },
    vertexShader: 'varying vec2 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float time; varying vec2 vP;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vP * 1.3 + vec2(time * 0.12, time * 0.05);
        float a = n(p + n(p * 2.0 - time * 0.1) * 1.6) * 0.65 + n(p * 3.2) * 0.35;
        float crack = smoothstep(0.32, 0.68, a);
        gl_FragColor = vec4(mix(vec3(0.16, 0.02, 0.0), vec3(2.3, 0.52, 0.05), crack * crack), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  ticks.push((t) => void (heat.value = t))
  const moat = new THREE.Mesh(new THREE.RingGeometry(8.2, 9.4, 64), molten)
  moat.rotation.x = -Math.PI / 2
  moat.position.y = FLOOR + 0.02
  g.add(moat)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    const channel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 14), molten)
    channel.rotation.set(-Math.PI / 2, 0, a)
    channel.position.set(Math.sin(a) * 16, FLOOR + 0.015, Math.cos(a) * 16)
    g.add(channel)
  }
  const iron = steel('#4a3a30', 0.65)
  iron.emissive.set('#5a1c06')
  iron.emissiveIntensity = 0.55
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const x = Math.sin(a) * 21
    const z = Math.cos(a) * 21
    // Blast furnace with hoops, a glowing mouth and a pouring stream.
    const furnace = new THREE.Mesh(new THREE.LatheGeometry([[2.9, 0], [3.1, 3], [2.4, 6], [1.5, 9], [1.3, 13]].map(([r, y]) => new THREE.Vector2(r, y)), 20), iron)
    furnace.position.set(x, FLOOR, z)
    g.add(furnace)
    for (let k = 0; k < 4; k++) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry([3.08, 3.12, 2.5, 1.62][k], 0.13, 6, 24), iron)
      hoop.rotation.x = Math.PI / 2
      hoop.position.set(x, FLOOR + [1, 3, 5.8, 8.7][k], z)
      g.add(hoop)
    }
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24), molten)
    mouth.position.set(x * 0.845, FLOOR + 1.9, z * 0.845)
    mouth.lookAt(0, FLOOR + 1.9, 0)
    g.add(mouth)
  }
  const pipes: [Vec3, Vec3, number][] = []
  for (let i = 0; i < 9; i++) {
    const z = -16 + i * 4
    pipes.push([[-26, 8.4 + (i % 2), z], [26, 8.4 + (i % 2), z], 0.16 + (i % 3) * 0.07])
  }
  g.add(bars([...pipes, ...trussBars([-20, 7.2, -6], [20, 7.2, -6], 0.7, 0.05), ...trussBars([-20, 7.2, 6], [20, 7.2, 6], 0.7, 0.05)], iron, 10))
  const ladle = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.95, 1.7, 24, 1, true), iron)
  ladle.position.set(-7.5, 5.4, -9)
  const melt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 6, 12), neon('#ff6a14', 2))
  melt.position.set(-7.5, 1.6, -9)
  g.add(ladle, melt, bars([[[-8.6, 6.2, -9], [-7.5, 8.6, -9], 0.05], [[-6.4, 6.2, -9], [-7.5, 8.6, -9], 0.05]], iron))
  addCrowd(g, ticks, { inner: 11, tiers: 5, rise: 0.5, depth: 0.9, base: -0.7, spacing: 0.68, tint: ['#7a4a2c', '#4a3a30', '#8d6a3a', '#2f2723'], random, quality, arc: (a) => Math.abs(Math.sin(a * 4)) > 0.35 })
  const embers = particles({ count: quality ? 620 : 200, size: [28, 9, 28], color: '#ff7a22', power: 4, scale: 20, velocity: [0.2, 0.9, 0.1], random })
  g.add(embers.points)
  ticks.push(embers.tick)
}

const zeroGravity: Builder = (g, ticks, quality) => {
  const random = seeded(404)
  const stars = new Float32Array(2600 * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < 2600; i++) v.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(260).toArray(stars, i * 3)
  const sky = new THREE.BufferGeometry()
  sky.setAttribute('position', new THREE.BufferAttribute(stars, 3))
  g.add(new THREE.Points(sky, new THREE.PointsMaterial({ color: light('#dfeaff', 1.4), size: 1.5, sizeAttenuation: false, fog: false })))
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(62, 64, 40),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vV; void main() { vN = normalize(mat3(modelMatrix) * normal); vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vP; varying vec3 vV;
        float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main() {
          vec3 p = vP * 0.05; float a = n(p) * 0.5 + n(p * 2.3) * 0.3 + n(p * 6.0) * 0.2;
          vec3 land = mix(vec3(0.02, 0.09, 0.24), vec3(0.2, 0.17, 0.12), smoothstep(0.5, 0.58, a));
          land = mix(land, vec3(0.75), smoothstep(0.52, 0.75, n(p * 3.0 + 9.0)) * 0.6);
          float sun = max(0.0, dot(normalize(vN), normalize(vec3(-0.6, 0.55, 0.5))));
          float rim = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 3.0);
          gl_FragColor = vec4(land * (sun * 1.5 + 0.015) + vec3(0.12, 0.4, 1.0) * rim * (sun + 0.12) * 1.8, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  planet.position.set(46, -26, -110)
  g.add(planet)
  const hull = new THREE.MeshStandardMaterial({ color: '#c3ccd8', metalness: 0.45, roughness: 0.4 })
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(13, 11.4, 0.9, 24), new THREE.MeshStandardMaterial({ color: '#59636f', metalness: 0.7, roughness: 0.45 }))
  deck.position.y = FLOOR - 0.45
  deck.receiveShadow = true
  g.add(deck)
  // Station ring rotates around the platform.
  const station = new THREE.Group()
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    const module = box(station, [6.4, 3, 2.6], [Math.sin(a) * 25, 0, Math.cos(a) * 25], hull, [0, a, 0])
    module.updateMatrix()
    box(station, [5, 0.5, 0.06], [Math.sin(a) * 23.65, 0.3, Math.cos(a) * 23.65], neon(i % 5 ? '#ffe8c0' : '#4bb8ff', 1.8), [0, a, 0])
    box(station, [0.7, 3.4, 3], [Math.sin(a + 0.157) * 25, 0, Math.cos(a + 0.157) * 25], steel('#4d5763'), [0, a + 0.157, 0])
  }
  station.rotation.set(0.24, 0, 0.12)
  station.position.y = 3
  g.add(station)
  ticks.push((_, dt) => void (station.rotation.y += dt * 0.025))
  const ribs: [Vec3, Vec3, number][] = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    for (let k = 0; k < 7; k++) {
      const p = (j: number): Vec3 => {
        const t = (j / 7) * (Math.PI / 2)
        return [Math.sin(a) * 17 * Math.cos(t), FLOOR + Math.sin(t) * 13, Math.cos(a) * 17 * Math.cos(t)]
      }
      ribs.push([p(k), p(k + 1), 0.09])
    }
  }
  g.add(bars(ribs, hull, 8))
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#7f8794', roughness: 0.7, metalness: 0.4, flatShading: true }), 60)
  const spots = Array.from({ length: 60 }, () => ({ a: random() * 6.28, r: 13.5 + random() * 8, y: -2 + random() * 9, s: 0.06 + random() * 0.3, w: random() }))
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  ticks.push((t) => {
    spots.forEach((s, i) => {
      const a = s.a + t * 0.02 * (0.4 + s.w)
      m.compose(v.set(Math.sin(a) * s.r, s.y + Math.sin(t * 0.3 + s.w * 9) * 0.4, Math.cos(a) * s.r), q.setFromEuler(e.set(t * s.w * 0.4, t * 0.2, s.w * 6)), new THREE.Vector3(s.s, s.s * 0.7, s.s))
      rocks.setMatrixAt(i, m)
    })
    rocks.instanceMatrix.needsUpdate = true
  })
  rocks.frustumCulled = false
  g.add(rocks)
  addCrowd(g, ticks, { inner: 9.2, tiers: 3, rise: 0.36, depth: 0.95, base: FLOOR, spacing: 0.74, tint: ['#e8edf5', '#8fb4e0', '#d98a4a', '#59636f'], random, quality })
}

const underground: Builder = (g, ticks, quality) => {
  const random = seeded(505)
  groundDisc(g, 30, '#1f1e19', 0.42, 0.2)
  const concrete = new THREE.MeshStandardMaterial({ color: '#4a4a42', roughness: 0.92 })
  const wallMap = paint(1024, 256, (c) => {
    c.fillStyle = '#4b4a40'
    c.fillRect(0, 0, 1024, 256)
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(${random() > 0.5 ? '20,20,14' : '130,128,104'},${random() * 0.12})`
      c.fillRect(random() * 1024, random() * 256, 4 + random() * 90, 2 + random() * 30)
    }
    const tags = ['NO MERCY', 'ROUND 3', 'IRON', 'K.O.', 'BOLT', 'FIGHT']
    c.font = 'italic 900 76px "Barlow Condensed", "Arial Narrow", sans-serif'
    tags.forEach((tag, i) => {
      c.save()
      c.translate(30 + i * 168, 150 + (i % 2) * 40)
      c.rotate(-0.08 + (i % 3) * 0.05)
      c.fillStyle = ['#c9b22a', '#c8432e', '#6aa83a'][i % 3]
      c.globalAlpha = 0.75
      c.fillText(tag, 0, 0, 160)
      c.restore()
    })
  })
  wallMap.wrapS = THREE.RepeatWrapping
  wallMap.repeat.set(-4, 1) // the shell is seen from inside
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 7.4, 48, 1, true), new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.95, side: THREE.BackSide }))
  shell.position.y = FLOOR + 3.7
  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(17.2, 48), concrete)
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = FLOOR + 7.3
  g.add(shell, ceiling)
  const pipes: [Vec3, Vec3, number][] = []
  for (let i = 0; i < 7; i++) {
    const x = -12 + i * 4
    const reach = Math.sqrt(16.5 ** 2 - x * x)
    pipes.push([[x, 5.75, -reach], [x, 5.75, reach], 0.1 + (i % 3) * 0.06])
  }
  g.add(bars(pipes, steel('#6a5136', 0.6), 10))
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    box(g, [0.95, 7.4, 0.95], [Math.sin(a) * 12.7, FLOOR + 3.7, Math.cos(a) * 12.7], concrete, [0, a, 0])
    box(g, [1, 0.35, 1], [Math.sin(a) * 12.7, FLOOR + 1.6, Math.cos(a) * 12.7], new THREE.MeshStandardMaterial({ color: '#b39a1e', roughness: 0.7 }), [0, a, 0])
  }
  // Industrial pendants, one of them on a bad connection.
  const shade = steel('#2a3a2a', 0.5)
  shade.side = THREE.DoubleSide
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    const x = Math.sin(a) * 4.4
    const z = Math.cos(a) * 4.4
    const lamp = new THREE.Group()
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 24, 1, true), shade)
    const material = neon('#ffe3a0', 5)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), material)
    bulb.position.y = -0.12
    const beam = shaft(4.8, 1.7, '#ffdf9a', 0.07)
    lamp.add(hood, bulb, beam, bars([[[0, 0.15, 0], [0, 1.7, 0], 0.012]], shade))
    lamp.position.set(x, 4.45, z)
    g.add(lamp)
    ticks.push((t) => {
      lamp.rotation.z = Math.sin(t * 0.8 + i) * 0.05
      const flicker = i === 2 && Math.sin(t * 23) + Math.sin(t * 7.3) > 1.2 ? 0.25 : 1
      material.color.set('#ffe3a0').multiplyScalar(5 * flicker)
    })
  }
  addCrowd(g, ticks, { inner: 8.3, tiers: 6, rise: 0.2, depth: 0.75, base: FLOOR, spacing: 0.58, tint: ['#4a4a3c', '#6b3a2c', '#5b6438', '#2e2e2a', '#8a7a50'], random, quality })
  const dot = softDot()
  for (let i = 0; i < 6; i++) g.add(hazeCard(dot, '#a89a58', 0.05, 12, 4, [Math.sin(i) * 7, 1.6, Math.cos(i) * 7]))
  const smoke = particles({ count: quality ? 300 : 100, size: [18, 5, 18], color: '#ffe2a0', power: 0.7, scale: 12, random })
  g.add(smoke.points)
  ticks.push(smoke.tick)
}

const digitalCore: Builder = (g, ticks, quality) => {
  const random = seeded(606)
  const time = { value: 0 }
  ticks.push((t) => void (time.value = t))
  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(130, 130),
    new THREE.ShaderMaterial({
      uniforms: { time },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float time; varying vec2 vP;
        void main() {
          vec2 g = abs(fract(vP * 0.5) - 0.5) / fwidth(vP * 0.5);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float r = length(vP);
          float wave = pow(0.5 + 0.5 * sin(r * 0.55 - time * 1.8), 14.0);
          vec3 c = mix(vec3(0.05, 0.75, 1.0), vec3(0.55, 0.2, 1.0), smoothstep(8.0, 32.0, r));
          float fade = exp(-r * 0.055);
          gl_FragColor = vec4(vec3(0.002, 0.008, 0.016) + c * (line * (0.5 + wave * 3.0) + wave * 0.07) * fade, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  grid.rotation.x = -Math.PI / 2
  grid.position.y = FLOOR
  g.add(grid)
  const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1))
  const cubes: [THREE.LineSegments, number, number][] = []
  const lines = [0, 1].map((i) => new THREE.LineBasicMaterial({ color: light(i ? '#9a5bff' : '#19f0ff', 1.7), transparent: true, opacity: 0.8 }))
  for (let i = 0; i < 46; i++) {
    const cube = new THREE.LineSegments(edges, lines[i % 2])
    const a = random() * Math.PI * 2
    const r = 12 + random() * 17
    cube.position.set(Math.sin(a) * r, random() * 11, Math.cos(a) * r)
    cube.scale.setScalar(0.4 + random() * 2)
    g.add(cube)
    cubes.push([cube, random(), cube.position.y])
  }
  ticks.push((t) => {
    for (const [cube, s, y] of cubes) {
      cube.rotation.set(t * 0.2 * (s - 0.3), t * 0.3 * s, 0)
      cube.position.y = y + Math.sin(t * 0.5 + s * 20) * 0.6
    }
  })
  const code = paint(128, 1024, (c) => {
    c.clearRect(0, 0, 128, 1024)
    c.font = '700 17px monospace'
    for (let y = 16; y < 1024; y += 20) {
      for (let x = 2; x < 126; x += 15) {
        c.fillStyle = `rgba(255,255,255,${random() ** 2})`
        c.fillText(random() > 0.5 ? '1' : '0', x, y)
      }
    }
  })
  code.wrapT = THREE.RepeatWrapping
  const column = new THREE.CylinderGeometry(0.8, 0.8, 16, 20, 1, true)
  for (const i of [0, 1]) {
    const material = new THREE.MeshBasicMaterial({ map: code, color: light(i ? '#9a5bff' : '#19f0ff', 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    const mesh = new THREE.InstancedMesh(column, material, 6)
    for (let k = 0; k < 6; k++) {
      const a = ((k * 2 + i) / 12) * Math.PI * 2
      mesh.setMatrixAt(k, new THREE.Matrix4().makeTranslation(Math.sin(a) * 13, FLOOR + 8, Math.cos(a) * 13))
    }
    g.add(mesh)
  }
  ticks.push((t) => void (code.offset.y = t * 0.05))
  const halo = new THREE.Group()
  halo.position.y = 7
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4 + i * 1.1, 0.025, 6, 8), neon(i % 2 ? '#9a5bff' : '#19f0ff', 2.6))
    ring.rotation.x = Math.PI / 2
    ring.position.y = i * 0.5
    halo.add(ring)
  }
  g.add(halo)
  ticks.push((t) => halo.children.forEach((ring, i) => (ring.rotation.z = t * 0.12 * (i % 2 ? 1 : -1))))
  // Spectators join as holograms.
  const audience = crowd({ inner: 9.6, tiers: 5, rise: 0.55, depth: 1.05, base: -0.9, spacing: 0.8, tint: ['#19f0ff', '#9a5bff'], random, quality })
  const ghost = audience.mesh.material as THREE.MeshStandardMaterial
  ghost.transparent = true
  ghost.opacity = 0.34
  ghost.depthWrite = false
  ghost.emissive.set('#0b5a78')
  g.add(audience.mesh)
  ticks.push(audience.tick)
  const bits = particles({ count: quality ? 520 : 180, size: [30, 10, 30], color: '#4fe9ff', power: 2.4, scale: 15, velocity: [0, 0.5, 0], random })
  g.add(bits.points)
  ticks.push(bits.tick)
}

const colosseum: Builder = (g, ticks, quality) => {
  const random = seeded(707)
  groundDisc(g, 60, '#5a4527', 0.95, 0)
  const stone = new THREE.MeshStandardMaterial({ color: '#8a7355', roughness: 0.9, metalness: 0 })
  tiers(g, 10.6, 10, 0.46, 0.95, -0.4, '#6a563d')
  addCrowd(g, ticks, { inner: 10.7, tiers: 10, rise: 0.46, depth: 0.95, base: -0.4, spacing: 0.66, tint: ['#c9a878', '#9c3b30', '#e6d6b8', '#6a5a48', '#4a5a86'], random, quality })
  // Three storeys of true arches: a wall panel with the opening cut out.
  const w = 3.95
  const h = 4.6
  const shape = new THREE.Shape()
  shape.moveTo(-w / 2, 0)
  shape.lineTo(w / 2, 0)
  shape.lineTo(w / 2, h)
  shape.lineTo(-w / 2, h)
  const opening = new THREE.Path()
  opening.moveTo(-1.15, 0.02)
  opening.lineTo(-1.15, 2.3)
  opening.absarc(0, 2.3, 1.15, Math.PI, 0, true)
  opening.lineTo(1.15, 0.02)
  shape.holes.push(opening)
  const arch = new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 14 })
  const columnGeometry = new THREE.CylinderGeometry(0.24, 0.29, h, 14)
  const n = 36
  const arches = new THREE.InstancedMesh(arch, stone, n * 3)
  const columns = new THREE.InstancedMesh(columnGeometry, stone, n * 3)
  const embers = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.3, 3.4), new THREE.MeshBasicMaterial({ color: light('#ff9a3c', 0.55) }), n * 3)
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  const m = new THREE.Matrix4()
  for (let level = 0; level < 3; level++) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const q = new THREE.Quaternion().setFromAxisAngle(up, a + Math.PI)
      const y = 2.2 + level * (h + 0.35)
      const k = level * n + i
      arches.setMatrixAt(k, m.compose(new THREE.Vector3(Math.sin(a) * 23.6, y, Math.cos(a) * 23.6), q, one))
      embers.setMatrixAt(k, m.compose(new THREE.Vector3(Math.sin(a) * 23.9, y + 1.7, Math.cos(a) * 23.9), q, one))
      const b = a + Math.PI / n
      columns.setMatrixAt(k, m.compose(new THREE.Vector3(Math.sin(b) * 22.3, y + h / 2, Math.cos(b) * 22.3), q, one))
    }
    const cornice = new THREE.Mesh(new THREE.CylinderGeometry(22.2, 22.2, 0.36, 72, 1, true), new THREE.MeshStandardMaterial({ color: '#a58c68', roughness: 0.85, side: THREE.DoubleSide }))
    cornice.position.y = 2.2 + level * (h + 0.35) - 0.18
    g.add(cornice)
  }
  for (const mesh of [arches, columns, embers]) mesh.frustumCulled = false
  g.add(arches, columns, embers)
  const dot = softDot()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    const x = Math.sin(a) * 8.6
    const z = Math.cos(a) * 8.6
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.2, 0.34, 16), steel('#3a2a1c', 0.6))
    bowl.position.set(x, 1.0, z)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 2, 10), steel('#3a2a1c', 0.6))
    pole.position.set(x, -0.15, z)
    const flame = hazeCard(dot, light('#ff8a2a', 2.6), 0.9, 0.8, 1.5, [x, 1.6, z])
    g.add(bowl, pole, flame)
    ticks.push((t) => flame.scale.set(0.74 + Math.sin(t * 9 + i) * 0.08, 1.4 + Math.sin(t * 13 + i * 2) * 0.24, 1))
  }
  const banner = paint(128, 512, (c) => {
    c.fillStyle = '#7d161c'
    c.fillRect(0, 0, 128, 512)
    c.strokeStyle = '#e8bd62'
    c.lineWidth = 7
    c.strokeRect(9, 9, 110, 494)
    c.fillStyle = '#e8bd62'
    c.font = '900 150px "Barlow Condensed", "Arial Narrow", sans-serif'
    c.textAlign = 'center'
    c.fillText('X', 64, 300)
  })
  const cloth = new THREE.MeshStandardMaterial({ map: banner, side: THREE.DoubleSide, roughness: 0.9 })
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 6), cloth)
    flag.position.set(Math.sin(a) * 21.9, 8.4, Math.cos(a) * 21.9)
    flag.lookAt(0, 8.4, 0)
    g.add(flag)
  }
  const dust = particles({ count: quality ? 420 : 140, size: [26, 7, 26], color: '#ffd08a', power: 1, scale: 13, random })
  g.add(dust.points)
  ticks.push(dust.tick)
}

const BUILDERS: Builder[] = [genesis, neonDistrict, foundry, zeroGravity, underground, digitalCore, colosseum]

export function combatArena(index: number, quality: number): Environment {
  const i = ((Math.trunc(index) % ARENA_COUNT) + ARENA_COUNT) % ARENA_COUNT
  const look = LOOKS[i]
  const group = new THREE.Group()
  const ticks: Tick[] = []
  const cage = octagon(look.cage, quality)
  group.add(cage.group)
  const power = look.power ?? 1
  spot(group, look.key, 92 * power, [2.4, 9.2, 4.2], [0, 0, 0], 0.72, 0.6, quality > 1 ? 2048 : 1024)
  spot(group, look.key, 26 * power, [-4, 7.5, 5], [0, 0.6, 0], 0.7, 0.9)
  spot(group, look.rims[0], 84 * power, [-8, 5, -6], [0, 0.8, 0], 0.6, 0.8)
  spot(group, look.rims[1], 84 * power, [8, 5, -6], [0, 0.8, 0], 0.6, 0.8)
  spot(group, look.rims[1], 16 * power, [-7, 4, 8], [0, 0.8, 0], 0.6, 0.9)
  group.add(new THREE.HemisphereLight(look.sky, look.ground, 0.3))
  BUILDERS[i](group, ticks, quality, look)
  return {
    group,
    tick: (t, dt) => ticks.forEach((f) => f(t, dt)),
    look: cage.look,
    studio: studioScene(look.rims[0], look.rims[1], look.key, 0.75),
    background: new THREE.Color(look.background),
    fog: look.fog,
    exposure: look.exposure,
  }
}
