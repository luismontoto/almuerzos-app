import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

export type LunchScore = {
  id: string; title: string | null; held_on: string; host_id: string
  host_name: string; avg_score: number | null; voters: number; photo_url: string | null
  menu: string | null
}
type Criterion = { id: number; name: string; question: string | null; description: string | null; weight: number; required: boolean }

const LEVELS = ['Flojo', 'Mejorable', 'Bien', 'Muy bien', 'Excelente']

export default function Lunches({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const [lunches, setLunches] = useState<LunchScore[]>([])
  const [criteria, setCriteria] = useState<Criterion[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [voted, setVoted] = useState<Set<string>>(new Set())
  const firstLoad = useRef(true)

  async function load() {
    const [l, c, v] = await Promise.all([
      supabase.from('lunch_scores').select('*').order('held_on', { ascending: false }),
      supabase.from('criteria').select('*').order('position'),
      supabase.from('ratings').select('lunch_id').eq('user_id', userId),
    ])
    const list = (l.data ?? []) as LunchScore[]
    setLunches(list)
    setCriteria((c.data ?? []) as Criterion[])
    setVoted(new Set((v.data ?? []).map((r: any) => r.lunch_id)))
    if (firstLoad.current) {
      firstLoad.current = false
      const next = list.find((x) => x.host_id !== userId)
      if (next) setOpen(next.id)
    }
  }
  useEffect(() => { load() }, [])

  async function handleDelete(l: LunchScore) {
    if (!confirm(`¿Borrar el almuerzo${l.title ? ' "' + l.title + '"' : ''}?`)) return
    // Borrar foto si existe
    if (l.photo_url) {
      const oldPath = l.photo_url.split('/').slice(-2).join('/')
      await supabase.storage.from('lunch-photos').remove([oldPath])
    }
    const { error } = await supabase.from('lunches').delete().eq('id', l.id)
    if (error) alert(error.message); else load()
  }

  return (
    <section>
      <div className="row">
        <h2>Mesas</h2>
        <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancelar' : 'Anotar mi almuerzo'}</button>
      </div>
      {adding && <NewLunch userId={userId} onSaved={() => { setAdding(false); load() }} />}
      {lunches.length === 0 && (
        <>
          <p className="note">Aún no hay almuerzos. Anota el primero cuando te toque cocinar. Así valorarás los de tus amigos:</p>
          <div className="card">
            {criteria.map((c) => <div key={c.id}><strong>{c.question ?? c.name}</strong><small className="sub">{c.description}</small></div>)}
            <p className="note">Respondes del 1 (flojo) al 5 (excelente).</p>
          </div>
        </>
      )}
      <ul className="list">
        {lunches.map((l) => (
          <li key={l.id}>
            <button className="lunch" onClick={() => setOpen(open === l.id ? null : l.id)}>
              {l.photo_url && <img className="thumb" src={l.photo_url} alt="" />}
              <span>
                <strong>{l.title || 'Almuerzo en casa de ' + l.host_name}</strong>
                <small>{l.host_name} · {new Date(l.held_on).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</small>
              </span>
              <span className="score">
                {l.host_id === userId || voted.has(l.id) || isAdmin
                  ? <>{l.avg_score ?? '–'}<small>{l.voters} voto{l.voters === 1 ? '' : 's'}</small></>
                  : <small className="blind">Vota para ver</small>}
              </span>
            </button>
            {(l.host_id === userId || isAdmin) && (
              <button className="delete-btn" onClick={(e) => { e.stopPropagation(); handleDelete(l) }}>🗑</button>
            )}
            {open === l.id && (
              l.host_id === userId
                ? <ManageLunch lunch={l} onSaved={load} />
                : <>
                    <Rate lunchId={l.id} userId={userId} criteria={criteria} onSaved={load} />
                    {isAdmin && <AdminLunchDetail lunchId={l.id} criteria={criteria} />}
                  </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function NewLunch({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [menu, setMenu] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  function onPick(file: File | null) {
    setPhoto(file)
    if (file) {
      const reader = new FileReader()
      reader.onload = () => setPhotoPreview(reader.result as string)
      reader.readAsDataURL(file)
    } else {
      setPhotoPreview(null)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    let photo_url: string | null = null
    if (photo) {
      const ext = photo.name.split('.').pop() ?? 'jpg'
      const path = `${userId}/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('lunch-photos').upload(path, photo)
      if (error) { setErr(error.message); setBusy(false); return }
      const { data } = supabase.storage.from('lunch-photos').getPublicUrl(path)
      photo_url = data.publicUrl
    }
    const { error } = await supabase.from('lunches')
      .insert({ host_id: userId, held_on: date, title: title || null, menu: menu || null, photo_url })
    if (error) setErr(error.message); else onSaved()
    setBusy(false)
  }

  return (
    <form onSubmit={save} className="card">
      <label>Fecha<input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label>Título<input value={title} placeholder="Paella de domingo" onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Menú<textarea value={menu} onChange={(e) => setMenu(e.target.value)} /></label>
      <label>Foto
        <input type="file" accept="image/*" onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
        {photoPreview && <img src={photoPreview} alt="" style={{ maxWidth: 200, borderRadius: 8, marginTop: 8 }} />}
      </label>
      <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar almuerzo'}</button>
      {err && <p className="err">{err}</p>}
    </form>
  )
}

function Rate({ lunchId, userId, criteria, onSaved }: {
  lunchId: string; userId: string; criteria: Criterion[]; onSaved: () => void
}) {
  const [scores, setScores] = useState<Record<number, number>>({})
  const [comments, setComments] = useState<Record<number, string>>({})
  const [status, setStatus] = useState('')
  const [hasVoted, setHasVoted] = useState(false)

  useEffect(() => {
    supabase.from('ratings').select('criterion_id, score, comment').eq('lunch_id', lunchId).eq('user_id', userId)
      .then(({ data }) => {
        const s: Record<number, number> = {}
        const c: Record<number, string> = {}
        for (const r of (data ?? [])) {
          if (r.score != null) s[r.criterion_id] = r.score
          if (r.comment) c[r.criterion_id] = r.comment
        }
        setScores(s)
        setComments(c)
        setHasVoted(Object.keys(s).length > 0)
      })
  }, [lunchId, userId])

  const required = criteria.filter(c => c.required !== false)
  const done = required.filter(c => scores[c.id]).length
  const allDone = done === required.length

  async function save() {
    const rows = criteria.map(c => ({
      lunch_id: lunchId, user_id: userId, criterion_id: c.id,
      score: scores[c.id] ?? null,
      comment: comments[c.id] || null,
    }))
    const { error } = await supabase.from('ratings').upsert(rows)
    setStatus(error ? error.message : (hasVoted ? 'Valoración actualizada' : 'Valoración guardada'))
    if (!error) { setHasVoted(true); onSaved() }
  }

  return (
    <div className="card rate-card">
      {criteria.map(c => (
        <div key={c.id} className="crit-row">
          <div className="crit-label">
            <strong>{c.name}</strong>
            <small>{c.description}{!c.required ? ' · opcional' : ''}</small>
            {scores[c.id] && <small className="level">{LEVELS[scores[c.id] - 1]}</small>}
          </div>
          <div className="stars" role="radiogroup" aria-label={c.name}>
            {LEVELS.map((label, i) => (
              <button key={i + 1} type="button" role="radio"
                aria-checked={scores[c.id] === i + 1} title={label}
                className={scores[c.id] === i + 1 ? 'on' : ''}
                onClick={() => setScores({ ...scores, [c.id]: i + 1 })}>
                {label}
              </button>
            ))}
          </div>
          <textarea className="comment-input" placeholder="Lo mejor de la mesa…"
            value={comments[c.id] || ''}
            onChange={e => setComments({ ...comments, [c.id]: e.target.value })} />
        </div>
      ))}
      <button className="primary" disabled={!allDone} onClick={save}>
        {hasVoted ? 'Actualizar valoración' : 'Guardar valoración'}
      </button>
      {status && <p className="note">{status}</p>}
    </div>
  )
}

function ManageLunch({ lunch, onSaved }: { lunch: LunchScore; onSaved: () => void }) {
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [menu, setMenu] = useState(lunch.menu ?? '')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  function onPick(file: File | null) {
    setPhoto(file)
    if (file) {
      const reader = new FileReader()
      reader.onload = () => setPhotoPreview(reader.result as string)
      reader.readAsDataURL(file)
    } else {
      setPhotoPreview(null)
    }
  }

  async function savePhoto(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setStatus('')
    let photo_url: string | null = lunch.photo_url
    if (photo) {
      if (lunch.photo_url) {
        const oldPath = lunch.photo_url.split('/').slice(-2).join('/')
        await supabase.storage.from('lunch-photos').remove([oldPath])
      }
      const ext = photo.name.split('.').pop() ?? 'jpg'
      const path = `${lunch.host_id}/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('lunch-photos').upload(path, photo)
      if (error) { setStatus(error.message); setBusy(false); return }
      const { data } = supabase.storage.from('lunch-photos').getPublicUrl(path)
      photo_url = data.publicUrl
    }
    const { error } = await supabase.from('lunches')
      .update({ photo_url, menu: menu || null })
      .eq('id', lunch.id)
    if (error) setStatus(error.message); else { setStatus('Guardado'); onSaved(); setPhoto(null); setPhotoPreview(null) }
    setBusy(false)
  }

  async function removePhoto() {
    if (!lunch.photo_url) return
    setBusy(true); setStatus('')
    const oldPath = lunch.photo_url.split('/').slice(-2).join('/')
    await supabase.storage.from('lunch-photos').remove([oldPath])
    const { error } = await supabase.from('lunches').update({ photo_url: null }).eq('id', lunch.id)
    if (error) setStatus(error.message); else { setStatus('Foto eliminada'); onSaved() }
    setBusy(false)
  }

  return (
    <div className="card">
      {lunch.photo_url && (
        <div className="photo-wrap">
          <img className="photo-lg" src={lunch.photo_url} alt="" />
          <button type="button" className="ghost danger" onClick={removePhoto} disabled={busy}>Eliminar foto</button>
        </div>
      )}
      <form onSubmit={savePhoto}>
        {lunch.menu && <p><strong>Menú:</strong> {lunch.menu}</p>}
        <label>Cambiar menú<textarea value={menu} onChange={(e) => setMenu(e.target.value)} placeholder="Entrante, principal, postre…" /></label>
        <label>{lunch.photo_url ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/*" onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
          {photoPreview && <img src={photoPreview} alt="" className="photo-preview" />}
        </label>
        <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
        {status && <p className="note">{status}</p>}
      </form>
    </div>
  )
}

function AdminLunchDetail({ lunchId, criteria }: { lunchId: string; criteria: Criterion[] }) {
  const [rows, setRows] = useState<{ user: string; scores: Record<number, number>; comments: Record<number, string> }[]>([])

  useEffect(() => {
    supabase.from('ratings').select('user_id, criterion_id, score, comment, profiles!inner(display_name)')
      .eq('lunch_id', lunchId)
      .then(({ data }) => {
        const byUser: Record<string, { user: string; scores: Record<number, number>; comments: Record<number, string> }> = {}
        for (const r of (data ?? []) as any[]) {
          const uid = r.user_id
          if (!byUser[uid]) byUser[uid] = { user: r.profiles.display_name, scores: {}, comments: {} }
          if (r.score != null) byUser[uid].scores[r.criterion_id] = r.score
          if (r.comment) byUser[uid].comments[r.criterion_id] = r.comment
        }
        setRows(Object.values(byUser))
      })
  }, [lunchId])

  if (rows.length === 0) return <p className="note">Aún no hay valoraciones.</p>

  return (
    <div className="card">
      <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem' }}>Valoraciones individuales</h3>
      <table className="detail-table">
        <thead>
          <tr>
            <th></th>
            {criteria.map(c => <th key={c.id} title={c.description ?? ''}>{c.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.user}>
              <td><strong>{r.user}</strong></td>
              {criteria.map(c => (
                <td key={c.id} className={r.scores[c.id] ? '' : 'empty'}>
                  {r.scores[c.id] ?? '–'}
                  {r.comments[c.id] && <small className="comment-cell">{r.comments[c.id]}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
