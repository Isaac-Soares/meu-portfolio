import * as THREE from 'three'

// Braços "procedurais" por cima da animação (IK de dois ossos): faz o punho alcançar o encosto da
// cadeira ou o teclado. `weight` mistura com a animação original.
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _t = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _pole = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _d = new THREE.Quaternion()

/** Gira `bone` para que a direção `from` (mundo) passe a apontar para `to` (mundo). */
function aim(bone, from, to, weight) {
  _d.setFromUnitVectors(from.normalize(), to.normalize())
  bone.getWorldQuaternion(_q).premultiply(_d)
  bone.parent.getWorldQuaternion(_pq).invert()
  bone.quaternion.slerp(_pq.multiply(_q), weight)
  bone.updateMatrixWorld(true)
}

class Limb {
  constructor(model, [upper, lower, end]) {
    this.upper = model.getObjectByName(upper)
    this.lower = model.getObjectByName(lower)
    this.end = model.getObjectByName(end)
    this.tip = this.lower.worldToLocal(this.end.getWorldPosition(new THREE.Vector3()))
  }

  solve(target, pole, weight) {
    this.upper.getWorldPosition(_a)
    this.lower.getWorldPosition(_b)
    this.lower.localToWorld(_c.copy(this.tip))
    const l1 = _a.distanceTo(_b)
    const l2 = _b.distanceTo(_c)
    _dir.subVectors(target, _a)
    const dist = THREE.MathUtils.clamp(_dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005)
    _dir.normalize()
    _t.copy(_a).addScaledVector(_dir, dist)
    // Cotovelo pela lei dos cossenos, dobrando para o lado de `pole`.
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
    _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize()
    const joint = _dir.multiplyScalar(along).addScaledVector(_pole, out).add(_a)
    aim(this.upper, _b.sub(_a), joint.sub(_a), weight)
    this.lower.getWorldPosition(_b)
    this.lower.localToWorld(_c.copy(this.tip))
    aim(this.lower, _c.sub(_b), _dir.subVectors(_t, _b), weight)
  }
}

export class Limbs {
  constructor(root, model) {
    this.root = root
    model.updateMatrixWorld(true)
    this.arms = {
      weight: 0,
      target: null, // (lado, out) => ponto no mundo. lado: +1 = esquerda do personagem (L), -1 = direita (R)
      list: [
        [1, new Limb(model, ['UpperArmL', 'LowerArmL', 'HandL'])],
        [-1, new Limb(model, ['UpperArmR', 'LowerArmR', 'HandR'])],
      ],
    }
    this.point = new THREE.Vector3()
    this.pole = new THREE.Vector3()
  }

  /** Chamar depois do mixer. */
  update() {
    const { weight, target, list } = this.arms
    if (!weight || !target) return
    this.root.updateMatrixWorld(true)
    for (const [side, limb] of list) {
      this.pole.set(0.6 * side, -0.8, -0.5).applyQuaternion(this.root.quaternion)
      limb.solve(target(side, this.point), this.pole, weight)
    }
  }
}
