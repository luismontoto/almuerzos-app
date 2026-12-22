import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import Lunches from './Lunches'
import Ranking from './Ranking'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [name, setName] = useState<string | null | undefined>(undefined)
  const [tab, setTab] = useState<'lunches' | 'ranking'>('lunches')
  const [showPw, setShowPw] = useState(false)
  const [showAdmin, setShowAdmin] = useState(false)

  const adminEmail = 'luisirk.montoto@gmail.com'
  const isAdmin = session?.user.email === adminEmail

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setName(undefined); return }
    supabase.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => setName(data?.display_name ?? null))
  }, [session])

  if (!ready) return null
  if (!session) return <Login isAdmin={isAdmin} />
  if (name === undefined) return null
  if (name === null) return <Welcome userId={session.user.id} onDone={setName} />

  if (showAdmin && isAdmin) return <AdminPanel onDone={() => setShowAdmin(false)} />

  return (
    <main>
      <header className="top">
        <h1>Almuerzos</h1>
        <nav>
          <button className={tab === 'lunches' ? 'on' : ''} onClick={() => setTab('lunches')}>Almuerzos</button>
          <button className={tab === 'ranking' ? 'on' : ''} onClick={() => setTab('ranking')}>Anfitriones</button>
        </nav>
        {isAdmin && <button className="ghost" onClick={() => setShowAdmin(true)}>Invitados</button>}
        <button className="ghost" onClick={() => setShowPw(!showPw)}>Contraseña</button>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Salir ({name})</button>
      </header>
      {showPw && <ChangePassword onDone={() => setShowPw(false)} />}
      {tab === 'lunches' ? <Lunches userId={session.user.id} isAdmin={isAdmin} /> : <Ranking />}
    </main>
  )
}

function Login({ isAdmin }: { isAdmin: boolean }) {
  const [mode, setMode] = useState<'login' | 'register' | 'admin'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const [allowed, setAllowed] = useState<string[]>([])

  async function loadAllowed() {
    const { data } = await supabase.from('allowed_emails').select('email')
    setAllowed((data ?? []).map((r: any) => r.email))
  }

  useEffect(() => { if (mode === 'admin' && isAdmin) loadAllowed() }, [mode, isAdmin])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMsg(error.message.includes('Invalid login') ? 'Email o contraseña incorrectos.' : error.message)
    } else {
      // Verificar que el email esté en la lista blanca
      const { data, error } = await supabase.from('allowed_emails').select('email').eq('email', email).maybeSingle()
      if (error) return setMsg('Error al verificar el email.')
      if (!data) return setMsg('Este email no está autorizado. Pídele al admin que lo añada.')
      // Registrar usuario
      const { error: signUpError } = await supabase.auth.signUp({ 
        email, 
        password,
        options: { emailRedirectTo: 'https://almuerzos-app.vercel.app' }
      })
      if (signUpError) return setMsg(signUpError.message)
      // Crear perfil
      const { data: sessionData } = await supabase.auth.getSession()
      if (sessionData.session) {
        await supabase.from('profiles').insert({ id: sessionData.session.user.id, display_name: name.trim() || email.split('@')[0] })
      }
      setMsg('Cuenta creada. Ya puedes entrar con tu email y contraseña.')
      setMode('login')
      setEmail(''); setPassword(''); setName('')
    }
  }

  async function addEmail(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('allowed_emails').insert({ email: email.trim() })
    if (error) setMsg(error.message); else { setAllowed([...allowed, email.trim()]); setEmail(''); setMsg('') }
  }

  async function removeEmail(email: string) {
    await supabase.from('allowed_emails').delete().eq('email', email)
    setAllowed(allowed.filter(e => e !== email))
  }

  return (
    <main className="narrow">
      <h1>Almuerzos</h1>
      {mode === 'login' ? (
        <>
          <p className="lead">Entra con tu email y contraseña para valorar la última mesa a la que te invitaron.</p>
          <form onSubmit={submit}>
            <label>Email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>Contraseña
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="primary">Entrar</button>
            {msg && <p className="err">{msg}</p>}
          </form>
          <p className="note" style={{ marginTop: '1.5rem' }}>¿No tienes cuenta?{' '}
            <button className="ghost" style={{ padding: 0, display: 'inline' }} onClick={() => { setMode('register'); setMsg('') }}>Regístrate aquí</button>
          </p>
        </>
      ) : mode === 'register' ? (
        <>
          <p className="lead">Si tu email está autorizado, elige un nombre y contraseña para crear tu cuenta.</p>
          <form onSubmit={submit}>
            <label>Email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
            </label>
            <label>Nombre (opcional)
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Cómo te llamarán en la app" />
            </label>
            <label>Contraseña (mínimo 6 caracteres)
              <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="primary">Crear cuenta</button>
            {msg && <p className={msg.includes('autorizado') ? 'err' : 'note'}>{msg}</p>}
          </form>
          <button className="ghost" onClick={() => { setMode('login'); setMsg('') }}>Volver al login</button>
        </>
      ) : (
        <>
          <h2>Emails autorizados</h2>
          <p className="note">Solo estos emails pueden registrarse en la app.</p>
          <form onSubmit={addEmail} className="card">
            <label>Nuevo email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="amigo@email.com" />
            </label>
            <button className="primary">Añadir</button>
            {msg && <p className="err">{msg}</p>}
          </form>
          {allowed.length === 0 ? (
            <p className="note">No hay emails autorizados todavía.</p>
          ) : (
            <ul className="list">
              {allowed.map(e => (
                <li key={e} className="lunch static">
                  <span><strong>{e}</strong></span>
                  <button className="ghost danger" onClick={() => removeEmail(e)}>Quitar</button>
                </li>
              ))}
            </ul>
          )}
          <button className="ghost" onClick={() => { setMode('login'); setMsg('') }}>Volver al login</button>
        </>
      )}
    </main>
  )
}

function Welcome({ userId, onDone }: { userId: string; onDone: (n: string) => void }) {
  const [value, setValue] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const { error: pe } = await supabase.auth.updateUser({ password })
    if (pe && !pe.message.includes('different')) return setErr(pe.message)
    const { error } = await supabase.from('profiles').insert({ id: userId, display_name: value.trim() })
    if (error) setErr(error.message)
    else onDone(value.trim())
  }

  return (
    <main className="narrow">
      <h1>Bienvenido a la mesa</h1>
      <p className="lead">Elige el nombre que verán tus amigos y una contraseña para volver a entrar.</p>
      <form onSubmit={save}>
        <label>Nombre
          <input required value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label>Contraseña (mínimo 6 caracteres)
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="primary">Guardar y entrar</button>
        {err && <p className="err">{err}</p>}
      </form>
    </main>
  )
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setMsg(error.message)
    else { setMsg('Contraseña guardada'); setTimeout(onDone, 1200) }
  }

  return (
    <form onSubmit={save} className="card">
      <label>Nueva contraseña (mínimo 6 caracteres)
        <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="primary">Guardar contraseña</button>
      {msg && <p className="note">{msg}</p>}
    </form>
  )
}

function AdminPanel({ onDone }: { onDone: () => void }) {
  const [emails, setEmails] = useState<string[]>([])
  const [newEmail, setNewEmail] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    supabase.from('allowed_emails').select('email').order('added_at', { ascending: false })
      .then(({ data }) => setEmails((data ?? []).map((r: any) => r.email)))
  }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    const email = newEmail.trim().toLowerCase()
    if (!email) return
    const { error } = await supabase.from('allowed_emails').insert({ email })
    if (error) setMsg(error.message); else { setEmails([email, ...emails]); setNewEmail('') }
  }

  async function remove(email: string) {
    await supabase.from('allowed_emails').delete().eq('email', email)
    setEmails(emails.filter(e => e !== email))
  }

  return (
    <main>
      <header className="top">
        <button className="ghost" onClick={onDone}>← Volver</button>
        <h1>Invitados</h1>
      </header>
      <p className="lead">Solo los emails de esta lista pueden crear una cuenta en la app.</p>
      <form onSubmit={add} className="card">
        <label>Nuevo email
          <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="amigo@email.com" />
        </label>
        <button className="primary">Añadir</button>
        {msg && <p className="err">{msg}</p>}
      </form>
      {emails.length === 0 ? (
        <p className="note">No hay emails autorizados todavía.</p>
      ) : (
        <ul className="list">
          {emails.map(e => (
            <li key={e} className="lunch static">
              <span><strong>{e}</strong></span>
              <button className="ghost danger" onClick={() => remove(e)}>Quitar</button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
