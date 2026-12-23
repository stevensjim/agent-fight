import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BACKDROP, HERO_ANGLE, combatArena, heroStage, type Environment } from './environments'
import { Motion } from './motion'
import {
  Robot,
  VARIANTS,
  buildRobotGeometry,
  createSurfaceMaps,
  disposeRobotGeometry,
  type RobotGeometry,
  type SurfaceMaps,
} from './robot'
import { disposeTree } from './sculpt'
import { contactShadow, seeded, softDot } from './stage'

export type VisualFighter = {
  id: string
  name: string
  color: string
  x: number
  z: number
  yaw: number
  hp: number
  action: string
  variant?: number
  level?: number
  /** Life lost in the most recent hit received. */
  damage?: number
  /** Changes with every hit received. */
  hitId?: number
}

export interface EngineOptions {
  hero: boolean
  /** 0 low, 1 balanced, 2 high. */
  quality: number
}

interface Actor {
  data: VisualFighter
  variant: number
  robot: Robot
  motion: Motion
  shadow: THREE.Mesh
  yaw: number
  vx: number
  vz: number
  flash: number
}

interface Popup {
  element: HTMLSpanElement
  world: THREE.Vector3
  age: number
  drift: number
}

const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    base: { value: new THREE.Vector3() },
    hero: { value: 0 },
    time: { value: 0 },
  },
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 base; uniform float hero, time; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      vec3 col = vec3(texture2D(tDiffuse, vUv + c * 0.0016).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - c * 0.0016).b);
      float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(grey), col, 1.06);
      col = clamp(col, 0.0, 1.0);
      col += (hash(vUv * 913.0 + fract(time)) - 0.5) * 0.014;
      float combat = 1.0 - smoothstep(0.42, 0.95, length(c * vec2(1.0, 0.9))) * 0.55;
      // The hero canvas dissolves into the page colour on every side.
      vec2 q = abs(c) * 2.0;
      float edge = (1.0 - smoothstep(0.45, 1.0, q.x)) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(0.0, 0.09, 1.0 - vUv.y);
      edge *= 1.0 - smoothstep(0.75, 1.25, length(q * vec2(1.0, 0.85)));
      vec3 page = base + max(col, 0.0) * (1.0 - base);
      gl_FragColor = vec4(mix(col * combat, mix(base, page, edge), hero), 1.0);
    }`,
}

const SOFT_CLIP = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader:
    'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec3 c = texture2D(tDiffuse, vUv).rgb; float m = max(max(c.r, c.g), c.b); gl_FragColor = vec4(m > 1.5 ? c * ((1.5 + (m - 1.5) / (1.0 + (m - 1.5) * 0.28)) / m) : c, 1.0); }',
}

const DPR = [1, 1.5, 2]
const V = new THREE.Vector3()
const LOOK = new THREE.Vector3()
const POSITION = new THREE.Vector3()
const damp = THREE.MathUtils.damp

function shortest(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export class ArenaEngine {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private fragments?: Awaited<ReturnType<typeof import('./fragments').fragments>>
  private camera = new THREE.PerspectiveCamera(38, 1, 0.05, 600)
  private composer: EffectComposer
  private bloom: UnrealBloomPass | null = null
  private grade: ShaderPass
  private controls: OrbitControls
  private pmrem: THREE.PMREMGenerator
  private envTarget: THREE.WebGLRenderTarget | null = null
  private environment: Environment | null = null
  private timer = new THREE.Timer()
  private clock = 0
  private resolutionScale = 1
  private frameWindow = 0
  private frameCount = 0
  private maps: SurfaceMaps
  private shadowMap = softDot()
  private geometries = new Map<number, RobotGeometry>()
  private actors = new Map<string, Actor>()
  private order: string[] = []
  private popups: Popup[] = []
  private overlay: HTMLDivElement
  private resize: ResizeObserver
  private visibility: IntersectionObserver
  private onScreen = true
  private mode = 0
  private focus = 0
  private reduced = false
  private arena = -1
  private side = 1
  private cut = true
  private shake = 0
  private target = new THREE.Vector3(0, 1.1, 0)
  private sparks: { points: THREE.Points; velocity: Float32Array; life: Float32Array; next: number }
  private flash = new THREE.PointLight('#ffd9a8', 0, 5, 1.8)
  private disposed = false

  constructor(
    private container: HTMLElement,
    private options: EngineOptions,
  ) {
    const { hero, quality } = options
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    })
    const canvas = this.renderer.domElement
    canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none'
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.info.autoReset = false
    container.appendChild(canvas)
    this.overlay = document.createElement('div')
    this.overlay.setAttribute('aria-hidden', 'true')
    this.overlay.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
    container.appendChild(this.overlay)

    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.maps = createSurfaceMaps(seeded(11))
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: quality === 0 ? 0 : 4,
    })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    if (quality > 0) {
      // Tight speculars on polished armour can reach hundreds; cap them before they feed the bloom.
      this.composer.addPass(new ShaderPass(SOFT_CLIP))
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), hero ? 0.05 : 0.04, 0.35, 1.2)
      this.composer.addPass(this.bloom)
    }
    this.composer.addPass(new OutputPass())
    this.grade = new ShaderPass(GRADE)
    const hex = new THREE.Color().setStyle(BACKDROP, THREE.LinearSRGBColorSpace)
    this.grade.uniforms.base.value = new THREE.Vector3(hex.r, hex.g, hex.b)
    this.grade.uniforms.hero.value = hero ? 1 : 0
    this.composer.addPass(this.grade)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07
    this.controls.enablePan = false
    this.controls.minDistance = 2.6
    this.controls.maxDistance = 14
    this.controls.minPolarAngle = 0.25
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    if (hero) {
      this.controls.enableZoom = false
      this.controls.minPolarAngle = 1.32
      this.controls.maxPolarAngle = 1.62
      this.controls.rotateSpeed = 0.75
      canvas.style.touchAction = 'pan-y'
      canvas.style.cursor = 'grab'
    }

    const count = 220
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(count * 3).fill(-50), 3),
    )
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.055,
        map: this.shadowMap,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    points.frustumCulled = false
    this.sparks = {
      points,
      velocity: new Float32Array(count * 3),
      life: new Float32Array(count),
      next: 0,
    }
    this.scene.add(points, this.flash)

    if (hero) this.setEnvironment(heroStage(quality))
    else if (quality > 0) {
      void import('./fragments')
        .then((m) => m.fragments(this.scene))
        .then((effect) => {
          if (this.disposed) effect.dispose()
          else this.fragments = effect
        })
        .catch(() => console.warn('Efectos de física no disponibles.'))
    }
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(container)
    this.visibility = new IntersectionObserver(([entry]) => {
      this.onScreen = entry?.isIntersecting ?? true
    })
    this.visibility.observe(container)
    this.timer.connect(document)
    this.fit()
    this.renderer.setAnimationLoop((time) => this.frame(time))
  }

  setView(view: { camera: number; arena: number; focus: number; reduced: boolean }) {
    this.reduced = view.reduced
    this.focus = view.focus
    if (!this.options.hero && view.arena !== this.arena) {
      this.arena = view.arena
      this.setEnvironment(combatArena(view.arena, this.options.quality))
    }
    const mode = ((Math.trunc(view.camera) % 7) + 7) % 7
    if (mode !== this.mode) {
      this.mode = mode
      this.cut = true
    }
    this.controls.enabled = this.options.hero || this.mode === 5
    if (!this.options.hero) this.renderer.domElement.style.cursor = this.mode === 5 ? 'grab' : ''
  }

  setFighters(fighters: VisualFighter[]) {
    const wanted = this.options.hero ? fighters.slice(0, 1) : fighters
    const ids = new Set(wanted.map((f) => f.id))
    for (const [id, actor] of this.actors) if (!ids.has(id)) this.remove(id, actor)
    this.order = wanted.map((f) => f.id)
    wanted.forEach((data, index) => {
      const variant = (((data.variant ?? 0) % VARIANTS) + VARIANTS) % VARIANTS
      let actor = this.actors.get(data.id)
      if (
        actor &&
        (actor.robot.color !== data.color || actor.robot.name !== data.name || actor.variant !== variant)
      ) {
        this.remove(data.id, actor)
        actor = undefined
      }
      if (!actor) {
        actor = this.create(data, variant, index)
        this.actors.set(data.id, actor)
      }
      if (data.hitId !== undefined && data.hitId > (actor.data.hitId ?? 0)) this.impact(actor, data)
      // A jump this large is a corner reset, not a step: place the fighter and reframe.
      if (!this.options.hero && Math.hypot(data.x - actor.data.x, data.z - actor.data.z) > 1.2) {
        actor.robot.root.position.set(data.x, 0, data.z)
        actor.yaw = data.yaw
        actor.vx = actor.vz = 0
        if (this.mode !== 5) this.cut = true
      }
      actor.motion.play(data.action, data.hitId)
      // Copied, so callers may keep mutating their simulation objects.
      actor.data = { ...data }
    })
  }

  private create(data: VisualFighter, variant: number, index: number): Actor {
    let geometry = this.geometries.get(variant)
    if (!geometry) {
      geometry = buildRobotGeometry(variant)
      this.geometries.set(variant, geometry)
    }
    const robot = new Robot(geometry, this.maps, data.id, data.name, data.color)
    const shadow = contactShadow(this.shadowMap)
    const at = this.options.hero ? { x: 0, z: 0 } : data
    robot.root.position.set(at.x, 0, at.z)
    robot.root.rotation.y = data.yaw
    this.scene.add(robot.root, shadow)
    return {
      data: { ...data },
      variant,
      robot,
      motion: new Motion(robot, this.options.hero, index),
      shadow,
      yaw: data.yaw,
      vx: 0,
      vz: 0,
      flash: 0,
    }
  }

  private remove(id: string, actor: Actor) {
    actor.robot.dispose()
    actor.shadow.geometry.dispose()
    ;(actor.shadow.material as THREE.Material).dispose()
    actor.shadow.removeFromParent()
    this.actors.delete(id)
  }

  private impact(actor: Actor, data: VisualFighter) {
    const amount = data.damage ?? 0
    if (amount <= 0) return
    actor.flash = 1
    const at = actor.robot.joints.chest.getWorldPosition(new THREE.Vector3())
    // Contact is on the side that faces the attacker.
    at.add(V.set(Math.sin(actor.yaw), 0, Math.cos(actor.yaw)).multiplyScalar(0.28))
    at.y += 0.25
    if (!this.reduced) {
      this.shake = Math.min(1, this.shake + 0.25 + amount * 0.025)
      this.burst(at, Math.min(60, 18 + amount * 2), actor.robot.glowColor)
      this.flash.position.copy(at)
      this.flash.intensity = 26
      if (amount >= 10 || data.hp === 0) this.fragments?.burst(at)
    }
    const element = document.createElement('span')
    element.textContent = `-${Math.round(amount)}`
    const size = Math.min(56, 26 + amount * 1.2)
    element.style.cssText = `position:absolute;left:0;top:0;font:italic 900 ${size}px "Barlow Condensed","Arial Narrow",sans-serif;color:${amount >= 15 ? '#ffd24a' : '#fff'};text-shadow:0 2px 0 #7a0d14,0 0 14px rgba(255,40,50,.85);will-change:transform,opacity;opacity:0`
    this.overlay.appendChild(element)
    this.popups.push({
      element,
      world: at.clone().setY(at.y + 0.3),
      age: 0,
      drift: (this.popups.length % 3) - 1,
    })
    if (this.popups.length > 16) this.popups.shift()?.element.remove()
  }

  private burst(at: THREE.Vector3, count: number, tint: THREE.Color) {
    const s = this.sparks
    const position = s.points.geometry.getAttribute('position') as THREE.BufferAttribute
    const color = s.points.geometry.getAttribute('color') as THREE.BufferAttribute
    for (let n = 0; n < count; n++) {
      const i = s.next
      s.next = (s.next + 1) % s.life.length
      position.setXYZ(i, at.x, at.y, at.z)
      const a = Math.random() * Math.PI * 2
      const v = 1.2 + Math.random() * 3.6
      s.velocity[i * 3] = Math.cos(a) * v
      s.velocity[i * 3 + 1] = Math.random() * 3.6 - 0.4
      s.velocity[i * 3 + 2] = Math.sin(a) * v
      s.life[i] = 0.35 + Math.random() * 0.4
      if (n % 4 === 0) color.setXYZ(i, tint.r * 5, tint.g * 5, tint.b * 5)
      else color.setXYZ(i, 6, 3, 0.9)
    }
    color.needsUpdate = true
  }

  private setEnvironment(next: Environment) {
    if (this.environment) disposeTree(this.environment.group)
    this.envTarget?.dispose()
    this.environment = next
    this.scene.add(next.group)
    this.scene.background = next.background
    this.scene.fog = new THREE.Fog(next.background, ...next.fog)
    this.renderer.toneMappingExposure = next.exposure
    this.envTarget = this.pmrem.fromScene(next.studio, 0.025)
    this.scene.environment = this.envTarget.texture
    this.scene.environmentIntensity = this.options.hero ? 0.7 : 0.65
    disposeTree(next.studio)
    this.cut = true
  }

  private fit() {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    // Cap the total pixel count as well as the density, for very large displays.
    const ratio =
      Math.min(
        window.devicePixelRatio || 1,
        DPR[this.options.quality],
        Math.sqrt(5_000_000 / (width * height)),
      ) * this.resolutionScale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(width, height)
    this.bloom?.setSize((width * ratio) / 2, (height * ratio) / 2)
    this.camera.aspect = width / height
    if (this.options.hero) this.frameHero()
    else {
      this.camera.fov = width < height ? 58 : 40
      this.camera.updateProjectionMatrix()
    }
  }

  /** Fits head to shins in any aspect ratio while keeping the visitor's orbit angle. */
  private frameHero() {
    const camera = this.camera
    camera.fov = 27
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const distance = Math.max(0.93 / tan, 0.72 / (tan * camera.aspect)) + 0.25
    const target = this.controls.target
    const fresh = target.y === 0
    const angle = fresh ? HERO_ANGLE : this.controls.getAzimuthalAngle()
    const polar = fresh ? 1.53 : this.controls.getPolarAngle()
    target.set(0, 1.2, 0)
    camera.position.setFromSphericalCoords(distance, polar, angle).add(target)
    this.controls.minDistance = this.controls.maxDistance = distance
    camera.updateProjectionMatrix()
    this.controls.update()
  }

  private frame(time: number) {
    this.timer.update(time)
    if (!this.onScreen || this.disposed) return
    const dt = Math.min(0.05, this.timer.getDelta())
    this.clock += dt
    // Use long windows and separate thresholds to avoid repeated render-target allocations.
    this.frameWindow += dt
    this.frameCount++
    if (this.frameWindow >= 3) {
      const fps = this.frameCount / this.frameWindow
      const scale = THREE.MathUtils.clamp(
        this.resolutionScale + (fps < 28 ? -0.15 : fps > 54 ? 0.05 : 0),
        0.65,
        1,
      )
      this.frameWindow = this.frameCount = 0
      if (this.resolutionScale !== scale) {
        this.resolutionScale = scale
        this.fit()
      }
    }
    const ambient = this.reduced ? 0 : 1
    for (const actor of this.actors.values()) this.updateActor(actor, dt)
    this.environment?.tick(this.clock * ambient, dt * ambient)
    this.updateSparks(dt)
    this.fragments?.update(dt)
    if (this.options.hero) this.controls.update()
    else this.updateCamera(dt)
    this.environment?.look?.(this.camera)
    this.grade.uniforms.time.value = this.clock * ambient
    this.renderer.info.reset()
    this.composer.render(dt)
    this.updatePopups(dt)
  }

  private updateActor(actor: Actor, dt: number) {
    const { root, joints, materials, glowColor } = actor.robot
    const { data } = actor
    const px = root.position.x
    const pz = root.position.z
    if (!this.options.hero) {
      root.position.x = damp(px, data.x, 14, dt)
      root.position.z = damp(pz, data.z, 14, dt)
    }
    actor.yaw += shortest(actor.yaw, data.yaw) * (1 - Math.exp(-dt * 11))
    root.rotation.y = actor.yaw
    const inverse = dt > 0 ? 1 / dt : 0
    actor.vx = damp(actor.vx, (root.position.x - px) * inverse, 12, dt)
    actor.vz = damp(actor.vz, (root.position.z - pz) * inverse, 12, dt)
    const s = Math.sin(actor.yaw)
    const c = Math.cos(actor.yaw)
    actor.motion.update(
      dt,
      this.clock,
      actor.vx * c - actor.vz * s,
      actor.vx * s + actor.vz * c,
      this.reduced,
    )
    joints.hips.getWorldPosition(V)
    actor.shadow.position.set(V.x, 0.006, V.z)
    actor.flash = Math.max(0, actor.flash - dt * 5)
    let power = 2.8
    if (data.action === 'ko' || data.hp <= 0) power = 0.12
    else if (data.hp < 25 && !this.reduced)
      power = Math.sin(this.clock * 31) + Math.sin(this.clock * 13) > 1.1 ? 0.7 : 2.6
    if (data.action === 'special') power = 6
    materials.glow.color.copy(glowColor).multiplyScalar(power)
    const level = data.level ?? 1
    materials.ivory.color.set(
      level >= 100 ? '#bdfaff' : level >= 50 ? '#efb53c' : level >= 20 ? '#c1ccdc' : '#ddd5c3',
    )
    materials.ivory.metalness = level >= 20 ? 0.76 : 0.12
    const wear = 1 - data.hp / 100
    materials.armor.roughness = 0.44 + wear * 0.37
    materials.armor.color.set(actor.robot.color).multiplyScalar(1 - wear * 0.38)
    materials.armor.emissive.setRGB(1, 0.75, 0.6)
    materials.armor.emissiveIntensity = this.reduced ? 0 : actor.flash * 0.35
  }

  private updateSparks(dt: number) {
    const s = this.sparks
    const position = s.points.geometry.getAttribute('position') as THREE.BufferAttribute
    let live = false
    for (let i = 0; i < s.life.length; i++) {
      if (s.life[i] <= 0) continue
      live = true
      s.life[i] -= dt
      s.velocity[i * 3 + 1] -= 9 * dt
      const y = position.getY(i) + s.velocity[i * 3 + 1] * dt
      if (y < 0.02) s.velocity[i * 3 + 1] *= -0.4
      position.setXYZ(
        i,
        position.getX(i) + s.velocity[i * 3] * dt,
        s.life[i] <= 0 ? -50 : Math.max(0.02, y),
        position.getZ(i) + s.velocity[i * 3 + 2] * dt,
      )
    }
    if (live) position.needsUpdate = true
    this.flash.intensity *= Math.exp(-dt * 16)
  }

  private updateCamera(dt: number) {
    const actors = this.order.map((id) => this.actors.get(id)).filter((a): a is Actor => a !== undefined)
    const count = Math.max(1, this.order.length)
    const subject = actors[((Math.trunc(this.focus) % count) + count) % count]
    const centre = LOOK.set(0, 0, 0)
    for (const a of actors) centre.add(a.robot.root.position)
    centre.divideScalar(Math.max(1, actors.length))
    let spread = 0
    for (const a of actors) spread = Math.max(spread, a.robot.root.position.distanceTo(centre))
    if (this.mode === 5) {
      for (const a of actors) a.robot.joints.head.visible = true
      if (this.cut) {
        this.camera.position.set(4.6, 3.1, 6.6)
        this.controls.target.set(centre.x, 1, centre.z)
        this.cut = false
      }
      this.controls.update()
      return
    }
    const wide = Math.max(1, 1.25 / this.camera.aspect)
    let stiffness = 3.2
    const at = POSITION
    // The nearest opponent gives the subject's line of sight.
    let rival: Actor | undefined
    if (subject)
      for (const a of actors)
        if (
          a !== subject &&
          (!rival ||
            a.robot.root.position.distanceTo(subject.robot.root.position) <
              rival.robot.root.position.distanceTo(subject.robot.root.position))
        )
          rival = a
    const mode = subject ? this.mode : 6
    switch (mode) {
      case 1: {
        at.set(centre.x * 0.7, 1.5, centre.z + (4.6 + spread * 1.6) * wide)
        centre.y = 1.05
        break
      }
      case 2: {
        at.set(centre.x * 0.5, (8.2 + spread * 0.7) * wide, centre.z * 0.5 + 2.4)
        centre.y = 0.2
        break
      }
      case 3: {
        const yaw = subject.yaw
        at.copy(subject.robot.root.position)
        at.x += -Math.sin(yaw) * 2.7 * wide - Math.cos(yaw) * 0.85
        at.z += -Math.cos(yaw) * 2.7 * wide + Math.sin(yaw) * 0.85
        at.y = 2.05
        centre.copy(subject.robot.root.position)
        centre.x += Math.sin(yaw) * 1.6
        centre.z += Math.cos(yaw) * 1.6
        centre.y = 1.2
        stiffness = 6
        break
      }
      case 4: {
        subject.robot.joints.head.getWorldPosition(at)
        at.x += Math.sin(subject.yaw) * 0.2
        at.z += Math.cos(subject.yaw) * 0.2
        at.y += 0.13
        if (rival) rival.robot.joints.chest.getWorldPosition(centre).setY(centre.y + 0.15)
        else centre.set(at.x + Math.sin(subject.yaw) * 3, 1.3, at.z + Math.cos(subject.yaw) * 3)
        stiffness = this.reduced ? 7 : 22
        break
      }
      case 6: {
        at.set(8.4 * wide, 4.4, 9.2 * wide)
        centre.set(centre.x * 0.3, 0.7, centre.z * 0.3)
        break
      }
      default: {
        // Director: stay square to the exchange and never cross the line.
        if (rival) V.copy(rival.robot.root.position).sub(subject.robot.root.position).setY(0)
        else V.set(1, 0, 0)
        if (V.lengthSq() < 0.01) V.set(1, 0, 0)
        V.normalize()
        const nx = -V.z
        const nz = V.x
        // Every cut opens with the focused fighter on the left, matching the HUD.
        const current = this.cut
          ? 1
          : (this.camera.position.x - centre.x) * nx + (this.camera.position.z - centre.z) * nz
        if (Math.abs(current) > 0.6 || this.cut) this.side = current >= 0 ? 1 : -1
        const swing = this.reduced ? 0.25 : 0.25 + Math.sin(this.clock * 0.17) * 0.3
        const busy =
          !this.reduced && ['special', 'ko', 'victory', 'grapple'].includes(subject.data.action)
        const distance = (3.9 + spread * 1.55 + (busy ? -0.7 : 0)) * wide
        at.set(
          centre.x + (nx * this.side * Math.cos(swing) + V.x * Math.sin(swing)) * distance,
          1.55 + (this.reduced ? 0 : Math.sin(this.clock * 0.23) * 0.25) + spread * 0.18,
          centre.z + (nz * this.side * Math.cos(swing) + V.z * Math.sin(swing)) * distance,
        )
        centre.y = 1.05
      }
    }
    if (this.cut) {
      this.camera.position.copy(at)
      this.target.copy(centre)
      this.cut = false
    } else {
      const k = 1 - Math.exp(-dt * stiffness)
      this.camera.position.lerp(at, k)
      this.target.lerp(centre, 1 - Math.exp(-dt * (stiffness + 1.5)))
    }
    this.camera.lookAt(this.target)
    this.shake = Math.max(0, this.shake - dt * 3.2)
    if (this.shake > 0 && !this.reduced) {
      const k = this.shake * this.shake * 0.02
      this.camera.rotateX(Math.sin(this.clock * 71) * k)
      this.camera.rotateY(Math.sin(this.clock * 83 + 1) * k)
      this.camera.rotateZ(Math.sin(this.clock * 59 + 2) * k * 0.6)
    }
    // In first person the fighter's own helmet would block the lens.
    for (const a of actors) a.robot.joints.head.visible = !(mode === 4 && a === subject)
  }

  private updatePopups(dt: number) {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    this.popups = this.popups.filter((p) => {
      p.age += dt
      if (p.age > 1.1) {
        p.element.remove()
        return false
      }
      V.copy(p.world).project(this.camera)
      const rise = this.reduced ? 0 : (1 - (1 - p.age / 1.1) ** 3) * 74
      const punch = this.reduced ? 1 : 1 + Math.max(0, 1 - p.age * 8) * 0.8
      const x = (V.x * 0.5 + 0.5) * w + p.drift * 26 * (this.reduced ? 1 : p.age)
      const y = (-V.y * 0.5 + 0.5) * h - rise
      p.element.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${punch.toFixed(3)})`
      p.element.style.opacity = V.z > 1 ? '0' : String(Math.min(1, (1.1 - p.age) * 3))
      return true
    })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.resize.disconnect()
    this.visibility.disconnect()
    this.timer.dispose()
    this.controls.dispose()
    for (const [id, actor] of this.actors) this.remove(id, actor)
    if (this.environment) disposeTree(this.environment.group)
    disposeTree(this.sparks.points)
    this.fragments?.dispose()
    this.flash.dispose()
    this.geometries.forEach(disposeRobotGeometry)
    this.maps.dispose()
    this.shadowMap.dispose()
    this.envTarget?.dispose()
    this.pmrem.dispose()
    for (const pass of this.composer.passes) pass.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    // The canvas belongs to this engine, so its GPU context can be freed at once.
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
    this.overlay.remove()
  }
}
