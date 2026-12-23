import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'

const initialized = RAPIER.init()
export async function fragments(scene: THREE.Scene) {
  await initialized
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(7, 0.05, 7).setTranslation(0, -0.05, 0))
  const geometry = new THREE.BoxGeometry(0.09, 0.025, 0.065)
  const steel = new THREE.MeshStandardMaterial({ color: 0xc7c8d0, metalness: 0.8, roughness: 0.27 })
  const pieces: { mesh: THREE.Mesh; body: RAPIER.RigidBody; life: number }[] = []
  let lag = 0
  return {
    burst(at: THREE.Vector3) {
      for (let i = 0; i < 4 && pieces.length < 32; i++) {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(at.x + (i - 1.5) * 0.1, at.y, at.z)
            .setLinvel(i - 1.5, 1 + Math.random() * 2, Math.random() * 4 - 2)
            .setAngvel({ x: 12, y: i * 4, z: 8 }),
        )
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.045, 0.0125, 0.0325).setRestitution(0.48),
          body,
        )
        const mesh = new THREE.Mesh(geometry, steel)
        mesh.position.copy(at)
        scene.add(mesh)
        pieces.push({ mesh, body, life: 2.6 })
      }
    },
    update(dt: number) {
      if (!pieces.length) return
      lag += dt
      while (lag >= 1 / 60) {
        world.step()
        lag -= 1 / 60
      }
      for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i]!
        piece.life -= dt
        const { mesh, body } = piece
        mesh.position.copy(body.translation())
        mesh.quaternion.copy(body.rotation())
        mesh.scale.setScalar(Math.min(1, Math.max(0, piece.life * 3)))
        if (piece.life <= 0) {
          scene.remove(mesh)
          world.removeRigidBody(body)
          pieces.splice(i, 1)
        }
      }
    },
    dispose() {
      for (const { mesh } of pieces) scene.remove(mesh)
      geometry.dispose()
      steel.dispose()
      world.free()
    },
  }
}
