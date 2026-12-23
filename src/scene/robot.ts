import * as THREE from 'three'
import {
  Part,
  block,
  cable,
  cut,
  drum,
  form,
  plate,
  ringGeo,
  rod,
  solid,
  type MaterialKey,
  type PartGeometry,
} from './sculpt'

export const RIG = {
  hipHeight: 1.0,
  spineY: 0.08,
  chestY: 0.13,
  shoulder: [0.345, 0.255, -0.005] as const,
  upperArm: 0.31,
  foreArm: 0.3,
  hip: [0.135, -0.05, 0] as const,
  thigh: 0.45,
  shin: 0.42,
  neckY: 0.4,
}

type JointName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'head'
  | 'padL'
  | 'padR'
  | 'armL'
  | 'armR'
  | 'foreL'
  | 'foreR'
  | 'handL'
  | 'handR'
  | 'legL'
  | 'legR'
  | 'shinL'
  | 'shinR'
  | 'footL'
  | 'footR'

export type RobotGeometry = Record<JointName, PartGeometry>
export const VARIANTS = 4

const dome = (cu: number, cv: number, size: number, spread = 0.09) => (u: number, v: number) =>
  size * Math.exp(-((u - cu) ** 2 + (v - cv) ** 2) / spread)

/* ---------------------------------------------------------------- body */

function pelvis() {
  const f = form(
    [
      [-0.21, 0.055, 0.075, 0.075],
      [-0.12, 0.13, 0.115, 0.13],
      [-0.02, 0.185, 0.135, 0.145],
      [0.06, 0.17, 0.125, 0.125],
    ],
    2.6,
  )
  const p = new Part().add('dark', solid(f, 0.8))
  p.add('armor', plate(f, { a: [-0.5, 0.5], v: [0.2, 0.86], thick: 0.024, start: (v) => (1 - v) * 0.12, end: (v) => (v - 1) * 0.12, groovesV: [0.74] }))
  p.add('ivory', plate(f, { a: [-0.19, 0.19], v: [0.3, 0.66], thick: 0.034, start: (v) => (1 - v) * 0.1, end: (v) => (v - 1) * 0.1 }))
  for (const s of [1, -1]) {
    const a: [number, number] = s > 0 ? [0.62, 1.75] : [-1.75, -0.62]
    p.add('armor', plate(f, { a, v: [0.44, 0.98], thick: 0.034, lift: 0.012, groovesU: [s > 0 ? 0.26 : 0.74], bottom: (u) => (s > 0 ? u : 1 - u) * 0.16 }))
    p.add('steel', drum(0.082, 0.05, 'x'), [s * 0.168, -0.05, 0])
    p.add('black', drum(0.05, 0.054, 'x'), [s * 0.17, -0.05, 0])
  }
  p.add('steel', plate(f, { a: [2.1, 4.18], v: [0.35, 0.95], thick: 0.024, groovesU: [0.33, 0.67] }))
  p.add('steel', ringGeo(0.135, 0.016), [0, 0.07, 0])
  return p.build()
}

function abdomen() {
  const f = form(
    [
      [-0.07, 0.15, 0.115, 0.11],
      [0.02, 0.145, 0.112, 0.105],
      [0.16, 0.18, 0.13, 0.12],
    ],
    2.5,
  )
  const p = new Part().add('dark', solid(f, 0.55))
  for (let row = 0; row < 3; row++) {
    const v0 = 0.02 + row * 0.33
    for (const s of [1, -1]) {
      const near = 0.035
      const far = 0.52 + row * 0.04
      p.add('steel', plate(f, { a: s > 0 ? [near, far] : [-far, -near], v: [v0, v0 + 0.29], thick: 0.022, bevel: 0.009, bulge: dome(0.5, 0.5, 0.007, 0.2), segU: 6, segV: 5 }))
      p.add('dark', plate(f, { a: s > 0 ? [far + 0.08, 1.5] : [-1.5, -far - 0.08], v: [v0, v0 + 0.25], thick: 0.014, segU: 7, segV: 3 }))
    }
  }
  for (const s of [1, -1]) {
    p.add('steel', rod([s * 0.165, -0.05, 0.055], [s * 0.2, 0.17, 0.07], 0.011))
    p.add('black', rod([s * 0.165, -0.06, 0.055], [s * 0.183, 0.06, 0.062], 0.018))
    p.add('steel', rod([s * 0.1, -0.06, -0.12], [s * 0.13, 0.17, -0.14], 0.013))
  }
  for (let i = 0; i < 4; i++) p.add('steel', block(0.07, 0.042, 0.05, 0.01), [0, -0.05 + i * 0.058, -0.125])
  return p.build()
}

function chest(variant: number) {
  const f = form(
    [
      [-0.12, 0.185, 0.13, 0.125],
      [-0.02, 0.225, 0.155, 0.145],
      [0.1, 0.29, 0.182, 0.168],
      [0.2, 0.315, 0.192, 0.18],
      [0.29, 0.275, 0.165, 0.165],
      [0.36, 0.165, 0.115, 0.125],
      [0.4, 0.1, 0.085, 0.09],
    ],
    2.5,
  )
  const y = (value: number) => (value + 0.12) / 0.52
  const p = new Part().add('dark', solid(f, 0.7, 36, 16))
  for (const s of [1, -1]) {
    const side = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a])
    const out = (u: number) => (s > 0 ? u : 1 - u)
    // Pectoral plate, with a second layer riding on its upper outer half.
    p.add('armor', plate(f, {
      a: side(0.1, 1.22),
      v: [y(0.075), y(0.315)],
      thick: 0.03,
      bevel: 0.012,
      segU: 16,
      segV: 12,
      bottom: (u) => 0.13 * out(u) ** 2 - 0.02 * Math.cos(out(u) * Math.PI * 0.5),
      top: (u) => -0.05 * out(u),
      bulge: (u, v) => dome(0.42, 0.4, 0.03, 0.12)(out(u), v),
      groovesU: [s > 0 ? 0.76 : 0.24],
      groovesV: [0.2],
    }))
    p.add('ivory', plate(f, {
      a: side(0.2, 0.92),
      v: [y(0.262), y(0.288)],
      thick: 0.012,
      lift: 0.044,
      bevel: 0.004,
      bottom: (u) => -0.045 * out(u),
      top: (u) => -0.045 * out(u),
      segV: 2,
      bulge: (u) => 0.01 * Math.sin(out(u) * Math.PI),
    }))
    // Rib armour steps down towards the waist.
    p.add('armor', plate(f, { a: side(0.3, 1.32), v: [y(-0.015), y(0.056)], thick: 0.026, bottom: (u) => 0.08 * out(u), top: (u) => 0.13 * out(u), groovesU: [s > 0 ? 0.3 : 0.7], segV: 4 }))
    p.add('steel', plate(f, { a: side(0.36, 1.25), v: [y(-0.1), y(-0.034)], thick: 0.02, bottom: (u) => 0.06 * out(u), top: (u) => 0.08 * out(u), segV: 4 }))
    // Lateral vents.
    for (let i = 0; i < 4; i++) {
      p.add('black', plate(f, { a: side(1.4, 1.95), v: [y(-0.02 + i * 0.05), y(0.012 + i * 0.05)], thick: 0.018, segU: 5, segV: 2 }))
    }
    // Trapezius, collar and shoulder socket.
    p.add('armor', plate(f, { a: side(0.75, 2.45), v: [y(0.292), y(0.375)], thick: 0.026, lift: 0.01, groovesU: [0.5], segU: 14, segV: 5 }))
    p.add('steel', drum(0.105, 0.09, 'x'), [s * 0.292, 0.255, -0.005])
    p.add('black', ringGeo(0.1, 0.014, 'x'), [s * 0.337, 0.255, -0.005])
    // Shoulder blades.
    p.add('armor', plate(f, { a: side(1.95, 2.85), v: [y(0.04), y(0.3)], thick: 0.03, bevel: 0.01, bottom: (u) => 0.14 * (1 - out(u)), groovesV: [0.45], bulge: dome(0.5, 0.6, 0.014) }))
    p.add('steel', plate(f, { a: side(2.0, 2.9), v: [y(-0.08), y(0.03)], thick: 0.02 }))
    // Reactor exhausts.
    p.add('steel', drum(0.05, 0.12, 'y', 0.012), [s * 0.085, 0.2, -0.235], [0.28, 0, 0])
    p.add('black', drum(0.04, 0.124, 'y'), [s * 0.085, 0.2, -0.235], [0.28, 0, 0])
    p.add('glow', ringGeo(0.041, 0.005), [s * 0.085, 0.262, -0.216], [0.28, 0, 0])
    p.add('black', cable([[s * 0.06, 0.45, -0.045], [s * 0.13, 0.42, -0.06], [s * 0.17, 0.33, -0.13]], 0.013))
    p.add('steel', cable([[s * 0.055, 0.46, 0.03], [s * 0.115, 0.42, 0.04], [s * 0.15, 0.33, 0.09]], 0.01))
  }
  // Sternum keel and a chevron power cell.
  p.add('steel', cut([[-0.03, 0.12], [0.03, 0.12], [0.044, 0.02], [0.018, -0.1], [-0.018, -0.1], [-0.044, 0.02]], 0.05, 0.01), [0, 0.18, 0.2], [-0.04, 0, 0])
  p.add('black', cut([[-0.07, 0.05], [0, 0.014], [0.07, 0.05], [0.058, -0.002], [0, -0.062], [-0.058, -0.002]], 0.03, 0.007), [0, 0.215, 0.232], [-0.04, 0, 0])
  p.add('glow', cut([[-0.052, 0.032], [0, 0.002], [0.052, 0.032], [0.044, 0.009], [0, -0.032], [-0.044, 0.009]], 0.012, 0.002), [0, 0.213, 0.247], [-0.04, 0, 0])
  for (let i = 0; i < 3; i++) p.add('glow', block(0.018, 0.005, 0.01, 0.002), [0, 0.125 - i * 0.014, 0.224])
  // Power pack.
  p.add('dark', block(0.25, 0.27, 0.1, 0.03, 3), [0, 0.14, -0.2], undefined, 0.9)
  p.add('armor', cut([[-0.09, 0.09], [0.09, 0.09], [0.07, -0.08], [0.03, -0.12], [-0.03, -0.12], [-0.07, -0.08]], 0.03, 0.01), [0, 0.12, -0.262])
  p.add('nameplate', new THREE.PlaneGeometry(0.14, 0.035), [0, 0.165, -0.2785], [0, Math.PI, 0])
  for (let i = 0; i < 3; i++) p.add('black', block(0.08, 0.008, 0.01, 0.003), [0, 0.09 - i * 0.018, -0.276])
  // Neck.
  p.add('black', drum(0.066, 0.13, 'y', 0.004), [0, 0.42, -0.005])
  for (let i = 0; i < 3; i++) p.add('steel', ringGeo(0.066, 0.009), [0, 0.4 + i * 0.027, -0.005])
  // Front name strip on the left chest and a sponsor-free ivory tag on the right.
  p.add('nameplate', plate(f, { a: [0.33, 0.86], v: [y(0.165), y(0.2)], decal: true, lift: 0.0665, segU: 8, segV: 1 }))
  if (variant === 1) {
    p.add('ivory', cut([[-0.13, 0], [0.13, 0], [0.1, 0.07], [-0.1, 0.07]], 0.03, 0.008), [0, 0.36, 0.13], [-0.5, 0, 0])
  }
  if (variant === 3) {
    for (const s of [1, -1]) p.add('steel', cut([[0, 0], [0.05, 0], [0.02, 0.2]], 0.024, 0.007), [s * 0.15, 0.3, -0.18], [-0.4, 0, -s * 0.25])
  }
  return p.build()
}

function head(variant: number) {
  const f = form(
    [
      [0.0, 0.066, 0.085, 0.07, 0.02],
      [0.045, 0.086, 0.112, 0.1, 0.014],
      [0.11, 0.104, 0.125, 0.122, 0.008],
      [0.17, 0.11, 0.128, 0.132, 0],
      [0.225, 0.1, 0.112, 0.126, -0.004],
      [0.268, 0.068, 0.072, 0.092, -0.01],
      [0.29, 0.022, 0.024, 0.03, -0.014],
    ],
    2.5,
  )
  const y = (value: number) => value / 0.29
  const p = new Part().add('black', solid(f, 1, 32, 16))
  const mid = (u: number) => Math.abs(u - 0.5) * 2
  // Recessed visor: an inner glowing lens framed by brow, cheeks and chin.
  const slim = variant === 2
  p.add('glow', plate(f, {
    a: [-1.12, 1.12],
    v: [y(slim ? 0.142 : 0.128), y(0.164)],
    thick: 0.006,
    lift: 0.002,
    bevel: 0.002,
    segU: 26,
    segV: 3,
    bottom: (u) => 0.13 * mid(u) ** 1.15 - (variant === 1 ? 0.12 * Math.max(0, 1 - mid(u) * 5) : 0),
    top: (u) => 0.1 * mid(u) ** 1.1,
  }))
  // Brow and skull.
  p.add('armor', plate(f, { a: [-1.28, 1.28], v: [y(0.172), y(0.222)], thick: 0.026, bevel: 0.007, segU: 26, segV: 5, bottom: (u) => 0.1 * mid(u) ** 1.1, top: (u) => 0.03 * mid(u), bulge: (u) => 0.012 * Math.max(0, 1 - mid(u) * 2.2) }))
  for (const s of [1, -1]) {
    const side = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a])
    const out = (u: number) => (s > 0 ? u : 1 - u)
    p.add('armor', plate(f, { a: side(0.2, 2.9), v: [y(0.224), y(0.284)], thick: 0.018, segU: 18, segV: 6, bottom: (u) => 0.03 * (1 - out(u)) }))
    p.add('armor', plate(f, { a: side(1.75, 2.95), v: [y(0.05), y(0.212)], thick: 0.02, groovesV: [0.4], segU: 9 }))
    // Cheek guard sweeps from the ear to the jaw.
    p.add('armor', plate(f, { a: side(0.52, 1.5), v: [y(0.022), y(0.118)], thick: 0.024, bevel: 0.007, segU: 10, bottom: (u) => 0.12 * out(u), top: (u) => 0.09 * out(u) - 0.05 * (1 - out(u)), groovesU: [s > 0 ? 0.7 : 0.3] }))
    p.add('steel', drum(0.044, 0.034, 'x'), [s * 0.113, 0.13, -0.012])
    p.add('black', drum(0.03, 0.04, 'x'), [s * 0.114, 0.13, -0.012])
    p.add('glow', ringGeo(0.022, 0.0028, 'x', 24), [s * 0.1345, 0.13, -0.012])
    p.add('ivory', cut([[-0.012, -0.015], [0.03, 0], [-0.075, 0.1], [-0.085, 0.08]], 0.012, 0.004), [s * 0.137, 0.152, -0.02], [0, Math.PI / 2, 0])
  }
  // Chin and breather slots.
  p.add('ivory', plate(f, { a: [-0.44, 0.44], v: [y(0.012), y(0.104)], thick: 0.03, bevel: 0.008, segU: 12, top: (u) => -0.03 * mid(u), start: (v) => (1 - v) * 0.14, end: (v) => (v - 1) * 0.14, bulge: (u) => 0.012 * (1 - mid(u)) }))
  for (let i = 0; i < 3; i++) p.add('black', block(0.05 - i * 0.008, 0.007, 0.016, 0.002), [0, 0.08 - i * 0.017, 0.176 - i * 0.002])
  // Crest silhouettes keep fighters apart at a distance.
  const blade: [number, number][] = [[-0.1, -0.03], [0.09, -0.055], [0.12, -0.03], [0.04, 0.034], [-0.11, 0.042], [-0.15, 0.01]]
  if (variant === 0 || variant === 1) {
    p.add('ivory', cut(blade, 0.026, 0.008), [0, 0.288, 0], [0, -Math.PI / 2, 0])
    p.add('armor', cut(blade.map(([a, b]) => [a * 0.86, b * 0.7 - 0.004]), 0.05, 0.01), [0, 0.28, 0], [0, -Math.PI / 2, 0])
  }
  if (variant === 2) for (const s of [1, -1]) p.add('ivory', cut(blade, 0.018, 0.006), [s * 0.06, 0.27, -0.01], [0, -Math.PI / 2, -s * 0.3])
  if (variant === 3) for (const s of [1, -1]) p.add('ivory', cut([[0, 0], [0.045, 0.01], [0.05, 0.07], [0.02, 0.15], [0.012, 0.08]], 0.026, 0.009), [s * 0.088, 0.2, 0.05], [0, s > 0 ? 0 : Math.PI, 0])
  return p.build()
}

function pauldron(variant: number, mirror: boolean) {
  const k = variant === 3 ? 1.1 : variant === 2 ? 0.94 : 1
  const f = form(
    [
      [-0.17 * k, 0.118 * k, 0.12 * k, 0.12 * k],
      [-0.08 * k, 0.148 * k, 0.15 * k, 0.15 * k],
      [0.02 * k, 0.148 * k, 0.152 * k, 0.152 * k],
      [0.1 * k, 0.105 * k, 0.112 * k, 0.112 * k],
      [0.14 * k, 0.03 * k, 0.035 * k, 0.035 * k],
    ],
    2.35,
  )
  const p = new Part()
  const half = Math.PI / 2
  p.add('armor', plate(f, { a: [half - 1.75, half + 1.75], v: [0.62, 0.99], thick: 0.026, bevel: 0.009, segU: 22, groovesU: [0.5] }))
  p.add('armor', plate(f, { a: [half - 1.42, half + 1.42], v: [0.27, 0.66], thick: 0.036, bevel: 0.012, lift: 0.006, segU: 22, bottom: (u) => 0.1 * Math.abs(u - 0.5) * 2, bulge: dome(0.5, 0.4, 0.014, 0.2), groovesU: [0.14, 0.86] }))
  p.add('steel', plate(f, { a: [half - 1.2, half + 1.2], v: [0.11, 0.33], thick: 0.026, lift: 0.002, segU: 16, bottom: (u) => 0.12 * Math.abs(u - 0.5) * 2 }))
  p.add('ivory', plate(f, { a: [half - 1.05, half + 1.05], v: [0.015, 0.12], thick: 0.02, segU: 16, segV: 3, bottom: (u) => 0.1 * Math.abs(u - 0.5) * 2, top: (u) => 0.1 * Math.abs(u - 0.5) * 2 }))
  p.add('number', plate(f, { a: [half - 0.95, half + 0.1], v: [0.3, 0.63], decal: true, lift: 0.0475, bulge: dome(0.8, 0.4, 0.0135, 0.42), segU: 12, segV: 8 }))
  p.add('dark', solid(form([[-0.1, 0.1, 0.1, 0.1], [0.02, 0.118, 0.12, 0.12], [0.09, 0.07, 0.07, 0.07]]), 0.5, 20, 6))
  p.add('steel', drum(0.024, 0.018, 'x', 0.005, 6), [0.03, 0.085, 0.12], [0, -1.1, 0])
  if (variant === 1 || variant === 3) p.add('ivory', cut([[-0.09, 0], [0.09, 0], [0.05, 0.075], [-0.12, 0.055]], 0.024, 0.008), [0.075, 0.09, 0], [0, Math.PI / 2, 0])
  return p.build(mirror)
}

function upperArm(mirror: boolean) {
  const f = form(
    [
      [-0.27, 0.066, 0.068, 0.068],
      [-0.2, 0.088, 0.098, 0.09],
      [-0.11, 0.097, 0.114, 0.104],
      [-0.02, 0.086, 0.09, 0.09],
    ],
    2.3,
  )
  const p = new Part().add('dark', solid(f, 0.85, 26, 10))
  p.add('black', drum(0.09, 0.14, 'x', 0.02))
  p.add('armor', plate(f, { a: [0.62, 2.5], v: [0.1, 0.72], thick: 0.022, bevel: 0.009, groovesV: [0.3], bottom: (u) => 0.2 * Math.abs(u - 0.5) }))
  p.add('steel', plate(f, { a: [-0.62, 0.5], v: [0.12, 0.7], thick: 0.014, groovesV: [0.33, 0.66], bulge: dome(0.5, 0.5, 0.009, 0.2) }))
  p.add('steel', plate(f, { a: [2.7, 4.1], v: [0.1, 0.7], thick: 0.014, groovesV: [0.5] }))
  p.add('steel', rod([-0.02, -0.08, -0.1], [-0.02, -0.29, -0.075], 0.011))
  p.add('black', rod([-0.02, -0.06, -0.103], [-0.02, -0.18, -0.09], 0.018))
  return p.build(mirror)
}

function foreArm(mirror: boolean) {
  const f = form(
    [
      [-0.27, 0.062, 0.064, 0.064],
      [-0.2, 0.082, 0.088, 0.086],
      [-0.1, 0.1, 0.108, 0.104],
      [-0.03, 0.084, 0.082, 0.092],
    ],
    2.6,
  )
  const p = new Part().add('dark', solid(f, 0.8, 26, 10))
  // Elbow hinge.
  p.add('steel', drum(0.068, 0.17, 'x', 0.012))
  p.add('black', drum(0.05, 0.178, 'x', 0.006))
  p.add('ivory', drum(0.026, 0.186, 'x', 0.006, 6))
  p.add('armor', cut([[-0.055, -0.05], [0.055, -0.05], [0.045, 0.03], [0, 0.07], [-0.045, 0.03]], 0.04, 0.013), [0, 0.0, -0.085])
  // Gauntlet in three interlocking shells.
  p.add('armor', plate(f, { a: [0.42, 2.72], v: [0.06, 0.94], thick: 0.026, bevel: 0.01, segU: 18, segV: 12, groovesV: [0.24, 0.72], bottom: (u) => 0.16 * Math.abs(u - 0.5) * 2, top: (u) => -0.12 * Math.abs(u - 0.5) * 2, bulge: dome(0.5, 0.6, 0.012, 0.18) }))
  p.add('armor', plate(f, { a: [2.95, 5.0], v: [0.1, 0.86], thick: 0.02, groovesV: [0.5] }))
  p.add('steel', plate(f, { a: [-1.1, 0.3], v: [0.08, 0.82], thick: 0.018, groovesV: [0.3, 0.6] }))
  p.add('ivory', cut([[-0.1, -0.014], [0.09, -0.02], [0.1, 0.01], [-0.08, 0.016]], 0.02, 0.006), [0.139, -0.13, 0.0], [0, Math.PI / 2, Math.PI / 2])
  p.add('glow', block(0.006, 0.12, 0.007, 0.002), [0.1165, -0.15, 0.052])
  // Wrist bearing.
  p.add('steel', drum(0.064, 0.03, 'y', 0.008), [0, -0.278, 0])
  p.add('black', drum(0.054, 0.05, 'y', 0.004), [0, -0.3, 0])
  p.add('ivory', ringGeo(0.066, 0.007), [0, -0.262, 0])
  return p.build(mirror)
}

/** Closed fist: knuckles at -y, back of the hand at +x, thumb side at +z. */
function fist(mirror: boolean) {
  const p = new Part()
  p.add('dark', block(0.115, 0.105, 0.16, 0.026, 3), [0.004, -0.062, 0], undefined, 0.9)
  p.add('armor', cut([[-0.07, 0.04], [0.07, 0.045], [0.088, -0.03], [0.074, -0.062], [-0.074, -0.062], [-0.082, -0.025]], 0.036, 0.013), [0.075, -0.058, 0], [0, Math.PI / 2, 0])
  p.add('ivory', cut([[-0.03, 0.026], [0.03, 0.026], [0.018, -0.026], [-0.018, -0.026]], 0.016, 0.005), [0.095, -0.05, 0], [0, Math.PI / 2, 0])
  for (let i = 0; i < 4; i++) {
    const z = 0.063 - i * 0.042
    const reach = i === 1 || i === 2 ? 0.007 : 0
    const w = 0.039
    p.add('steel', block(0.058, 0.05, w, 0.014, 3), [0.058, -0.122 - reach, z])
    p.add('dark', block(0.064, 0.048, w - 0.002, 0.014, 3), [0.004, -0.126 - reach, z], undefined, 1.1)
    p.add('steel', block(0.044, 0.056, w - 0.003, 0.013, 3), [-0.043, -0.112 - reach * 0.6, z])
    p.add('dark', block(0.04, 0.046, w - 0.004, 0.012, 3), [-0.055, -0.066, z], undefined, 1.1)
    p.add('armor', block(0.05, 0.02, w - 0.006, 0.008, 2), [0.05, -0.149 - reach, z])
  }
  p.add('dark', block(0.05, 0.075, 0.045, 0.016, 3), [-0.018, -0.045, 0.092], [0, 0, 0.35], 1)
  p.add('steel', block(0.046, 0.064, 0.042, 0.015, 3), [-0.042, -0.095, 0.092], [0, 0, -0.35])
  p.add('armor', block(0.03, 0.05, 0.02, 0.008, 2), [-0.036, -0.09, 0.114], [0, 0, -0.35])
  return p.build(mirror)
}

function thigh(mirror: boolean) {
  const f = form(
    [
      [-0.4, 0.078, 0.086, 0.08],
      [-0.29, 0.106, 0.122, 0.108],
      [-0.15, 0.128, 0.15, 0.132],
      [-0.02, 0.115, 0.125, 0.125],
      [0.05, 0.07, 0.075, 0.08],
    ],
    2.35,
  )
  const p = new Part().add('dark', solid(f, 0.8, 30, 14))
  p.add('armor', plate(f, { a: [-0.52, 0.72], v: [0.16, 0.76], thick: 0.026, bevel: 0.011, segU: 14, segV: 12, bottom: (u) => 0.1 * Math.abs(u - 0.5) * 2, top: (u) => 0.1 * (u - 0.5), groovesU: [0.64], groovesV: [0.28], bulge: dome(0.42, 0.55, 0.018, 0.14) }))
  p.add('armor', plate(f, { a: [0.84, 2.25], v: [0.24, 0.8], thick: 0.03, bevel: 0.011, segV: 10, bottom: (u) => 0.12 * u, groovesV: [0.5], bulge: dome(0.5, 0.5, 0.01, 0.2) }))
  p.add('ivory', plate(f, { a: [1.05, 1.95], v: [0.3, 0.345], thick: 0.014, lift: 0.036, segV: 2, bevel: 0.004 }))
  p.add('steel', plate(f, { a: [2.4, 3.9], v: [0.2, 0.76], thick: 0.018, groovesV: [0.33, 0.66], bulge: dome(0.5, 0.5, 0.012, 0.2) }))
  p.add('steel', plate(f, { a: [-1.6, -0.62], v: [0.12, 0.62], thick: 0.012, groovesV: [0.5] }))
  p.add('black', drum(0.09, 0.12, 'x', 0.02))
  p.add('steel', rod([-0.045, -0.14, -0.12], [-0.04, -0.42, -0.085], 0.013))
  return p.build(mirror)
}

function shin(mirror: boolean) {
  const f = form(
    [
      [-0.38, 0.058, 0.064, 0.064],
      [-0.27, 0.074, 0.082, 0.094],
      [-0.14, 0.094, 0.098, 0.128],
      [-0.04, 0.084, 0.086, 0.1],
    ],
    2.45,
  )
  const p = new Part().add('dark', solid(f, 0.8, 28, 12))
  // Knee hinge with a floating cap.
  p.add('steel', drum(0.077, 0.17, 'x', 0.014))
  p.add('black', drum(0.056, 0.18, 'x', 0.006))
  p.add('ivory', drum(0.028, 0.188, 'x', 0.006, 6))
  const cap = form([[-0.1, 0.05, 0.072, 0.05], [-0.02, 0.078, 0.098, 0.05], [0.05, 0.074, 0.092, 0.05], [0.09, 0.044, 0.07, 0.05]], 2.8)
  p.add('armor', plate(cap, { a: [-1.15, 1.15], v: [0.04, 0.97], thick: 0.028, bevel: 0.012, segU: 14, groovesV: [0.36] }))
  p.add('ivory', plate(cap, { a: [-0.32, 0.32], v: [0.44, 0.84], thick: 0.012, lift: 0.03, bevel: 0.005 }))
  p.add('armor', plate(f, { a: [-0.92, 0.92], v: [0.04, 0.82], thick: 0.026, bevel: 0.011, segU: 16, segV: 12, bottom: (u) => 0.1 * Math.abs(u - 0.5) * 2, top: (u) => 0.12 * Math.abs(u - 0.5) * 2, groovesU: [0.24, 0.76], bulge: (u) => 0.018 * Math.exp(-((u - 0.5) ** 2) / 0.02) }))
  p.add('steel', plate(f, { a: [1.05, 2.1], v: [0.12, 0.88], thick: 0.02, groovesV: [0.5] }))
  p.add('armor', plate(f, { a: [2.2, 4.08], v: [0.3, 0.92], thick: 0.022, bevel: 0.01, groovesU: [0.5], bulge: dome(0.5, 0.5, 0.016, 0.2) }))
  p.add('steel', plate(f, { a: [4.18, 5.23], v: [0.12, 0.88], thick: 0.014 }))
  p.add('glow', block(0.005, 0.14, 0.008, 0.002), [0.112, -0.2, 0.022])
  p.add('steel', rod([0, -0.24, -0.1], [0, -0.41, -0.07], 0.014))
  return p.build(mirror)
}

function foot(mirror: boolean) {
  const p = new Part()
  // Side profiles are drawn as (z, y) and turned to face sideways.
  const side: [number, number, number] = [0, -Math.PI / 2, 0]
  const sole: [number, number][] = [[-0.115, -0.09], [0.2, -0.09], [0.225, -0.07], [0.215, -0.052], [-0.12, -0.052]]
  p.add('black', cut(sole, 0.15, 0.01), undefined, side)
  p.add('dark', cut([[-0.1, -0.056], [0.13, -0.056], [0.1, -0.01], [0.035, 0.04], [-0.05, 0.045], [-0.1, 0.0]], 0.12, 0.018), undefined, side, 0.9)
  p.add('armor', cut([[0.06, -0.06], [0.222, -0.06], [0.216, -0.035], [0.17, -0.006], [0.085, 0.022]], 0.146, 0.02), undefined, side)
  p.add('ivory', cut([[0.02, -0.012], [0.09, 0.016], [0.045, 0.062], [0.01, 0.06]], 0.09, 0.012), undefined, side)
  p.add('armor', cut([[-0.132, -0.06], [-0.05, -0.06], [-0.062, 0.03], [-0.12, 0.02]], 0.128, 0.016), undefined, side)
  p.add('steel', drum(0.046, 0.145, 'x', 0.01))
  p.add('black', drum(0.03, 0.152, 'x', 0.004))
  for (let i = 0; i < 2; i++) p.add('black', block(0.152, 0.008, 0.012, 0.002), [0, -0.034, 0.115 + i * 0.036])
  return p.build(mirror)
}

export function buildRobotGeometry(variant: number): RobotGeometry {
  return {
    hips: pelvis(),
    spine: abdomen(),
    chest: chest(variant),
    head: head(variant),
    padL: pauldron(variant, false),
    padR: pauldron(variant, true),
    armL: upperArm(false),
    armR: upperArm(true),
    foreL: foreArm(false),
    foreR: foreArm(true),
    handL: fist(false),
    handR: fist(true),
    legL: thigh(false),
    legR: thigh(true),
    shinL: shin(false),
    shinR: shin(true),
    footL: foot(false),
    footR: foot(true),
  }
}

export function disposeRobotGeometry(geometry: RobotGeometry) {
  for (const part of Object.values(geometry)) for (const g of Object.values(part)) g?.dispose()
}

/* ----------------------------------------------------------- materials */

function canvas(w: number, h: number) {
  const element = document.createElement('canvas')
  element.width = w
  element.height = h
  const context = element.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  return { element, context }
}

/** Surface maps shared by every robot in a scene. */
export interface SurfaceMaps {
  wear: THREE.Texture
  weave: THREE.Texture
  dispose(): void
}

export function createSurfaceMaps(random: () => number): SurfaceMaps {
  const a = canvas(512, 512)
  a.context.fillStyle = 'rgb(176,176,176)'
  a.context.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 260; i++) {
    const x = random() * 512
    const y = random() * 512
    const r = 12 + random() * 60
    const g = a.context.createRadialGradient(x, y, 0, x, y, r)
    const tone = random() > 0.5 ? 235 : 118
    g.addColorStop(0, `rgba(${tone},${tone},${tone},.13)`)
    g.addColorStop(1, `rgba(${tone},${tone},${tone},0)`)
    a.context.fillStyle = g
    a.context.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 170; i++) {
    const x = random() * 512
    const y = random() * 512
    const angle = random() * Math.PI
    const length = 5 + random() * 46
    a.context.strokeStyle = `rgba(${random() > 0.3 ? '255,255,255' : '70,70,70'},${0.12 + random() * 0.3})`
    a.context.lineWidth = 0.4 + random() * 0.8
    a.context.beginPath()
    a.context.moveTo(x, y)
    a.context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
    a.context.stroke()
  }
  const wear = new THREE.CanvasTexture(a.element)
  const b = canvas(256, 256)
  b.context.fillStyle = '#777'
  b.context.fillRect(0, 0, 256, 256)
  b.context.lineWidth = 3
  const s = 16
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * s * 1.78 + (row % 2 ? s * 0.89 : 0)
      const cy = row * s * 1.524
      b.context.beginPath()
      for (let k = 0; k <= 6; k++) {
        const t = (k * Math.PI) / 3 + Math.PI / 6
        b.context.lineTo(cx + Math.cos(t) * s * 0.93, cy + Math.sin(t) * s * 0.93)
      }
      b.context.strokeStyle = '#111'
      b.context.stroke()
    }
  }
  const weave = new THREE.CanvasTexture(b.element)
  for (const t of [wear, weave]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }
  weave.repeat.set(3, 3)
  return {
    wear,
    weave,
    dispose() {
      wear.dispose()
      weave.dispose()
    },
  }
}

function textTexture(text: string, w: number, h: number, number: boolean) {
  const { element, context: c } = canvas(w, h)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#f3eee2'
  let size = h * (number ? 0.8 : 0.78)
  const font = () => (c.font = `900 ${number ? 'italic ' : ''}${size}px "Barlow Condensed", "Arial Narrow", sans-serif`)
  font()
  const width = c.measureText(text).width
  if (width > w * 0.9) {
    size *= (w * 0.9) / width
    font()
  }
  c.fillText(text, w / 2, h * (number ? 0.47 : 0.54))
  if (number) c.fillRect(w * 0.2, h * 0.9, w * 0.6, h * 0.035)
  // Chip the paint so the lettering belongs to the armour.
  c.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 46; i++) {
    const x = ((i * 73) % 97) / 97
    const y = ((i * 41) % 89) / 89
    c.fillRect(x * w, y * h, 1 + (i % 4) * 1.5, 1 + (i % 3))
  }
  const texture = new THREE.CanvasTexture(element)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export function visorColor(primary: THREE.Color) {
  const hsl = { h: 0, s: 0, l: 0 }
  primary.getHSL(hsl)
  const warm = hsl.h < 0.2 || hsl.h > 0.86
  return new THREE.Color(warm ? '#0cb4ff' : '#ff9a1f')
}

export type RobotMaterials = Record<MaterialKey, THREE.Material> & { glow: THREE.MeshBasicMaterial; armor: THREE.MeshPhysicalMaterial; ivory: THREE.MeshPhysicalMaterial }

function createMaterials(id: string, name: string, color: string, maps: SurfaceMaps): RobotMaterials {
  const primary = new THREE.Color(color)
  const both = { vertexColors: true, side: THREE.DoubleSide } as const
  const decal = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, metalness: 0.1, roughness: 0.5 } as const
  return {
    armor: new THREE.MeshPhysicalMaterial({ ...both, color: primary, metalness: 0.74, roughness: 0.44, roughnessMap: maps.wear, clearcoat: 0.9, clearcoatRoughness: 0.16, envMapIntensity: 1.15 }),
    dark: new THREE.MeshStandardMaterial({ ...both, color: '#2a2e35', metalness: 0.72, roughness: 0.62, roughnessMap: maps.wear, bumpMap: maps.weave, bumpScale: 0.9 }),
    ivory: new THREE.MeshPhysicalMaterial({ ...both, color: '#ddd5c3', metalness: 0.12, roughness: 0.5, roughnessMap: maps.wear, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ ...both, color: '#737c88', metalness: 0.95, roughness: 0.46, roughnessMap: maps.wear }),
    black: new THREE.MeshStandardMaterial({ ...both, color: '#0b0d11', metalness: 0.6, roughness: 0.38 }),
    glow: new THREE.MeshBasicMaterial({ color: visorColor(primary).multiplyScalar(2.8) }),
    number: new THREE.MeshStandardMaterial({ ...decal, map: textTexture(String((hash(id) % 98) + 1).padStart(2, '0'), 256, 256, true) }),
    nameplate: new THREE.MeshStandardMaterial({ ...decal, map: textTexture(name.toUpperCase(), 512, 96, false) }),
  }
}

/* ----------------------------------------------------------------- rig */

export class Robot {
  readonly root = new THREE.Group()
  readonly joints = {} as Record<JointName, THREE.Group>
  readonly materials: RobotMaterials
  readonly glowColor: THREE.Color

  constructor(
    geometry: RobotGeometry,
    maps: SurfaceMaps,
    readonly id: string,
    readonly name: string,
    readonly color: string,
  ) {
    this.materials = createMaterials(id, name, color, maps)
    this.glowColor = visorColor(new THREE.Color(color))
    const joint = (key: JointName, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const group = new THREE.Group()
      group.position.set(x, y, z)
      for (const [material, g] of Object.entries(geometry[key]) as [MaterialKey, THREE.BufferGeometry][]) {
        const mesh = new THREE.Mesh(g, this.materials[material])
        const solidPart = material !== 'glow' && material !== 'number' && material !== 'nameplate'
        mesh.castShadow = solidPart
        mesh.receiveShadow = solidPart
        group.add(mesh)
      }
      parent.add(group)
      this.joints[key] = group
      return group
    }
    const hips = joint('hips', this.root, 0, RIG.hipHeight)
    const spine = joint('spine', hips, 0, RIG.spineY)
    const torso = joint('chest', spine, 0, RIG.chestY)
    joint('head', torso, 0, RIG.neckY + 0.065, 0.012)
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1
      const [sx, sy, sz] = RIG.shoulder
      joint(`pad${side}`, torso, s * (sx + 0.03), sy + 0.02, sz)
      const arm = joint(`arm${side}`, torso, s * sx, sy, sz)
      const fore = joint(`fore${side}`, arm, 0, -RIG.upperArm)
      joint(`hand${side}`, fore, 0, -RIG.foreArm)
      const leg = joint(`leg${side}`, hips, s * RIG.hip[0], RIG.hip[1], RIG.hip[2])
      const lower = joint(`shin${side}`, leg, 0, -RIG.thigh)
      joint(`foot${side}`, lower, 0, -RIG.shin)
    }
  }

  dispose() {
    for (const material of Object.values(this.materials)) {
      if (material instanceof THREE.MeshStandardMaterial && (material === this.materials.number || material === this.materials.nameplate)) material.map?.dispose()
      material.dispose()
    }
    this.root.removeFromParent()
  }
}
