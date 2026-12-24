// Executa o Blender em segundo plano para gerar public/models/room_blockout.glb.
// Caminho do Blender: variável BLENDER_PATH ou a instalação padrão do Windows.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const blender = process.env.BLENDER_PATH ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const script = path.join(here, 'build_blockout.py')
const out = path.join(root, 'public/models/room_blockout.glb')

const result = spawnSync(blender, ['--background', '--factory-startup', '--python', script, '--', out], {
  encoding: 'utf8',
})

const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
const ok = log.includes('BLOCKOUT_OK')
console.log(log.split('\n').filter((l) => /BLOCKOUT_OK|Error|Traceback|line \d+/.test(l)).join('\n') || log.slice(-2000))
process.exit(ok ? 0 : 1)
