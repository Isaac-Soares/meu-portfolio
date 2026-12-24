import * as THREE from 'three'

// Navegação "apontar e clicar": grade 2D sobre o piso, marcada a partir dos colisores do quarto.
// A* com 8 vizinhos + suavização por linha de visão — o personagem anda em linhas retas
// e só faz curva onde precisa desviar de um móvel.
const CELL = 0.08

export class NavGrid {
  constructor(room, radius = 0.29) {
    const bounds = room.floorBox?.clone() ?? new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 0, 2))
    this.minX = bounds.min.x
    this.minZ = bounds.min.z
    this.cols = Math.ceil((bounds.max.x - bounds.min.x) / CELL)
    this.rows = Math.ceil((bounds.max.z - bounds.min.z) / CELL)
    this.blocked = new Uint8Array(this.cols * this.rows)

    // Bloqueia as bordas (paredes) e cada colisor que alcance a altura do corpo.
    const obstacles = room.colliders.filter((c) => !/^COLX_(floor|wall_)/.test(c.name) && c.box.min.y < 1.4)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const { x, z } = this.center(c, r)
        const nearEdge =
          x < bounds.min.x + radius || x > bounds.max.x - radius || z < bounds.min.z + radius || z > bounds.max.z - radius
        const hit = obstacles.some(
          ({ box }) => x > box.min.x - radius && x < box.max.x + radius && z > box.min.z - radius && z < box.max.z + radius,
        )
        if (nearEdge || hit) this.blocked[r * this.cols + c] = 1
      }
    }
  }

  center(c, r) {
    return { x: this.minX + (c + 0.5) * CELL, z: this.minZ + (r + 0.5) * CELL }
  }

  cellOf(x, z) {
    const c = THREE.MathUtils.clamp(Math.floor((x - this.minX) / CELL), 0, this.cols - 1)
    const r = THREE.MathUtils.clamp(Math.floor((z - this.minZ) / CELL), 0, this.rows - 1)
    return { c, r }
  }

  isFree(c, r) {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows && !this.blocked[r * this.cols + c]
  }

  /** Célula livre mais próxima (busca em anéis), para cliques em cima de móveis. */
  nearestFree(x, z) {
    const { c, r } = this.cellOf(x, z)
    if (this.isFree(c, r)) return { c, r }
    for (let ring = 1; ring < Math.max(this.cols, this.rows); ring++) {
      let best = null
      let bestD = Infinity
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring || !this.isFree(c + dc, r + dr)) continue
          const p = this.center(c + dc, r + dr)
          const d = (p.x - x) ** 2 + (p.z - z) ** 2
          if (d < bestD) {
            bestD = d
            best = { c: c + dc, r: r + dr }
          }
        }
      }
      if (best) return best
    }
    return { c, r }
  }

  /** Ponto alcançável mais próximo de (x, z). */
  clamp(x, z) {
    const { c, r } = this.nearestFree(x, z)
    const free = this.isFree(...Object.values(this.cellOf(x, z)))
    return free ? new THREE.Vector3(x, 0, z) : new THREE.Vector3(this.center(c, r).x, 0, this.center(c, r).z)
  }

  /** Caminho de `from` até `to` (Vector3, y ignorado). Retorna pontos no chão, sem o inicial. */
  path(from, to) {
    const start = this.nearestFree(from.x, from.z)
    const goal = this.nearestFree(to.x, to.z)
    const goalPoint = this.isFree(...Object.values(this.cellOf(to.x, to.z)))
      ? new THREE.Vector3(to.x, 0, to.z)
      : new THREE.Vector3(this.center(goal.c, goal.r).x, 0, this.center(goal.c, goal.r).z)
    if (this.#lineFree(from.x, from.z, goalPoint.x, goalPoint.z)) return [goalPoint]

    const n = this.cols * this.rows
    const g = new Float32Array(n).fill(Infinity)
    const came = new Int32Array(n).fill(-1)
    const closed = new Uint8Array(n)
    const idx = (c, r) => r * this.cols + c
    const h = (c, r) => Math.hypot(c - goal.c, r - goal.r)
    const open = [[h(start.c, start.r), idx(start.c, start.r)]]
    g[idx(start.c, start.r)] = 0
    const goalIdx = idx(goal.c, goal.r)

    while (open.length) {
      // fila de prioridade simples (a grade é pequena: ~2.500 células)
      let bi = 0
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i
      const [, cur] = open.splice(bi, 1)[0]
      if (cur === goalIdx) break
      if (closed[cur]) continue
      closed[cur] = 1
      const cc = cur % this.cols
      const cr = (cur - cc) / this.cols
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue
          const nc = cc + dc
          const nr = cr + dr
          if (!this.isFree(nc, nr)) continue
          if (dr && dc && (!this.isFree(cc + dc, cr) || !this.isFree(cc, cr + dr))) continue // sem cortar quinas
          const ni = idx(nc, nr)
          const cost = g[cur] + (dr && dc ? Math.SQRT2 : 1)
          if (cost < g[ni]) {
            g[ni] = cost
            came[ni] = cur
            open.push([cost + h(nc, nr), ni])
          }
        }
      }
    }
    if (came[goalIdx] === -1 && goalIdx !== idx(start.c, start.r)) return [goalPoint]

    const cells = []
    for (let i = goalIdx; i !== -1; i = came[i]) cells.push(i)
    cells.reverse()
    const pts = cells.map((i) => {
      const p = this.center(i % this.cols, Math.floor(i / this.cols))
      return new THREE.Vector3(p.x, 0, p.z)
    })
    pts[pts.length - 1] = goalPoint

    // Suavização: pula pontos enquanto houver linha de visão.
    const out = []
    let anchor = new THREE.Vector3(from.x, 0, from.z)
    let i = 0
    while (i < pts.length) {
      let j = pts.length - 1
      while (j > i && !this.#lineFree(anchor.x, anchor.z, pts[j].x, pts[j].z)) j--
      out.push(pts[j])
      anchor = pts[j]
      i = j + 1
    }
    return out
  }

  #lineFree(x0, z0, x1, z1) {
    const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (CELL * 0.5))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const { c, r } = this.cellOf(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)
      if (!this.isFree(c, r)) return false
    }
    return true
  }
}
