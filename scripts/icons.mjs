import { globSync, readFileSync } from 'node:fs'
import sharp from 'sharp'

const original = readFileSync('assets/coptic-cross.png')
await sharp(original).resize(192).png().toFile('web/public/cross.png')
const color = '#fdfaf4'
const icons = [
  'web/public/icon-192.png',
  'web/public/icon-512.png',
  ...globSync('android/app/src/main/res/*/*.png'),
  ...globSync('ios/App/App/Assets.xcassets/*/*.png'),
]
for (const path of icons) {
  const side = Number(path.match(/icon-(\d+)/)?.[1])
  const { width, height } = side ? { width: side, height: side } : await sharp(path).metadata()
  const overlay = path.includes('foreground')
  const factor = /splash/i.test(path) ? 0.18 : overlay ? 0.67 : 0.87
  const size = Math.round(Math.min(width, height) * factor)
  const logo = await sharp(original).resize(size, size).png().toBuffer()
  const output = await sharp({
    create: { width, height, channels: 4, background: overlay ? 'transparent' : color },
  })
    .composite([{ input: logo }])
    .png()
    .toBuffer()
  await (overlay ? sharp(output) : sharp(output).removeAlpha()).png().toFile(path)
}
