/** Key poses and inverse kinematics. Hands and feet are targets in fighter space: +z ahead, +x to its left. */
import * as THREE from 'three'
import { RIG, type Robot } from './robot'
import type { Vec3 } from './sculpt'

const KEYS = [
  'hip', // offset of the pelvis from its standing height
  'hipR',
  'chestR',
  'headR',
  'handL',
  'handR',
  'elbowL', // pole directions
  'elbowR',
  'wristL',
  'wristR',
  'footL',
  'footR',
  'footLR',
  'footRR',
  'kneeL',
  'kneeR',
  'follow', // x and y: how much the left and right foot follow the shin instead of the floor
] as const
type Key = (typeof KEYS)[number]
type PoseInput = Partial<Record<Key, Vec3>>
type Pose = Float32Array
const SIZE = KEYS.length * 3
const offset = Object.fromEntries(KEYS.map((k, i) => [k, i * 3])) as Record<Key, number>

const GUARD: Record<Key, Vec3> = {
  hip: [0, -0.075, 0.0],
  hipR: [0.06, -0.42, 0],
  chestR: [0.12, -0.16, 0],
  headR: [0.02, 0.5, 0],
  handL: [0.19, 1.4, 0.5],
  handR: [-0.2, 1.39, 0.33],
  elbowL: [0.6, -1, -0.1],
  elbowR: [-0.75, -1, -0.1],
  wristL: [0, 0.25, 0],
  wristR: [0, -0.25, 0],
  footL: [0.2, 0.09, 0.24],
  footR: [-0.23, 0.09, -0.24],
  footLR: [0, 0.02, 0],
  footRR: [0, -0.75, 0],
  kneeL: [0.12, 0, 1],
  kneeR: [-0.5, 0, 1],
  follow: [0, 0, 0],
}

function pose(input: PoseInput, base?: Pose): Pose {
  const result = new Float32Array(SIZE)
  if (base) result.set(base)
  for (const key of KEYS) {
    const value = input[key] ?? (base ? undefined : GUARD[key])
    if (value) result.set(value, offset[key])
  }
  return result
}
const guard = pose({})
const from = (input: PoseInput) => pose(input, guard)

interface Clip {
  /** Seconds, pose. The first key is always the pose the fighter was already in. */
  keys: [number, Pose][]
  loop?: boolean
  /** Contact time, used for the weight shift accent. */
  hold?: boolean
}

const heroPose = from({
  hip: [0, -0.06, 0],
  hipR: [0.02, -0.3, 0],
  chestR: [0.03, -0.1, 0],
  headR: [0.05, 0.42, 0],
  handL: [0.35, 1.36, 0.44],
  handR: [-0.36, 1.35, 0.32],
  elbowL: [0.75, -1, -0.25],
  elbowR: [-0.9, -1, -0.2],
  wristL: [0, 0.75, 0],
  wristR: [0, -0.75, 0],
  footL: [0.29, 0.09, 0.2],
  footR: [-0.32, 0.09, -0.16],
  footLR: [0, 0.3, 0],
})

const jab: Clip = {
  keys: [
    [0.07, from({ hipR: [0.06, -0.3, 0], handL: [0.2, 1.38, 0.4], hip: [0, -0.09, -0.02] })],
    [0.17, from({ hip: [0.02, -0.12, 0.12], hipR: [0.1, -0.72, 0], chestR: [0.14, -0.38, 0], headR: [0.05, 0.95, 0], handL: [0.04, 1.5, 0.85], elbowL: [0.7, -0.7, 0], wristL: [0, 1.3, 0], footL: [0.19, 0.09, 0.34] })],
    [0.23, from({ hip: [0.02, -0.12, 0.12], hipR: [0.1, -0.7, 0], chestR: [0.14, -0.36, 0], headR: [0.05, 0.92, 0], handL: [0.04, 1.5, 0.83], elbowL: [0.7, -0.7, 0], wristL: [0, 1.3, 0], footL: [0.19, 0.09, 0.34] })],
    [0.46, guard],
  ],
}
const cross: Clip = {
  keys: [
    [0.09, from({ hip: [-0.04, -0.1, -0.04], hipR: [0.05, -0.62, 0], chestR: [0.1, -0.3, 0], handR: [-0.24, 1.36, 0.2] })],
    [0.21, from({ hip: [0.04, -0.15, 0.16], hipR: [0.14, 0.38, 0], chestR: [0.2, 0.5, 0.04], headR: [0, -0.75, 0], handR: [-0.02, 1.5, 0.94], elbowR: [-0.8, -0.5, 0], wristR: [0, -1.4, 0], handL: [0.24, 1.42, 0.34], footRR: [0.5, -0.1, 0], footR: [-0.21, 0.13, -0.18] })],
    [0.28, from({ hip: [0.04, -0.15, 0.16], hipR: [0.14, 0.36, 0], chestR: [0.2, 0.48, 0.04], headR: [0, -0.72, 0], handR: [-0.02, 1.49, 0.92], elbowR: [-0.8, -0.5, 0], wristR: [0, -1.4, 0], handL: [0.24, 1.42, 0.34], footRR: [0.5, -0.1, 0], footR: [-0.21, 0.13, -0.18] })],
    [0.56, guard],
  ],
}
const hook: Clip = {
  keys: [
    [0.11, from({ hip: [0.06, -0.13, 0], hipR: [0.06, 0.05, 0], chestR: [0.12, 0.25, 0], headR: [0, -0.2, 0], handL: [0.5, 1.38, 0.24], elbowL: [1, 0, -0.3] })],
    [0.24, from({ hip: [-0.02, -0.12, 0.12], hipR: [0.08, -0.85, 0], chestR: [0.1, -0.62, -0.05], headR: [0, 1.15, 0], handL: [-0.06, 1.52, 0.66], elbowL: [1, 0.15, 0.1], wristL: [0, 0.5, 0], footLR: [0.35, -0.6, 0], footL: [0.2, 0.12, 0.28] })],
    [0.32, from({ hip: [-0.02, -0.12, 0.12], hipR: [0.08, -0.95, 0], chestR: [0.1, -0.7, -0.05], headR: [0, 1.2, 0], handL: [-0.2, 1.5, 0.55], elbowL: [1, 0.1, 0.1], wristL: [0, 0.5, 0], footLR: [0.35, -0.6, 0], footL: [0.2, 0.12, 0.28] })],
    [0.62, guard],
  ],
}
const uppercut: Clip = {
  keys: [
    [0.13, from({ hip: [-0.06, -0.24, 0.02], hipR: [0.2, -0.55, 0], chestR: [0.3, -0.25, -0.15], headR: [-0.3, 0.6, 0], handR: [-0.22, 1.0, 0.28], elbowR: [-0.5, -0.6, -1] })],
    [0.27, from({ hip: [0.03, -0.01, 0.16], hipR: [-0.04, 0.32, 0], chestR: [-0.12, 0.42, 0.08], headR: [0.12, -0.6, 0], handR: [-0.02, 1.66, 0.56], elbowR: [-0.3, -1, 0.2], wristR: [0, 0.9, 0], footRR: [0.5, -0.1, 0], footR: [-0.2, 0.14, -0.14] })],
    [0.36, from({ hip: [0.03, 0, 0.15], hipR: [-0.06, 0.34, 0], chestR: [-0.14, 0.42, 0.08], headR: [0.12, -0.6, 0], handR: [0.02, 1.76, 0.45], elbowR: [-0.3, -1, 0.3], wristR: [0, 0.9, 0], footRR: [0.5, -0.1, 0], footR: [-0.2, 0.14, -0.14] })],
    [0.68, guard],
  ],
}
const roundhouse: Clip = {
  keys: [
    [0.15, from({ hip: [0.12, -0.02, 0.06], hipR: [-0.05, 0.25, 0.12], chestR: [0.05, 0.05, -0.1], headR: [0.05, -0.2, 0], footR: [-0.34, 0.62, 0.14], follow: [0, 1, 0], footLR: [0, 0.8, 0], kneeR: [-0.5, 0.5, 1] })],
    [0.3, from({ hip: [0.16, 0.0, 0.1], hipR: [-0.3, 1.0, 0.42], chestR: [0.12, -0.2, -0.2], headR: [0.1, -0.55, -0.1], footR: [0.0, 1.38, 0.86], footRR: [0.9, 0.9, 0], follow: [0, 1, 0], footLR: [0, 1.5, 0], kneeR: [-1, 0.5, 0.3], handR: [-0.46, 1.12, -0.12], elbowR: [-1, -0.4, -0.5], handL: [0.24, 1.42, 0.34] })],
    [0.38, from({ hip: [0.15, 0.0, 0.1], hipR: [-0.3, 1.12, 0.42], chestR: [0.12, -0.2, -0.2], headR: [0.1, -0.6, -0.1], footR: [0.2, 1.34, 0.8], follow: [0, 1, 0], footLR: [0, 1.6, 0], kneeR: [-1, 0.5, 0.3], handR: [-0.48, 1.08, -0.14], elbowR: [-1, -0.4, -0.5], handL: [0.24, 1.42, 0.34] })],
    [0.56, from({ hip: [0.08, -0.03, 0.05], hipR: [-0.05, 0.3, 0.1], footR: [-0.24, 0.55, 0.26], follow: [0, 1, 0], footLR: [0, 0.6, 0] })],
    [0.82, guard],
  ],
}
const frontKick: Clip = {
  keys: [
    [0.14, from({ hip: [0.1, -0.03, 0.04], hipR: [-0.08, -0.05, 0.05], headR: [0.1, 0.15, 0], footR: [-0.1, 0.62, 0.22], follow: [0, 1, 0], kneeR: [0, 0.6, 1] })],
    [0.27, from({ hip: [0.1, 0.0, 0.14], hipR: [-0.34, 0.2, 0.05], chestR: [-0.02, -0.1, 0], headR: [0.3, -0.05, 0], footR: [-0.03, 1.12, 0.92], follow: [0, 1, 0], kneeR: [0, 0.6, 1], footLR: [0.12, 0.4, 0] })],
    [0.36, from({ hip: [0.1, 0.0, 0.14], hipR: [-0.34, 0.2, 0.05], chestR: [-0.02, -0.1, 0], headR: [0.3, -0.05, 0], footR: [-0.03, 1.12, 0.9], follow: [0, 1, 0], kneeR: [0, 0.6, 1], footLR: [0.12, 0.4, 0] })],
    [0.52, from({ hip: [0.08, -0.03, 0.05], footR: [-0.12, 0.55, 0.24], follow: [0, 1, 0] })],
    [0.78, guard],
  ],
}
const special: Clip = {
  keys: [
    [0.26, from({ hip: [-0.08, -0.3, -0.12], hipR: [0.22, -0.85, 0], chestR: [0.22, -0.5, 0], headR: [-0.2, 1.1, 0], handR: [-0.46, 1.06, -0.2], elbowR: [-0.4, 0.2, -1], handL: [0.16, 1.32, 0.5] })],
    [0.42, from({ hip: [-0.08, -0.32, -0.12], hipR: [0.22, -0.9, 0], chestR: [0.22, -0.55, 0], headR: [-0.2, 1.15, 0], handR: [-0.47, 1.04, -0.22], elbowR: [-0.4, 0.2, -1], handL: [0.16, 1.32, 0.5] })],
    [0.56, from({ hip: [0.05, 0.12, 0.34], hipR: [0.12, 0.6, 0], chestR: [0.18, 0.55, 0.05], headR: [0.05, -1.05, 0], handR: [0.0, 1.66, 1.18], elbowR: [-0.9, -0.1, 0], wristR: [0, -1.4, 0], handL: [0.4, 1.2, 0.06], elbowL: [1, -0.4, -0.6], footL: [0.17, 0.24, 0.5], footR: [-0.2, 0.42, -0.42], footRR: [1, -0.1, 0], follow: [0, 0.6, 0] })],
    [0.72, from({ hip: [0.05, -0.18, 0.3], hipR: [0.2, 0.6, 0], chestR: [0.25, 0.5, 0.05], headR: [-0.1, -0.95, 0], handR: [0.06, 1.3, 1.08], elbowR: [-0.9, -0.2, 0], wristR: [0, -1.4, 0], handL: [0.4, 1.2, 0.1], elbowL: [1, -0.4, -0.6], footL: [0.18, 0.09, 0.6], footR: [-0.2, 0.13, -0.24], footRR: [0.5, -0.1, 0] })],
    [1.12, guard],
  ],
}
const hits: Clip[] = [
  {
    keys: [
      [0.06, from({ hip: [0, -0.1, -0.12], hipR: [-0.12, -0.2, 0], chestR: [-0.2, 0.22, 0.08], headR: [-0.62, 0.0, 0.16], handL: [0.34, 1.3, 0.4], handR: [-0.36, 1.26, 0.2], footR: [-0.24, 0.09, -0.34] })],
      [0.2, from({ hip: [0, -0.14, -0.14], hipR: [-0.04, -0.3, 0], chestR: [0.05, 0.1, 0.04], headR: [-0.2, 0.2, 0.08], handL: [0.3, 1.3, 0.38], handR: [-0.32, 1.28, 0.24], footR: [-0.24, 0.09, -0.36] })],
      [0.46, guard],
    ],
  },
  {
    keys: [
      [0.06, from({ hip: [-0.06, -0.12, -0.08], hipR: [0, 0.05, -0.08], chestR: [0.02, 0.46, -0.16], headR: [-0.1, 0.95, -0.42], handL: [0.3, 1.34, 0.4], handR: [-0.42, 1.24, 0.16] })],
      [0.22, from({ hip: [-0.05, -0.15, -0.08], hipR: [0.02, -0.15, -0.04], chestR: [0.12, 0.2, -0.08], headR: [0, 0.6, -0.18], handL: [0.26, 1.34, 0.4], handR: [-0.34, 1.28, 0.2] })],
      [0.48, guard],
    ],
  },
  {
    keys: [
      [0.07, from({ hip: [0, -0.2, -0.18], hipR: [0.3, -0.35, 0], chestR: [0.5, -0.1, 0], headR: [0.2, 0.4, 0], handL: [0.24, 1.08, 0.36], handR: [-0.22, 1.05, 0.26] })],
      [0.24, from({ hip: [0, -0.2, -0.14], hipR: [0.2, -0.38, 0], chestR: [0.34, -0.12, 0], headR: [0.0, 0.45, 0], handL: [0.24, 1.18, 0.38], handR: [-0.22, 1.14, 0.28] })],
      [0.54, guard],
    ],
  },
]
const highGuard: Clip = {
  hold: true,
  keys: [[0.13, from({ hip: [0, -0.16, -0.03], hipR: [0.12, -0.3, 0], chestR: [0.24, -0.08, 0], headR: [0.14, 0.36, 0], handL: [0.115, 1.42, 0.32], handR: [-0.125, 1.42, 0.3], elbowL: [0.35, -1, 0.35], elbowR: [-0.4, -1, 0.35], wristL: [0, 0.5, 0], wristR: [0, -0.5, 0] })]],
}
const dodges: Clip[] = [1, -1].map((s) => ({
  keys: [
    [0.13, from({ hip: [s * 0.2, -0.27, 0.0], hipR: [0.12, -0.42 + s * 0.2, -s * 0.16], chestR: [0.26, s * 0.12, -s * 0.36], headR: [-0.2, 0.42 - s * 0.25, s * 0.22], handL: [0.19 + s * 0.3, 1.16, 0.4], handR: [-0.17 + s * 0.3, 1.16, 0.3] })],
    [0.32, from({ hip: [s * 0.17, -0.32, 0.03], hipR: [0.16, -0.42 + s * 0.1, -s * 0.12], chestR: [0.3, 0, -s * 0.26], headR: [-0.26, 0.42, s * 0.14], handL: [0.19 + s * 0.24, 1.1, 0.42], handR: [-0.17 + s * 0.24, 1.1, 0.32] })],
    [0.58, guard],
  ] as [number, Pose][],
}))
const lying: PoseInput = {
  hip: [0.04, -0.79, -0.62],
  hipR: [-1.5, -0.14, 0],
  chestR: [-0.04, 0.08, 0.05],
  headR: [0.12, 0.5, 0.1],
  handL: [0.72, 0.11, -0.88],
  handR: [-0.66, 0.11, -1.12],
  elbowL: [1, 0.3, 0.3],
  elbowR: [-1, 0.3, -0.2],
  footL: [0.3, 0.1, 0.2],
  footR: [-0.2, 0.09, -0.14],
  footLR: [-0.9, 0.7, 0],
  footRR: [0, -0.35, 0],
  kneeL: [0.6, 1, 0.3],
  kneeR: [-0.4, 1, 0.3],
}
const ko: Clip = {
  hold: true,
  keys: [
    [0.09, from({ hip: [0, -0.06, -0.14], hipR: [-0.25, -0.1, 0], chestR: [-0.35, 0.3, 0.1], headR: [-0.75, 0.1, 0.25], handL: [0.5, 1.25, 0.32], handR: [-0.52, 1.2, 0.2] })],
    [0.34, from({ hip: [0, -0.3, -0.3], hipR: [-0.6, -0.1, 0], chestR: [-0.2, 0.2, 0.1], headR: [0.1, 0.2, 0.2], handL: [0.62, 1.1, 0.2], handR: [-0.62, 1.05, 0.05], elbowL: [1, -0.5, -0.3], elbowR: [-1, -0.5, -0.3], footL: [0.24, 0.12, 0.26], footLR: [-0.4, 0.3, 0] })],
    [0.62, from({ ...lying, headR: [-0.2, 0.3, 0.1], footL: [0.28, 0.32, 0.26], handL: [0.72, 0.34, -0.8], handR: [-0.66, 0.4, -1.0] })],
    [0.74, from({ ...lying, hip: [0.04, -0.735, -0.63], hipR: [-1.42, -0.14, 0], headR: [0.25, 0.4, 0.1] })],
    [0.92, from(lying)],
  ],
}
const victory: Clip = {
  loop: true,
  keys: [
    [0.35, from({ hip: [0, -0.02, 0], hipR: [0, 0, 0], chestR: [-0.14, 0, 0], headR: [-0.22, 0, 0], handL: [0.4, 1.9, 0.12], handR: [-0.4, 1.92, 0.12], elbowL: [1, -0.4, 0.3], elbowR: [-1, -0.4, 0.3], wristL: [0, 1.4, 0], wristR: [0, -1.4, 0], footL: [0.24, 0.09, 0.05], footR: [-0.24, 0.09, -0.05], footLR: [0, 0.25, 0], footRR: [0, -0.25, 0] })],
    [0.95, from({ hip: [0, -0.07, 0], hipR: [0, 0.1, 0], chestR: [-0.02, 0.1, 0], headR: [-0.05, 0, 0], handL: [0.48, 1.76, 0.16], handR: [-0.46, 1.78, 0.16], elbowL: [1, -0.5, 0.3], elbowR: [-1, -0.5, 0.3], wristL: [0, 1.4, 0], wristR: [0, -1.4, 0], footL: [0.24, 0.09, 0.05], footR: [-0.24, 0.09, -0.05], footLR: [0, 0.25, 0], footRR: [0, -0.25, 0] })],
  ],
}
const grapple: Clip = {
  loop: true,
  keys: [
    [0.22, from({ hip: [0.02, -0.26, 0.1], hipR: [0.34, -0.2, 0], chestR: [0.3, -0.05, 0.08], headR: [-0.3, 0.3, 0.1], handL: [0.2, 1.36, 0.76], handR: [-0.18, 1.18, 0.74], elbowL: [1, -0.4, 0], elbowR: [-1, -0.5, 0], wristL: [0, 0.9, 0], wristR: [0, -0.9, 0], footL: [0.26, 0.09, 0.3], footR: [-0.28, 0.13, -0.42], footRR: [0.4, -0.4, 0] })],
    [0.72, from({ hip: [-0.05, -0.22, 0.15], hipR: [0.3, 0.02, 0], chestR: [0.34, 0.12, -0.08], headR: [-0.3, 0, -0.1], handL: [0.17, 1.42, 0.78], handR: [-0.24, 1.28, 0.74], elbowL: [1, -0.4, 0], elbowR: [-1, -0.5, 0], wristL: [0, 0.9, 0], wristR: [0, -0.9, 0], footL: [0.26, 0.09, 0.32], footR: [-0.28, 0.13, -0.4], footRR: [0.4, -0.4, 0] })],
    [1.2, from({ hip: [0.05, -0.25, 0.09], hipR: [0.36, -0.28, 0], chestR: [0.3, -0.12, 0.1], headR: [-0.3, 0.4, 0.1], handL: [0.22, 1.32, 0.74], handR: [-0.16, 1.16, 0.78], elbowL: [1, -0.4, 0], elbowR: [-1, -0.5, 0], wristL: [0, 0.9, 0], wristR: [0, -0.9, 0], footL: [0.26, 0.09, 0.3], footR: [-0.28, 0.13, -0.42], footRR: [0.4, -0.4, 0] })],
  ],
}
const punches = [jab, cross, hook, uppercut]
const kicks = [roundhouse, frontKick]

const X = new THREE.Vector3()
const Y = new THREE.Vector3()
const Z = new THREE.Vector3()
const T = new THREE.Vector3()
const P = new THREE.Vector3()
const U = new THREE.Vector3()
const Q = new THREE.Quaternion()
const Q2 = new THREE.Quaternion()
const E = new THREE.Euler()
const M = new THREE.Matrix4()
const M2 = new THREE.Matrix4()
const V1 = new THREE.Vector3()
const IDENTITY = new THREE.Quaternion()

/** Rotation part of an ordered chain of joints, relative to the fighter root. */
function chainQuaternion(joint: THREE.Object3D, root: THREE.Object3D, out: THREE.Quaternion) {
  out.copy(joint.quaternion)
  let node = joint.parent
  while (node && node !== root) {
    out.premultiply(node.quaternion)
    node = node.parent
  }
  return out
}

function chainMatrix(joint: THREE.Object3D, root: THREE.Object3D, out: THREE.Matrix4) {
  out.identity()
  let node: THREE.Object3D | null = joint
  while (node && node !== root) {
    node.updateMatrix()
    out.premultiply(node.matrix)
    node = node.parent
  }
  return out
}

/** bend = -1 folds the lower bone forwards (elbow), +1 backwards (knee). */
function solveLimb(root: THREE.Object3D, upper: THREE.Group, lower: THREE.Group, a: number, b: number, target: THREE.Vector3, pole: THREE.Vector3, bend: 1 | -1) {
  const parent = upper.parent
  if (!parent) return
  chainMatrix(parent, root, M2).invert()
  T.copy(target).applyMatrix4(M2).sub(upper.position)
  P.copy(pole).transformDirection(M2)
  const distance = THREE.MathUtils.clamp(T.length(), Math.abs(a - b) + 0.02, a + b - 0.003)
  T.normalize()
  P.addScaledVector(T, -P.dot(T))
  if (P.lengthSq() < 1e-6) P.set(0, 0, bend).addScaledVector(T, -T.z * bend)
  P.normalize()
  const angle = Math.acos(THREE.MathUtils.clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1))
  U.copy(T).multiplyScalar(Math.cos(angle)).addScaledVector(P, Math.sin(angle)).normalize()
  Y.copy(U).negate()
  Z.copy(P).addScaledVector(U, -P.dot(U)).normalize().multiplyScalar(bend)
  X.crossVectors(Y, Z)
  upper.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z))
  const inner = Math.acos(THREE.MathUtils.clamp((a * a + b * b - distance * distance) / (2 * a * b), -1, 1))
  lower.rotation.set(bend * (Math.PI - inner), 0, 0)
}

const ease = (t: number) => t * t * (3 - 2 * t)

export class Motion {
  private current = pose({})
  private start = pose({})
  private clip: Clip | null = null
  private time = 0
  private action = ''
  private count = 0
  private stride = 0
  private moving = 0
  private phase: number
  private lastHit?: number

  constructor(
    private robot: Robot,
    private hero: boolean,
    seed: number,
  ) {
    this.phase = seed * 1.7
    if (hero) this.current.set(heroPose)
    this.count = seed
  }

  /** Starts a clip when the action changes, or when a new hit lands during the same reaction. */
  play(action: string, hitId?: number) {
    const newHit = action === 'hit' && hitId !== this.lastHit
    this.lastHit = hitId
    if (action === this.action && !newHit) return
    this.action = action
    this.time = 0
    this.start.set(this.current)
    this.clip = this.pick(action)
  }

  private pick(action: string): Clip | null {
    const next = <T>(list: T[]) => list[this.count++ % list.length]
    switch (action) {
      case 'punch':
        return next(punches)
      case 'kick':
        return next(kicks)
      case 'hit':
        return next(hits)
      case 'dodge':
        return next(dodges)
      case 'guard':
        return highGuard
      case 'special':
        return special
      case 'ko':
        return ko
      case 'victory':
        return victory
      case 'grapple':
        return grapple
      default:
        return null
    }
  }

  /** velocity is in fighter space, metres per second. */
  update(dt: number, clock: number, vx: number, vz: number, reduced: boolean) {
    this.time += dt
    const base = this.hero ? heroPose : guard
    const p = this.current
    const clip = this.clip
    if (clip) {
      const end = clip.keys[clip.keys.length - 1][0]
      let t = this.time
      if (clip.loop && t > end) {
        // After the opening move, sway between the remaining keys.
        const first = clip.keys[0][0]
        const span = end - first
        const cycle = ((t - end) / span) % 2
        t = first + span * (cycle < 1 ? 1 - ease(cycle) : ease(cycle - 1))
      } else if (!clip.hold && !clip.loop && t > end + 0.12 && (this.action === 'punch' || this.action === 'kick')) {
        // A sustained attack state keeps throwing combinations.
        this.time = 0
        t = 0
        this.start.set(p)
        this.clip = this.pick(this.action)
      }
      const keys = (this.clip ?? clip).keys
      let i = 0
      while (i < keys.length - 1 && t > keys[i][0]) i++
      const previous = i === 0 ? this.start : keys[i - 1][1]
      const t0 = i === 0 ? 0 : keys[i - 1][0]
      const k = THREE.MathUtils.clamp((t - t0) / (keys[i][0] - t0), 0, 1)
      const w = clip.loop ? ease(k) : i === keys.length - 1 && !clip.hold ? ease(k) : 1 - (1 - k) ** 2.2
      for (let n = 0; n < SIZE; n++) p[n] = previous[n] + (keys[i][1][n] - previous[n]) * w
    } else {
      const w = 1 - Math.exp(-dt * 12)
      for (let n = 0; n < SIZE; n++) p[n] += (base[n] - p[n]) * w
    }
    this.apply(p, dt, clock, vx, vz, reduced)
  }

  private apply(p: Pose, dt: number, clock: number, vx: number, vz: number, reduced: boolean) {
    const { joints, root } = this.robot
    const get = (key: Key, out: THREE.Vector3) => out.fromArray(p, offset[key])
    const speed = Math.hypot(vx, vz)
    const grounded = !this.clip
    this.moving += ((grounded ? Math.min(1, speed / 0.7) : 0) - this.moving) * (1 - Math.exp(-dt * 10))
    this.stride += dt * (3.6 + speed * 3.2)
    const life = this.action === 'ko' ? 0 : reduced ? (this.hero ? 0 : 0.35) : 1
    const breath = Math.sin(clock * 2.1 + this.phase) * life
    const bounce = this.hero ? 0 : Math.abs(Math.sin(clock * 4.4 + this.phase)) * 0.018 * life * (1 - this.moving)
    const sway = Math.sin(clock * 1.25 + this.phase) * life
    const step = this.moving

    get('hip', V1)
    joints.hips.position.set(V1.x + sway * 0.014, RIG.hipHeight + V1.y + breath * 0.006 + bounce - step * (0.02 + Math.abs(Math.sin(this.stride)) * 0.025), V1.z)
    get('hipR', V1)
    joints.hips.quaternion.setFromEuler(E.set(V1.x, V1.y + Math.sin(this.stride) * 0.1 * step, V1.z + sway * 0.012, 'YXZ'))
    get('chestR', V1)
    E.set((V1.x + breath * 0.012) * 0.5, (V1.y - Math.sin(this.stride) * 0.12 * step) * 0.5, V1.z * 0.5, 'YXZ')
    joints.spine.quaternion.setFromEuler(E)
    joints.chest.quaternion.copy(joints.spine.quaternion)
    get('headR', V1)
    joints.head.quaternion.setFromEuler(E.set(V1.x - breath * 0.01, V1.y + sway * 0.03, V1.z, 'YXZ'))

    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1
      get(`hand${side}`, V1)
      V1.y += breath * 0.009 + Math.sin(clock * 4.4 + this.phase + s) * 0.008 * life * (this.hero ? 0.3 : 1)
      V1.z += Math.sin(clock * 2.2 + this.phase + s * 1.2) * 0.012 * life
      V1.x += sway * 0.01
      solveLimb(root, joints[`arm${side}`], joints[`fore${side}`], RIG.upperArm, RIG.foreArm, V1, get(`elbow${side}`, new THREE.Vector3()), -1)
      get(`wrist${side}`, V1)
      joints[`hand${side}`].rotation.set(V1.x, V1.y, V1.z)
      joints[`pad${side}`].quaternion.slerpQuaternions(IDENTITY, joints[`arm${side}`].quaternion, 0.34)

      get(`foot${side}`, V1)
      const cycle = this.stride + (s > 0 ? 0 : Math.PI)
      const reach = Math.min(0.2, 0.08 + speed * 0.09) * step
      const lift = Math.max(0, Math.cos(cycle)) * step
      if (speed > 0.01) {
        V1.x += (vx / speed) * Math.sin(cycle) * reach
        V1.z += (vz / speed) * Math.sin(cycle) * reach
      }
      V1.y += lift * 0.1
      solveLimb(root, joints[`leg${side}`], joints[`shin${side}`], RIG.thigh, RIG.shin, V1, get(`knee${side}`, new THREE.Vector3()), 1)
      const follow = p[offset.follow + (s > 0 ? 0 : 1)]
      get(`foot${side}R`, V1)
      E.set(V1.x + lift * 0.35, V1.y, V1.z, 'YXZ')
      chainQuaternion(joints[`shin${side}`], root, Q).invert()
      Q2.setFromEuler(E).premultiply(Q)
      // An extended kick points the toes in line with the shin.
      Q.setFromEuler(E.set(0.75, 0, 0))
      joints[`foot${side}`].quaternion.slerpQuaternions(Q2, Q, follow)
    }
  }
}
