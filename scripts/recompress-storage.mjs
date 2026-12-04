// Нэг удаагийн скрипт: org-plans доторх том JPEG/PNG зургийг шахаж ИЖИЛ замд нь буцааж хадгална
// (холбоос өөрчлөгдөхгүй, өгөгдлийн санд өөрчлөлт хэрэггүй).
//
// Ажиллуулах:
//   node scripts/recompress-storage.mjs            -> ЗӨВХӨН ТООЦОО (юу ч өөрчлөхгүй)
//   node scripts/recompress-storage.mjs --apply    -> эх файлыг backup хийгээд шахна
//
// Backup: эх файлууд storage-backup/<огноо>/ хавтсанд (таны компьютер дээр) хадгалагдана.
// Лог-д зөвхөн файлын зам, хэмжээ гарна.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
  .filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const BUCKET = 'org-plans'
const MIN_BYTES = 500 * 1024           // 500 KB-аас том зургийг л шахна
const APPLY = process.argv.includes('--apply')
const BACKUP = path.join('storage-backup', new Date().toISOString().slice(0, 10))

async function listAll(prefix = '') {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: 1000, offset })
    if (error) throw error
    for (const it of data) {
      const full = prefix ? `${prefix}/${it.name}` : it.name
      if (it.id === null) out.push(...await listAll(full))          // хавтас
      else out.push({ path: full, size: it.metadata?.size || 0, type: it.metadata?.mimetype || '' })
    }
    if (data.length < 1000) break
  }
  return out
}

const all = await listAll()
const targets = all.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type) && f.size > MIN_BYTES)
const mb = (b) => (b / 1024 / 1024).toFixed(1)
console.log(`Нийт файл: ${all.length}, нийт ${mb(all.reduce((s, f) => s + f.size, 0))} MB`)
console.log(`Шахах зураг: ${targets.length}, одоо ${mb(targets.reduce((s, f) => s + f.size, 0))} MB`)

if (!APPLY) {
  console.log('\nЭнэ бол зөвхөн тооцоо. Шахахын тулд: node scripts/recompress-storage.mjs --apply')
  process.exit(0)
}

let saved = 0, done = 0, skipped = 0
for (const f of targets) {
  try {
    const { data, error } = await sb.storage.from(BUCKET).download(f.path)
    if (error) throw error
    const buf = Buffer.from(await data.arrayBuffer())
    const bpath = path.join(BACKUP, f.path)
    fs.mkdirSync(path.dirname(bpath), { recursive: true })
    fs.writeFileSync(bpath, buf)                                       // эх файлын backup
    // PNG-ийн тунгалаг хэсгийг цагаан болгоно (JPEG-д тунгалаг байдаггүй, эс бөгөөс хар болно)
    const out = await sharp(buf).rotate().flatten({ background: '#ffffff' }).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true }).toBuffer()
    if (out.length >= buf.length * 0.9) { skipped++; continue }       // хэмнэлт бага бол алгасна
    const { error: upErr } = await sb.storage.from(BUCKET).upload(f.path, out, { upsert: true, contentType: 'image/jpeg' })
    if (upErr) throw upErr
    saved += buf.length - out.length; done++
    console.log(`✓ ${f.path}  ${mb(buf.length)} → ${mb(out.length)} MB`)
  } catch (e) {
    skipped++; console.warn(`✗ ${f.path}: ${String(e?.message || e).slice(0, 80)}`)
  }
}
console.log(`\nДууслаа: ${done} зураг шахав, ${skipped} алгасав, ${mb(saved)} MB хэмнэв. Backup: ${BACKUP}`)
