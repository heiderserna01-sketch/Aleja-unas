// Genera los íconos de la app. Con logo propio:  npm run icons -- ruta/al/logo.png
import sharp from 'sharp'
import { readFileSync, writeFileSync } from 'node:fs'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#F6EFE8"/>
<path d="M256 74C338 118 364 206 364 290v92c0 34-48 56-108 56s-108-22-108-56v-92c0-84 26-172 108-216z" fill="#B9757C"/>
<path d="M205 190c10-34 26-58 46-74" stroke="#fff" stroke-opacity=".55" stroke-width="14" stroke-linecap="round" fill="none"/>
<path d="M208 372l48-132 48 132M226 330h60" stroke="#E8CFA0" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
</svg>`
const logo = process.argv[2]
const source = logo ? readFileSync(logo) : Buffer.from(svg)
const bg = '#F6EFE8'
async function icon(size, file, pad = 0) {
  const inner = Math.round(size * (1 - pad * 2))
  const img = await sharp(source, { density: 300 }).resize(inner, inner, { fit: 'contain', background: bg }).flatten({ background: bg }).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: bg } }).composite([{ input: img }]).png().toFile(file)
}
await icon(192, 'public/icon-192.png')
await icon(512, 'public/icon-512.png')
await icon(512, 'public/icon-maskable.png', 0.1)
await icon(180, 'public/apple-touch-icon.png')
if (logo) {
  const b = (await sharp(source).resize(128, 128, { fit: 'contain', background: bg }).png().toBuffer()).toString('base64')
  writeFileSync('public/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image width="128" height="128" href="data:image/png;base64,${b}"/></svg>`)
} else writeFileSync('public/icon.svg', svg)
console.log('Íconos listos')
