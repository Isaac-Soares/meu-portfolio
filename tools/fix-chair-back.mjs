// Corrige o encosto da cadeira no room.glb: ele foi modelado inclinado 12° para a frente (por cima
// do assento) e passa a reclinar 12° para trás. Só mexe em posições/normais da malha chair_main;
// UVs e texturas do bake continuam as mesmas. Pode rodar de novo sem efeito (detecta se já está certo).
// Uso: node tools/fix-chair-back.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const FILE = new URL('../public/models/room.glb', import.meta.url)
const buf = readFileSync(FILE)
const jsonLen = buf.readUInt32LE(12)
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
const bin = 20 + jsonLen + 8

const node = json.nodes.find((n) => n.name === 'chair_main')
const [prim] = json.meshes[node.mesh].primitives
const access = (i, size) => {
  const a = json.accessors[i]
  const v = json.bufferViews[a.bufferView]
  const start = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return { a, at: (n, k) => start + n * (v.byteStride ?? size) + k }
}
const pos = access(prim.attributes.POSITION, 12)
const nor = access(prim.attributes.NORMAL, 12)
const idx = access(prim.indices, json.accessors[prim.indices].componentType === 5125 ? 4 : 2)
if (pos.a.componentType !== 5126 || nor.a.componentType !== 5126) throw new Error('GLB comprimido: não suportado')

// Peças soltas da malha (vértices na mesma posição contam como ligados).
const n = pos.a.count
const P = Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => buf.readFloatLE(pos.at(i, k * 4))))
const parent = Array.from({ length: n }, (_, i) => i)
const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
const seen = new Map()
P.forEach((p, i) => {
  const key = p.map((v) => v.toFixed(5)).join()
  if (seen.has(key)) parent[find(i)] = find(seen.get(key))
  else seen.set(key, i)
})
const read = idx.a.componentType === 5125 ? (i) => buf.readUInt32LE(idx.at(i, 0)) : (i) => buf.readUInt16LE(idx.at(i, 0))
for (let i = 0; i < idx.a.count; i += 3) {
  parent[find(read(i))] = find(read(i + 1))
  parent[find(read(i + 1))] = find(read(i + 2))
}
const top = new Map()
P.forEach((p, i) => top.set(find(i), Math.max(top.get(find(i)) ?? 0, p[1])))
const back = P.map((_, i) => i).filter((i) => top.get(find(i)) > 0.9) // só o encosto passa de 90 cm

const mean = (list) => list.reduce((s, i) => s + P[i][2], 0) / list.length
const lean = mean(back.filter((i) => P[i][1] > 1.1)) - mean(back.filter((i) => P[i][1] < 0.7))
console.log({ vertices: n, encosto: back.length, inclinacao: lean.toFixed(3) })
if (lean > 0) {
  console.log('Encosto já está reclinado para trás. Nada a fazer.')
  process.exit()
}

const A = (24 * Math.PI) / 180 // de -12° para +12°
const rot = (y, z) => [y * Math.cos(A) - z * Math.sin(A), y * Math.sin(A) + z * Math.cos(A)]
for (const i of back) {
  const [y, z] = rot(P[i][1] - 0.5, P[i][2] - 0.2)
  P[i] = [P[i][0], y + 0.5, z + 0.2]
  buf.writeFloatLE(P[i][1], pos.at(i, 4))
  buf.writeFloatLE(P[i][2], pos.at(i, 8))
  const [ny, nz] = rot(buf.readFloatLE(nor.at(i, 4)), buf.readFloatLE(nor.at(i, 8)))
  buf.writeFloatLE(ny, nor.at(i, 4))
  buf.writeFloatLE(nz, nor.at(i, 8))
}
// min/max do accessor (usados nas caixas de colisão), reescritos no mesmo espaço do JSON.
for (const [m, f] of [['min', Math.min], ['max', Math.max]]) pos.a[m] = [0, 1, 2].map((k) => Math.fround(P.reduce((v, p) => f(v, p[k]), m === 'min' ? Infinity : -Infinity)))
let text = Buffer.from(JSON.stringify(json), 'utf8')
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
const head = Buffer.from(buf.subarray(0, 20))
const rest = buf.subarray(20 + jsonLen)
head.writeUInt32LE(20 + text.length + rest.length, 8)
head.writeUInt32LE(text.length, 12)
writeFileSync(FILE, Buffer.concat([head, text, rest]))
console.log('Encosto corrigido.')
