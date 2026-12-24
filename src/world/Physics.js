import RAPIER from '@dimforge/rapier3d-compat'

const DEG = Math.PI / 180

// Física do quarto: tudo estático (caixas a partir dos colisores do GLB) + personagem cinemático.
export class Physics {
  static async create() {
    await RAPIER.init()
    return new Physics()
  }

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  }

  addStaticBoxes(colliders) {
    for (const { box } of colliders) {
      const cx = (box.min.x + box.max.x) / 2
      const cy = (box.min.y + box.max.y) / 2
      const cz = (box.min.z + box.max.z) / 2
      const desc = RAPIER.ColliderDesc.cuboid(
        (box.max.x - box.min.x) / 2,
        (box.max.y - box.min.y) / 2,
        (box.max.z - box.min.z) / 2,
      ).setTranslation(cx, cy, cz)
      this.world.createCollider(desc)
    }
  }

  createCharacter({ position, halfHeight, radius }) {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z),
    )
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body)
    const controller = this.world.createCharacterController(0.02)
    controller.enableAutostep(0.2, 0.15, false)
    controller.enableSnapToGround(0.25)
    controller.setMaxSlopeClimbAngle(50 * DEG)
    controller.setMinSlopeSlideAngle(35 * DEG)
    controller.setApplyImpulsesToDynamicBodies(false)
    return { body, collider, controller }
  }

  step(dt) {
    this.world.timestep = dt
    this.world.step()
  }
}
