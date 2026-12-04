'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useMe } from '@/lib/useMe'
import { compressImages, checkVideoSize } from '@/lib/image-compress'

// ───────── Хэсгүүд ─────────
const SECTIONS = {
  law:          { icon: '⚖️', label: 'Хүүхэд хамгаалалтай холбоотой хууль, дүрэм журмууд', color: 'from-indigo-500 to-blue-600',
                  hint: 'Хууль, тогтоол, дүрэм, журмын албан ёсны эх сурвалжийн холбоос (жишээ нь legalinfo.mn) болон файлыг оруулна. Нэр, дугаар, батлагдсан огноог эх сурвалжаас шалгаж бичнэ үү.' },
  policy:       { icon: '📜', label: 'Цэцэрлэгийн хүүхэд хамгааллын бодлого, баримт бичиг', color: 'from-violet-500 to-purple-500',
                  hint: 'Бодлого, дотоод журам, шийдвэр, батламж зэрэг.' },
  camera:       { icon: '📹', label: 'Камер ашиглах журам', color: 'from-blue-500 to-cyan-500', hint: '' },
  hand_to_hand: { icon: '🤝', label: 'Гараас гарт журам', color: 'from-emerald-500 to-teal-500', hint: '' },
  ethics:       { icon: '📋', label: 'Ёс зүйн дүрэм', color: 'from-amber-500 to-orange-500', hint: '' },
  plan:         { icon: '🗂', label: 'Ажлын төлөвлөгөө', color: 'from-sky-500 to-indigo-500', hint: 'Жилийн, улирлын, сарын төлөвлөгөө.' },
  report:       { icon: '📊', label: 'Тайлан, биелэлт', color: 'from-rose-500 to-pink-600', hint: 'Төлөвлөгөөний биелэлт, тайлан, санал зөвлөмжийн хэрэгжилт.' },
  training:     { icon: '🎓', label: 'Сургалт, нөлөөллийн ажил', color: 'from-teal-500 to-emerald-600', hint: 'Эцэг эх, албан хаагчдын сургалт, гэр айлчлал, нөлөөллийн ажил.' },
  material:     { icon: '🖼', label: 'Постер, товхимол, мэдээлэл', color: 'from-fuchsia-500 to-pink-500', hint: 'Постер, товхимол, зурагт хуудас, мэдээлэл.' },
} as const
type Cat = keyof typeof SECTIONS
const CAT_KEYS = Object.keys(SECTIONS) as Cat[]
type Tab = 'board' | Cat | 'activities'

const ACT = { icon: '📅', label: 'Цаг үетэй холбоотой хийгдсэн ажлууд', color: 'from-pink-500 to-rose-500' }

type LinkItem = { title: string; url: string }
type FileMeta = { url: string; name: string }
type Row = {
  id: string; category?: Cat; title: string; description: string | null
  doc_date?: string | null; date?: string
  file_url: string | null; media_urls: string[] | null
  links: LinkItem[] | null; files_meta: FileMeta[] | null
  employees?: { last_name: string; first_name: string } | null
  created_at: string
}
type Item = {
  id: string; table: 'safety_docs' | 'safety_activities'; cat: Cat | 'activities'
  title: string; description: string | null; date: string | null
  files: string[]; links: LinkItem[]; meta: FileMeta[]; author: string; raw: Row
}

const MONTH_NAMES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']
const monthOf = (d: string | null) => (d ? d.slice(0, 7) : null)
const dateLabel = (d: string | null) => (d ? `${d.slice(0, 4)} оны ${Number(d.slice(5, 7))}-р сар${d.length >= 10 ? ' ' + Number(d.slice(8, 10)) : ''}` : 'Он сар оруулаагүй')

function academicStartYear(now = new Date()) {
  return now.getMonth() + 1 >= 9 ? now.getFullYear() : now.getFullYear() - 1
}
function academicMonths(startYear: number) {
  const out: string[] = []
  for (let i = 0; i < 12; i++) {
    const m = ((8 + i) % 12) + 1
    const y = m >= 9 ? startYear : startYear + 1
    out.push(`${y}-${String(m).padStart(2, '0')}`)
  }
  return out
}
function fileName(url: string, meta: FileMeta[]) {
  const m = meta.find((x) => x.url === url)
  if (m) return m.name
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'файл')
    return last.replace(/^\d{10,}_/, '')
  } catch { return 'файл' }
}
function host(url: string) { try { return new URL(url).host.replace(/^www\./, '') } catch { return url } }

// "Гарчиг | https://..." эсвэл зөвхөн "https://..." мөрүүдийг уншина. Зөвхөн http/https зөвшөөрнө.
function parseLinks(text: string): { ok: LinkItem[]; bad: string[] } {
  const ok: LinkItem[] = []; const bad: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue
    const parts = line.split('|').map((s) => s.trim())
    const url = parts[parts.length - 1]
    const title = parts.length > 1 ? parts.slice(0, -1).join(' | ') : ''
    try {
      const u = new URL(url)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('proto')
      ok.push({ title: title || host(url), url })
    } catch { bad.push(line) }
  }
  return { ok, bad }
}

export default function HamgaalalPage() {
  const supabase = useMemo(() => createClient(), [])
  const { me, loading: meLoading } = useMe()
  const [tab, setTab] = useState<Tab>('board')
  const [docs, setDocs] = useState<Row[]>([])
  const [acts, setActs] = useState<Row[]>([])
  const [year, setYear] = useState(academicStartYear())
  const [monthFilter, setMonthFilter] = useState<string>('') // '' = бүх сар, 'none' = он сар байхгүй
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Item | null>(null)
  const [saving, setSaving] = useState(false)
  const emptyForm = { title: '', description: '', date: '', linksText: '', files: [] as File[], keep: [] as string[] }
  const [form, setForm] = useState(emptyForm)

  // Файл оруулах эрх (өмнөх дүрэм хэвээр)
  const canUpload = !!(me && (me.is_admin || me.first_name?.includes('Өлзийбаяр') || me.role === 'erhlegch'))

  async function load() {
    const [d, a] = await Promise.all([
      supabase.from('safety_docs').select('*, employees:author_id(last_name, first_name)').order('created_at', { ascending: false }),
      supabase.from('safety_activities').select('*, employees:author_id(last_name, first_name)').order('date', { ascending: false }).limit(500),
    ])
    setDocs((d.data as unknown as Row[]) || [])
    setActs((a.data as unknown as Row[]) || [])
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const items: Item[] = useMemo(() => {
    const conv = (r: Row, table: Item['table']): Item => {
      const files = r.media_urls && r.media_urls.length > 0 ? r.media_urls : (r.file_url ? [r.file_url] : [])
      return {
        id: r.id, table, cat: table === 'safety_docs' ? (r.category as Cat) : 'activities',
        title: r.title, description: r.description,
        date: table === 'safety_docs' ? (r.doc_date ?? null) : (r.date ?? null),
        files, links: r.links || [], meta: r.files_meta || [],
        author: r.employees ? `${r.employees.last_name}.${r.employees.first_name}` : 'Тодорхойгүй', raw: r,
      }
    }
    const all = [...docs.map((r) => conv(r, 'safety_docs')), ...acts.map((r) => conv(r, 'safety_activities'))]
    return all.sort((x, y) => (y.date || '').localeCompare(x.date || ''))
  }, [docs, acts])

  const months = useMemo(() => academicMonths(year), [year])

  function openAdd() {
    setEditing(null)
    setForm({ ...emptyForm, date: tab === 'activities' ? new Date().toISOString().slice(0, 10) : '' })
    setShowForm(true)
  }
  function openEdit(it: Item) {
    setEditing(it)
    setForm({
      title: it.title, description: it.description || '', date: it.date || '',
      linksText: it.links.map((l) => (l.title && l.title !== host(l.url) ? `${l.title} | ${l.url}` : l.url)).join('\n'),
      files: [], keep: it.files,
    })
    setShowForm(true)
  }

  async function save() {
    if (!me) return
    if (!form.title.trim()) { alert('Гарчиг бөглөнө үү'); return }
    const cat = editing ? editing.cat : (tab as Cat | 'activities')
    if (cat === 'activities' && !form.date) { alert('Ажлын огноог оруулна уу'); return }
    const { ok: links, bad } = parseLinks(form.linksText)
    if (bad.length) { alert('Эдгээр холбоос буруу байна (http:// эсвэл https:// -ээр эхэлнэ):\n\n' + bad.join('\n')); return }
    const sz = checkVideoSize(form.files, 20)
    if (!sz.ok) { alert(sz.message); return }
    setSaving(true)
    const meta: FileMeta[] = (editing?.meta || []).filter((m) => form.keep.includes(m.url))
    const urls: string[] = [...form.keep]
    const compressed = await compressImages(form.files)
    for (let i = 0; i < compressed.length; i++) {
      const f = compressed[i]
      const path = `safety/${Date.now()}_${i}_${f.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const { error } = await supabase.storage.from('org-plans').upload(path, f)
      if (error) { alert('Файл алдаа: ' + error.message); setSaving(false); return }
      const { data: pub } = supabase.storage.from('org-plans').getPublicUrl(path)
      if (pub?.publicUrl) { urls.push(pub.publicUrl); meta.push({ url: pub.publicUrl, name: form.files[i]?.name || f.name }) }
    }
    const common = {
      title: form.title.trim(), description: form.description || null,
      media_urls: urls, file_url: urls[0] || null, links, files_meta: meta,
    }
    let err: { message: string } | null = null
    if (cat === 'activities') {
      const p = { ...common, date: form.date }
      const r = editing
        ? await supabase.from('safety_activities').update({ ...p, updated_at: new Date().toISOString() }).eq('id', editing.id)
        : await supabase.from('safety_activities').insert({ ...p, author_id: me.id })
      err = r.error
    } else {
      const p = { ...common, category: cat, doc_date: form.date || null }
      const r = editing
        ? await supabase.from('safety_docs').update({ ...p, updated_at: new Date().toISOString() }).eq('id', editing.id)
        : await supabase.from('safety_docs').insert({ ...p, author_id: me.id })
      err = r.error
    }
    setSaving(false)
    if (err) { alert('Хадгалахад алдаа гарлаа: ' + err.message + '\n\n(Шинэ талбар нэмэгдээгүй бол 78_child_safety_v2.sql-ийг Supabase дээр ажиллуулсан эсэхийг шалгана уу.)'); return }
    setShowForm(false); setEditing(null); setForm(emptyForm)
    load()
  }

  async function remove(it: Item) {
    if (!confirm('Энэ баримтыг устгах уу?')) return
    const { error } = await supabase.from(it.table).delete().eq('id', it.id)
    if (error) alert('Устгахад алдаа гарлаа: ' + error.message)
    load()
  }

  if (meLoading) return <div className="p-8 text-slate-500">Ачааллаж байна...</div>
  if (!me) return null

  const meta = tab === 'board' ? { icon: '📊', label: 'Нотлох баримтын самбар', color: 'from-slate-700 to-slate-900' }
    : tab === 'activities' ? ACT : SECTIONS[tab]
  const hint = tab !== 'board' && tab !== 'activities' ? SECTIONS[tab].hint : ''

  const sectionItems = tab === 'board' ? [] : items.filter((i) => i.cat === tab)
  const monthItems = sectionItems.filter((i) => {
    if (!monthFilter) return true
    if (monthFilter === 'none') return !i.date
    return monthOf(i.date) === monthFilter
  })

  function goto(t: Tab, m = '') { setTab(t); setMonthFilter(m) }

  const rowsForBoard: { key: Tab; icon: string; label: string }[] = [
    ...CAT_KEYS.map((c) => ({ key: c as Tab, icon: SECTIONS[c].icon, label: SECTIONS[c].label })),
    { key: 'activities', icon: ACT.icon, label: ACT.label },
  ]
  const countBy = (t: Tab, ym: string) => items.filter((i) => i.cat === t && monthOf(i.date) === ym).length
  const noDate = (t: Tab) => items.filter((i) => i.cat === t && !i.date).length
  const totalNoDate = items.filter((i) => !i.date).length

  return (
    <div className="p-6 lg:p-8">
      <div className="max-w-6xl mx-auto">
        <div className={`rounded-2xl p-6 text-white mb-6 shadow-lg bg-gradient-to-br ${meta.color}`}>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <div className="text-5xl">🛡</div>
              <div>
                <h1 className="text-2xl font-bold">Хүүхэд хамгаалал</h1>
                <p className="text-sm opacity-90 mt-1">{meta.icon} {meta.label}</p>
              </div>
            </div>
            {canUpload && tab !== 'board' && (
              <button onClick={openAdd} className="bg-white text-slate-800 hover:bg-white/90 px-4 py-2.5 rounded-lg font-semibold text-sm">+ Шинэ баримт</button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 mb-4 flex gap-2 flex-wrap">
          <button onClick={() => goto('board')} className={`px-3 py-2 rounded-lg text-sm font-medium ${tab === 'board' ? 'bg-slate-800 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}>📊 Самбар</button>
          {CAT_KEYS.map((c) => (
            <button key={c} onClick={() => goto(c)} className={`px-3 py-2 rounded-lg text-sm font-medium ${tab === c ? 'bg-slate-800 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}>
              {SECTIONS[c].icon} {SECTIONS[c].label.length > 28 ? SECTIONS[c].label.slice(0, 26) + '…' : SECTIONS[c].label}
            </button>
          ))}
          <button onClick={() => goto('activities')} className={`px-3 py-2 rounded-lg text-sm font-medium ${tab === 'activities' ? 'bg-pink-600 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}>📅 Цаг үетэй ажлууд</button>
        </div>

        {tab === 'board' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <div>
                <h2 className="font-semibold text-slate-800">{year}-{year + 1} оны хичээлийн жилийн нотлох баримт</h2>
                <p className="text-xs text-slate-500 mt-1">Нүд бүр тухайн сард оруулсан баримтын тоо. Хоосон (–) сар дээр дарж баримт нэмнэ. Нийт {items.length} баримт.</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setYear(year - 1)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm">← {year - 1}</button>
                <button onClick={() => setYear(academicStartYear())} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm">Одоо</button>
                <button onClick={() => setYear(year + 1)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm">{year + 1} →</button>
              </div>
            </div>
            {totalNoDate > 0 && (
              <div className="mb-4 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
                ⚠️ {totalNoDate} баримтад он сар оруулаагүй байна. Хэсэг бүрийн «Он сар?» баганад дарж нөхнө үү.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="text-left p-2 min-w-[220px]">Хэсэг</th>
                    {months.map((ym) => (<th key={ym} className="p-2 text-center w-12">{MONTH_NAMES[Number(ym.slice(5, 7)) - 1]}-р</th>))}
                    <th className="p-2 text-center">Он сар?</th>
                  </tr>
                </thead>
                <tbody>
                  {rowsForBoard.map((r) => (
                    <tr key={r.key} className="border-t border-slate-100">
                      <td className="p-2"><button onClick={() => goto(r.key)} className="text-left hover:text-blue-700">{r.icon} {r.label}</button></td>
                      {months.map((ym) => {
                        const n = countBy(r.key, ym)
                        return (
                          <td key={ym} className="p-1 text-center">
                            <button onClick={() => goto(r.key, ym)} className={`w-10 h-8 rounded-md text-xs font-semibold ${n > 0 ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' : 'bg-slate-50 text-slate-300 hover:bg-slate-100'}`}>{n > 0 ? n : '–'}</button>
                          </td>
                        )
                      })}
                      <td className="p-1 text-center">
                        {noDate(r.key) > 0
                          ? <button onClick={() => goto(r.key, 'none')} className="px-2 h-8 rounded-md text-xs font-semibold bg-amber-100 text-amber-800 hover:bg-amber-200">{noDate(r.key)}</button>
                          : <span className="text-slate-300">–</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab !== 'board' && (
          <>
            {hint && <div className="mb-3 text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">💡 {hint}</div>}
            <div className="mb-4 flex gap-2 flex-wrap items-center">
              <span className="text-xs text-slate-500">Сар:</span>
              <button onClick={() => setMonthFilter('')} className={`px-2.5 py-1 rounded-full text-xs ${monthFilter === '' ? 'bg-slate-800 text-white' : 'bg-slate-100 hover:bg-slate-200'}`}>Бүгд ({sectionItems.length})</button>
              {months.map((ym) => {
                const n = sectionItems.filter((i) => monthOf(i.date) === ym).length
                return (
                  <button key={ym} onClick={() => setMonthFilter(ym)} className={`px-2.5 py-1 rounded-full text-xs ${monthFilter === ym ? 'bg-slate-800 text-white' : n ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}>
                    {Number(ym.slice(5, 7))}-р{n ? ` (${n})` : ''}
                  </button>
                )
              })}
              {sectionItems.some((i) => !i.date) && (
                <button onClick={() => setMonthFilter('none')} className={`px-2.5 py-1 rounded-full text-xs ${monthFilter === 'none' ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-800 hover:bg-amber-200'}`}>Он сар байхгүй ({sectionItems.filter((i) => !i.date).length})</button>
              )}
            </div>

            {monthItems.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
                <div className="text-5xl mb-3">{meta.icon}</div>
                <div>Баримт байхгүй</div>
              </div>
            ) : (
              <div className="space-y-3">
                {monthItems.map((it) => (
                  <div key={it.id} className="bg-white rounded-xl border border-slate-200 p-5">
                    <div className="flex items-start gap-3">
                      <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${meta.color} flex items-center justify-center text-white text-xl flex-shrink-0`}>{meta.icon}</div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-slate-800">{it.title}</h3>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className={it.date ? '' : 'text-amber-700 font-medium'}>📅 {dateLabel(it.date)}</span> · ✍️ {it.author}
                        </div>
                        {it.description && <div className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{it.description}</div>}
                        {it.links.length > 0 && (
                          <div className="mt-3 flex flex-col gap-1">
                            {it.links.map((l, i) => (
                              <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 hover:underline break-all">🔗 {l.title} <span className="text-xs text-slate-400">({host(l.url)})</span></a>
                            ))}
                          </div>
                        )}
                        {it.files.length > 0 && (
                          <div className="mt-3 grid grid-cols-3 md:grid-cols-5 gap-2">
                            {it.files.map((url, i) => {
                              const isImg = /\.(png|jpe?g|gif|webp)$/i.test(url)
                              const isVid = /\.(mp4|webm|mov)$/i.test(url)
                              return (
                                <a key={i} href={url} target="_blank" rel="noopener noreferrer" title={fileName(url, it.meta)} className="block rounded-lg overflow-hidden border border-slate-200 hover:border-blue-400 bg-slate-50">
                                  {isImg ? <img src={url} alt="" className="w-full h-24 object-cover" />
                                    : isVid ? <video src={url} className="w-full h-24 object-cover" />
                                    : <div className="h-24 flex flex-col items-center justify-center text-slate-500 text-xs p-2 text-center"><span className="text-2xl">📄</span><span className="line-clamp-2 break-all">{fileName(url, it.meta)}</span></div>}
                                </a>
                              )
                            })}
                          </div>
                        )}
                      </div>
                      {canUpload && (
                        <div className="flex flex-col gap-1 items-end">
                          <button onClick={() => openEdit(it)} className="text-xs text-blue-600 hover:text-blue-800">Засах</button>
                          <button onClick={() => remove(it)} className="text-xs text-red-600 hover:text-red-800">Устгах</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {!canUpload && (
          <div className="mt-6 text-center text-xs text-slate-500">
            Баримт оруулах эрх зөвхөн Г.Өлзийбаяр / эрхлэгчид бий. Та зөвхөн харах эрхтэй.
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg my-8 max-h-[90vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex-shrink-0">
              <h2 className="text-lg font-semibold">{meta.icon} {editing ? 'Баримт засах' : 'Шинэ баримт'} · {editing ? (editing.cat === 'activities' ? ACT.label : SECTIONS[editing.cat].label) : meta.label}</h2>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-sm text-slate-700 mb-1">Гарчиг *</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm text-slate-700 mb-1">Огноо (он, сар) {(editing ? editing.cat : tab) === 'activities' ? '*' : ''}</label>
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                <p className="text-xs text-slate-500 mt-1">Файл сонгоход файлын огноогоор автоматаар бөглөгдөнө, засаж болно. Он сарыг дараа нь «Засах»-аар нөхөж болно.</p>
              </div>
              <div>
                <label className="block text-sm text-slate-700 mb-1">Тайлбар, тэмдэглэл</label>
                <textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm text-slate-700 mb-1">🔗 Холбоос (мөр бүрд нэгийг)</label>
                <textarea rows={3} value={form.linksText} onChange={(e) => setForm({ ...form, linksText: e.target.value })}
                  placeholder={'Нэр | https://...\nэсвэл зөвхөн https://...'} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono" />
              </div>
              {editing && editing.files.length > 0 && (
                <div>
                  <label className="block text-sm text-slate-700 mb-1">Одоогийн файлууд</label>
                  <div className="space-y-1">
                    {editing.files.map((u) => (
                      <label key={u} className="flex items-center gap-2 text-sm bg-slate-50 rounded px-2 py-1">
                        <input type="checkbox" checked={form.keep.includes(u)} onChange={(e) => setForm({ ...form, keep: e.target.checked ? [...form.keep, u] : form.keep.filter((x) => x !== u) })} />
                        <span className="truncate">{fileName(u, editing.meta)}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Тэмдэглээгүй файл баримтаас хасагдана.</p>
                </div>
              )}
              <div>
                <label className="block text-sm text-slate-700 mb-1">📎 Файл / Зураг / Бичлэг (олон сонгож болно)</label>
                <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || [])
                    let date = form.date
                    if (!date && files.length > 0) date = new Date(Math.max(...files.map((f) => f.lastModified))).toISOString().slice(0, 10)
                    setForm({ ...form, files, date })
                  }}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                {form.files.length > 0 && <div className="text-xs text-emerald-600 mt-1">✓ {form.files.length} файл сонгосон</div>}
              </div>
            </div>
            <div className="p-5 border-t border-slate-200 flex gap-2 flex-shrink-0">
              <button onClick={() => { setShowForm(false); setEditing(null) }} className="flex-1 px-4 py-2 border border-slate-300 rounded-lg">Болих</button>
              <button onClick={save} disabled={saving} className="flex-1 px-4 py-2 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white rounded-lg font-medium">{saving ? 'Хадгалж байна...' : '💾 Хадгалах'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
