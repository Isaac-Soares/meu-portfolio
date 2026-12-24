// Executa o Blender em segundo plano com build_room.py.
//   node tools/blender/run-room.mjs preview [pasta]   -> prévias renderizadas (padrão: tools/blender/previews)
//   node tools/blender/run-room.mjs bake              -> bake da luz + public/models/room.glb + texturas
// Caminho do Blender: variável BLENDER_PATH ou a instalação padrão do Windows.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const blender = process.env.BLENDER_PATH ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const mode = process.argv[2] ?? 'preview'
const previews = path.resolve(process.argv[3] ?? path.join(here, 'previews'))
mkdirSync(previews, { recursive: true })

// A saída é filtrada e mostrada ao vivo (o bake leva alguns minutos).
const child = spawn(
  blender,
  ['--background', '--factory-startup', '--python', path.join(here, 'build_room.py'), '--', mode, root, previews],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
let ok = false
let tail = ''
const show = /ROOM_OK|PREVIEW|BAKED|DEVICE|\[\s*\d+\.\ds\]|Error|Traceback|line \d+/
for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    tail = (tail + chunk).slice(-4000)
    for (const line of chunk.split('\n')) {
      if (line.includes('ROOM_OK')) ok = true
      if (show.test(line)) console.log(line.trim())
    }
  })
}
child.on('close', () => {
  if (!ok) console.log(tail)
  process.exit(ok ? 0 : 1)
})
