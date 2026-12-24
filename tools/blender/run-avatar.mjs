// Executa o Blender em segundo plano com build_avatar.py e gera public/models/isaac.glb.
//   node tools/blender/run-avatar.mjs [pasta]   -> com pasta, também renderiza prévias
// Caminho do Blender: variável BLENDER_PATH ou a instalação padrão do Windows.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const blender = process.env.BLENDER_PATH ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const previews = process.argv[2] ? path.resolve(process.argv[2]) : '-'
if (previews !== '-') mkdirSync(previews, { recursive: true })

const args = ['--background', '--factory-startup', '--python', path.join(here, 'build_avatar.py'), '--', root, previews]
const { stdout, stderr } = spawnSync(blender, args, { encoding: 'utf8', maxBuffer: 1e8 })
const ok = stdout?.match(/AVATAR_OK.*/)
console.log(ok ? ok[0] : (stdout + stderr).slice(-4000))
process.exit(ok ? 0 : 1)
