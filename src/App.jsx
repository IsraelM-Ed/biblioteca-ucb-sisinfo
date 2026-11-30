import { useEffect, useMemo, useState } from 'react'
import { supabase, supabaseConfigured } from './lib/supabase'
import { boliviaDateTimeInput, boliviaDateTimeToIso, date, dateTime, money } from './lib/format'
import { getLoanStatus } from './lib/business'
import { downloadPdf } from './lib/pdf'

const copyStatus = { disponible: 'Disponible', prestado: 'Prestado', reservado: 'Reservado', mantenimiento: 'Mantenimiento' }
const demoAccounts = import.meta.env.DEV && import.meta.env.MODE === 'demo'
  ? JSON.parse(import.meta.env.VITE_DEMO_ACCOUNTS_JSON || '[]')
  : []

function useCurrentTime() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function Status({ value }) {
  const labels = { disponible: 'Disponible', prestado: 'Prestado', reservado: 'Reservado', mantenimiento: 'Mantenimiento', vigente: 'Vigente', vencido: 'Vencido', devuelto: 'Devuelto', pendiente: 'Pendiente', saldada: 'Saldada', activa: 'Activa', atendida: 'Atendida', cancelada: 'Cancelada', expirada: 'Expirada', habilitado: 'Habilitado', inhabilitado: 'Inhabilitado' }
  return <span className={`status ${value}`}>{labels[value] || value}</span>
}

function SetupNotice() {
  return (
    <section className="setup-card">
      <strong>Conexión con Supabase pendiente</strong>
      <p>Crea <code>.env</code> a partir de <code>.env.example</code> y aplica las migraciones SQL antes de iniciar la sesión.</p>
    </section>
  )
}

function AuthPanel({ onClose }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMessage(error.message)
      else onClose()
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name } },
      })
      if (error) {
        setMessage(error.message)
      } else if (data.session) {
        onClose()
      } else {
        setMessage('Cuenta creada. Revisa tu correo para confirmar el registro.')
      }
    }
    setBusy(false)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="icon-button close" onClick={onClose} aria-label="Cerrar">×</button>
        <h2>{mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h2>
        {mode === 'signup' && <label>Nombre completo<input required value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <label>Correo electrónico<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Contraseña<input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {message && <p className="form-message">{message}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Procesando...' : mode === 'login' ? 'Ingresar' : 'Registrarme'}</button>
        <button type="button" className="link-button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? '¿No tienes cuenta? Crear cuenta de estudiante' : 'Ya tengo una cuenta'}
        </button>
        {mode === 'login' && demoAccounts.length > 0 && (
          <details className="demo-accounts">
            <summary>Usuarios de demostración</summary>
            <div className="demo-account-list">
              {demoAccounts.map((account) => (
                <article className="demo-account" key={account.key}>
                  <div>
                    <strong>{account.name}</strong>
                    <span>{account.role === 'librarian' ? 'Bibliotecario' : 'Estudiante'}</span>
                    <small>{account.scenario}</small>
                    <code>{account.email}</code>
                    <code>{account.password}</code>
                  </div>
                  <button type="button" className="secondary small" onClick={() => {
                    setEmail(account.email)
                    setPassword(account.password)
                  }}>Usar cuenta</button>
                </article>
              ))}
            </div>
          </details>
        )}
      </form>
    </div>
  )
}

function Catalog({ profile, notify }) {
  const [books, setBooks] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [reserveBook, setReserveBook] = useState(null)

  async function load(search = '') {
    if (!supabase) return
    setLoading(true)
    let request = supabase.from('books').select('*, copies(id,status)').order('title')
    if (search) request = request.or(`title.ilike.%${search}%,author.ilike.%${search}%,isbn.ilike.%${search}%,catalog_code.ilike.%${search}%`)
    const { data, error } = await request.limit(100)
    if (error) notify(error.message, 'error')
    else setBooks(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function reserve(book) {
    if (!profile) {
      notify('Inicia sesión como estudiante para reservar.', 'error')
      return
    }
    if (profile.role !== 'student') {
      notify('Solo los estudiantes pueden realizar reservas.', 'error')
      return
    }
    const { error } = await supabase.rpc('create_reservation', { p_book_id: book.id })
    if (error) notify(error.message, 'error')
    else {
      setReserveBook(null)
      notify('Reserva registrada correctamente.')
    }
  }

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase()
    if (!value) return books
    return books.filter((book) => [book.catalog_code, book.title, book.author, book.isbn, book.category].some((item) => String(item || '').toLowerCase().includes(value)))
  }, [books, query])

  return (
    <main className="catalog-page">
      <section className="hero">
        <div>
          <p className="eyebrow">Biblioteca universitaria</p>
          <h1>Encuentra tu próxima lectura</h1>
          <p>Consulta el catálogo y la disponibilidad de ejemplares en tiempo real.</p>
        </div>
        <div className="hero-mark">UCB</div>
      </section>
      <div className="search-row">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por código, título, autor, ISBN o categoría" aria-label="Buscar catálogo" />
        <button className="primary" onClick={() => load(query)}>Buscar</button>
      </div>
      {loading ? <p className="empty">Cargando catálogo...</p> : (
        <div className="book-grid">
          {filtered.map((book) => {
            const copies = book.copies || []
            const available = copies.filter((copy) => copy.status === 'disponible').length
            return (
              <article className="book-card" key={book.id}>
                <div className="book-cover" aria-hidden="true">{book.title?.slice(0, 1)}</div>
                <div className="book-body">
                  <h3>{book.title}</h3>
                  {book.is_demo && <span className="demo-badge">DEMOSTRACIÓN</span>}
                  <p className="muted">{book.author}</p>
                  <p className="metadata">{book.catalog_code || 'Sin código'} · {book.category || 'Sin categoría'} · ISBN {book.isbn || '—'}</p>
                  <div className="availability"><Status value={available ? 'disponible' : 'prestado'} /> {available} de {copies.length} disponibles</div>
                  {profile?.role === 'student' && <button className="secondary" onClick={() => setReserveBook(book)}>Reservar</button>}
                </div>
              </article>
            )
          })}
          {!filtered.length && <p className="empty">No se encontraron libros.</p>}
        </div>
      )}
      {reserveBook && (
        <div className="modal-backdrop" onMouseDown={() => setReserveBook(null)}>
          <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
            <h2>Confirmar reserva</h2>
            <p>¿Deseas reservar <strong>{reserveBook.title}</strong>?</p>
            <div className="actions">
              <button className="secondary" onClick={() => setReserveBook(null)}>Cancelar</button>
              <button className="primary" onClick={() => reserve(reserveBook)}>Confirmar reserva</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function StudentPanel({ profile, notify }) {
  const [tab, setTab] = useState('reservas')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [pendingFines, setPendingFines] = useState(0)
  const now = useCurrentTime()

  async function load(nextTab = tab) {
    if (!supabase || !profile) return
    setLoading(true)
    let table = 'reservations'
    let select = '*, books(title,author)'
    let filter = 'user_id'
    if (nextTab === 'prestamos') { table = 'loans'; select = '*, loan_items(*, copies(inventory_code, books(title)))'; filter = 'user_id' }
    if (nextTab === 'multas') { table = 'fines'; select = '*, loans!fines_loan_id_fkey(id,due_date,due_at,loan_items(copies(inventory_code,books(title))))'; filter = 'user_id' }
    if (nextTab === 'historial') { table = 'movement_log'; select = '*'; filter = 'actor_id' }
    const orderColumn = nextTab === 'multas' ? 'generated_at' : 'created_at'
    const { data, error } = await supabase.from(table).select(select).eq(filter, profile.id).order(orderColumn, { ascending: false })
    if (error) notify(error.message, 'error')
    else setRows(data || [])
    setLoading(false)
  }

  useEffect(() => { load(tab) }, [tab, profile?.id])

  useEffect(() => {
    let active = true
    supabase.from('fines').select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .eq('status', 'pendiente')
      .then(({ count, error }) => {
        if (!active) return
        if (error) notify(error.message, 'error')
        else setPendingFines(count || 0)
      })
    return () => { active = false }
  }, [profile.id])

  async function cancelReservation(id) {
    const { error } = await supabase.from('reservations').update({ status: 'cancelada' }).eq('id', id).eq('user_id', profile.id)
    if (error) notify(error.message, 'error')
    else { notify('Reserva cancelada.') ; load('reservas') }
  }

  return (
    <main>
      <div className="page-heading"><div><p className="eyebrow">Mi biblioteca</p><h1>Panel de estudiante</h1></div></div>
      {profile.is_demo && <p className="demo-badge">Cuenta de demostración</p>}
      {!profile.enabled && <section className="account-notice error">Tu cuenta está inhabilitada. Contacta al bibliotecario para recibir ayuda.</section>}
      {pendingFines > 0 && <section className="account-notice warning">Tienes {pendingFines} multa(s) pendiente(s); no puedes registrar nuevos préstamos hasta regularizarlas.</section>}
      <div className="tabs">
        {['reservas', 'prestamos', 'multas', 'historial'].map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}
      </div>
      {loading ? <p className="empty">Cargando...</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr>
              {tab === 'reservas' && <><th>Libro</th><th>Fecha</th><th>Estado</th><th>Acción</th></>}
              {tab === 'prestamos' && <><th>Préstamo</th><th>Vencimiento</th><th>Estado</th></>}
              {tab === 'multas' && <><th>Préstamo asociado</th><th>Importe</th><th>Días</th><th>Estado</th><th>Generada</th></>}
              {tab === 'historial' && <><th>Operación</th><th>Fecha</th><th>Anterior</th><th>Nuevo</th></>}
            </tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {tab === 'reservas' && <><td>{row.books?.title || '—'}</td><td>{date(row.created_at)}</td><td><Status value={row.status} /></td><td>{row.status === 'activa' && <button className="danger-text" onClick={() => cancelReservation(row.id)}>Cancelar</button>}</td></>}
                  {tab === 'prestamos' && <><td>{row.loan_items?.map((item) => item.copies?.books?.title).filter(Boolean).join(', ') || '—'}</td><td>{row.due_at ? dateTime(row.due_at) : date(row.due_date)}</td><td><Status value={getLoanStatus(row, now)} /></td></>}
                  {tab === 'multas' && <><td>{row.loans?.loan_items?.map((item) => item.copies?.books?.title).filter(Boolean).join(', ') || `Préstamo #${String(row.loan_id).slice(0, 8)}`}</td><td>{money(row.amount)}</td><td>{row.days_late}</td><td><Status value={row.status} /></td><td>{date(row.generated_at)}</td></>}
                  {tab === 'historial' && <><td>{row.operation}</td><td>{date(row.created_at)}</td><td>{row.previous_state || '—'}</td><td>{row.new_state || '—'}</td></>}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">No hay registros.</p>}
        </div>
      )}
    </main>
  )
}

function AttendReservationModal({ reservation, onClose, onAttended, notify }) {
  const [copies, setCopies] = useState([])
  const [copyId, setCopyId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let active = true
    async function loadOptions() {
      const [{ data: copyRows, error: copyError }, { data: setting, error: settingError }] = await Promise.all([
        supabase.from('copies').select('id, inventory_code').eq('book_id', reservation.book_id).eq('status', 'disponible').order('inventory_code'),
        supabase.from('settings').select('value').eq('key', 'loan_period_days').maybeSingle(),
      ])
      if (!active) return
      if (copyError || settingError) {
        setErrorMessage(copyError?.message || settingError?.message || 'No se pudieron cargar las opciones.')
        setLoading(false)
        return
      }
      setCopies(copyRows || [])
      setCopyId(copyRows?.[0]?.id || '')
      const loanDays = Math.max(1, Number(setting?.value || 14))
      setDueAt(boliviaDateTimeInput(Date.now() + loanDays * 86400000))
      setLoading(false)
    }
    loadOptions()
    return () => { active = false }
  }, [reservation.book_id])

  async function submit(event) {
    event.preventDefault()
    if (!copyId || !dueAt) return
    setBusy(true)
    setErrorMessage('')
    const { error } = await supabase.rpc('attend_reservation_with_loan', {
      p_reservation_id: reservation.id,
      p_copy_id: copyId,
      p_due_at: boliviaDateTimeToIso(dueAt),
    })
    if (error) {
      setErrorMessage(error.message)
      setBusy(false)
      return
    }
    notify('Reserva atendida y préstamo registrado.')
    onAttended()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="icon-button close" onClick={onClose} aria-label="Cerrar">×</button>
        <p className="eyebrow">Atención de reserva</p>
        <h2>{reservation.books?.title}</h2>
        <p>Estudiante: <strong>{reservation.profiles?.full_name || '—'}</strong></p>
        {loading ? <p className="empty">Cargando ejemplares y plazo configurado…</p> : errorMessage ? <p className="form-message">{errorMessage}</p> : (
          <>
            <label>Ejemplar disponible
              <select required value={copyId} onChange={(event) => setCopyId(event.target.value)} disabled={!copies.length}>
                {copies.length ? copies.map((copy) => <option key={copy.id} value={copy.id}>{copy.inventory_code}</option>) : <option value="">No hay ejemplares disponibles</option>}
              </select>
            </label>
            <label>Fecha y hora de vencimiento
              <input type="datetime-local" required min={boliviaDateTimeInput()} value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
            </label>
            <p className="muted">El plazo inicial se calcula usando la configuración de días de préstamo.</p>
          </>
        )}
        {errorMessage && !loading && copies.length > 0 && <p className="form-message">{errorMessage}</p>}
        <div className="actions modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
          <button className="primary" type="submit" disabled={loading || busy || !copies.length || !copyId}>{busy ? 'Registrando…' : 'Atender y registrar préstamo'}</button>
        </div>
      </form>
    </div>
  )
}

function LibrarianPanel({ notify }) {
  const [tab, setTab] = useState('catalogo')
  const [rows, setRows] = useState([])
  const [copies, setCopies] = useState([])
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(false)
  const [reservationToAttend, setReservationToAttend] = useState(null)
  const now = useCurrentTime()
  const [bookForm, setBookForm] = useState({ catalog_code: '', title: '', author: '', isbn: '', category: '', publisher: '', publication_year: '' })
  const [copyForm, setCopyForm] = useState({ book_id: '', inventory_code: '', status: 'disponible' })
  const [loanForm, setLoanForm] = useState({ user_id: '', copy_ids: [], due_at: '' })

  async function load(nextTab = tab) {
    setLoading(true)
    let table
    let select = '*'
    let order = 'created_at'
    if (nextTab === 'catalogo') { table = 'books'; select = '*, copies(*)'; order = 'title' }
    if (nextTab === 'prestamos') { table = 'loans'; select = '*, profiles!loans_user_id_fkey(full_name), loan_items(*, copies(inventory_code, books(title)))'; order = 'loan_date' }
    if (nextTab === 'reservas') { table = 'reservations'; select = '*, profiles(full_name), books(title,author)'; order = 'created_at' }
    if (nextTab === 'multas') { table = 'fines'; select = '*, profiles!fines_user_id_fkey(full_name), loans!fines_loan_id_fkey(id)'; order = 'generated_at' }
    if (nextTab === 'estudiantes') { table = 'profiles'; select = '*'; order = 'full_name' }
    if (nextTab === 'historial') { table = 'movement_log'; select = '*, profiles(full_name)'; order = 'created_at' }
    let request = supabase.from(table).select(select).order(order, { ascending: false })
    if (nextTab === 'catalogo') request = supabase.from(table).select(select).order(order)
    const { data, error } = await request
    if (error) notify(error.message, 'error')
    else setRows(data || [])
    setLoading(false)
  }

  async function loadChoices() {
    const [{ data: copyData, error: copyError }, { data: studentData, error: studentError }, { data: setting, error: settingError }] = await Promise.all([
      supabase.from('copies').select('id, inventory_code, status, books(title)').eq('status', 'disponible'),
      supabase.from('profiles').select('id, full_name, registration_code, enabled').eq('role', 'student'),
      supabase.from('settings').select('value').eq('key', 'loan_period_days').maybeSingle(),
    ])
    if (copyError || studentError) {
      notify(copyError?.message || studentError?.message || 'No se pudieron cargar los datos del préstamo.', 'error')
      return
    }
    if (settingError) notify(settingError.message, 'error')
    setCopies(copyData || [])
    setStudents(studentData || [])
    const loanDays = Math.max(1, Number(setting?.value || 14))
    setLoanForm((current) => current.due_at ? current : {
      ...current,
      due_at: boliviaDateTimeInput(Date.now() + loanDays * 86400000),
    })
  }

  useEffect(() => { load(tab); loadChoices() }, [tab])

  async function saveBook(event) {
    event.preventDefault()
    const payload = { ...bookForm, catalog_code: bookForm.catalog_code.trim() || null, publication_year: bookForm.publication_year ? Number(bookForm.publication_year) : null }
    const { error } = await supabase.from('books').insert(payload)
    if (error) notify(error.message, 'error')
    else { notify('Libro registrado correctamente.'); setBookForm({ catalog_code: '', title: '', author: '', isbn: '', category: '', publisher: '', publication_year: '' }); load('catalogo') }
  }

  async function saveCopy(event) {
    event.preventDefault()
    const { error } = await supabase.from('copies').insert(copyForm)
    if (error) notify(error.message, 'error')
    else { notify('Ejemplar registrado correctamente.'); setCopyForm({ book_id: '', inventory_code: '', status: 'disponible' }); loadChoices(); load('catalogo') }
  }

  async function updateCopy(id, status) {
    const { error } = await supabase.from('copies').update({ status }).eq('id', id)
    if (error) notify(error.message, 'error')
    else { notify('Estado del ejemplar actualizado.'); load('catalogo') }
  }

  async function createLoan(event) {
    event.preventDefault()
    if (!loanForm.user_id || !loanForm.copy_ids.length || !loanForm.due_at) return notify('Selecciona estudiante, ejemplares y fecha/hora de vencimiento.', 'error')
    if (!window.confirm('¿Confirmar el registro del préstamo?')) return
    const { error } = await supabase.rpc('create_loan', {
      p_user_id: loanForm.user_id,
      p_copy_ids: loanForm.copy_ids,
      p_due_at: boliviaDateTimeToIso(loanForm.due_at),
    })
    if (error) notify(error.message, 'error')
    else { notify('Préstamo registrado correctamente.'); setLoanForm({ user_id: '', copy_ids: [], due_at: '' }); loadChoices(); load('prestamos') }
  }

  async function returnItem(itemId, condition) {
    if (!window.confirm(`¿Registrar la devolución con estado físico ${condition}?`)) return
    const { error } = await supabase.rpc('return_loan_item', { p_loan_item_id: itemId, p_condition: condition })
    if (error) notify(error.message, 'error')
    else { notify('Devolución registrada correctamente.'); load('prestamos'); loadChoices() }
  }

  async function manageReservation(id, status) {
    const { error } = await supabase.rpc('manage_reservation', { p_reservation_id: id, p_status: status })
    if (error) notify(error.message, 'error')
    else { notify(`Reserva ${status}.`); load('reservas') }
  }

  async function completeReservationAttendance() {
    setReservationToAttend(null)
    await Promise.all([load('reservas'), loadChoices()])
  }

  async function regularizeFine(id) {
    const receipt = window.prompt('Ingresa el código o referencia de la constancia presentada:')
    if (!receipt?.trim()) return
    const { error } = await supabase.rpc('regularize_fine', { p_fine_id: id, p_receipt: receipt.trim() })
    if (error) notify(error.message, 'error')
    else { notify('Multa acreditada correctamente.'); load('multas') }
  }

  async function exportReport(type) {
    const period = document.queryElementById('report-period')?.value
    let reportData = rows
    if (type !== tab) {
      const table = type === 'catalogo' ? 'books' : type === 'historial' ? 'movement_log' : type === 'reservas' ? 'reservations' : type === 'multas' ? 'fines' : 'loans'
      const select = type === 'catalogo' ? '*, copies(*)' : type === 'prestamos' ? '*, profiles!loans_user_id_fkey(full_name)' : type === 'reservas' ? '*, profiles(full_name), books(title)' : type === 'multas' ? '*, profiles!fines_user_id_fkey(full_name)' : '*'
      const { data } = await supabase.from(table).select(select).limit(1000)
      reportData = data || []
    }
    const columns = type === 'prestamos'
      ? [{ key: 'student', label: 'Estudiante' }, { key: 'status', label: 'Estado' }, { key: 'due', label: 'Vencimiento' }]
      : [{ key: 'label', label: 'Registro' }, { key: 'value', label: 'Dato' }]
    const reportRows = type === 'prestamos'
      ? reportData.map((row) => ({ student: row.profiles?.full_name, status: getLoanStatus(row), due: row.due_at ? dateTime(row.due_at) : date(row.due_date) }))
      : reportData.map((row) => ({ label: row.title || row.profiles?.full_name || row.operation || row.id, value: row.status || row.amount || row.inventory_code || '' }))
    downloadPdf(`Reporte administrativo - ${type}`, columns, reportRows, period ? `Desde/hasta: ${period}` : 'Periodo no especificado')
  }

  const bookOptions = rows.filter((row) => tab === 'catalogo')

  return (
    <main>
      <div className="page-heading"><div><p className="eyebrow">Administración</p><h1>Panel de bibliotecario</h1></div>
        {['catalogo', 'prestamos', 'reservas', 'multas', 'estudiantes', 'historial', 'reportes'].includes(tab) && tab !== 'reportes' && <button className="secondary" onClick={() => exportReport(tab)}>Exportar PDF</button>}
      </div>
      <div className="tabs scroll-tabs">
        {['catalogo', 'prestamos', 'reservas', 'multas', 'estudiantes', 'historial', 'reportes'].map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}
      </div>

      {tab === 'catalogo' && (
        <div className="admin-grid">
          <form className="panel-card" onSubmit={saveBook}>
            <h2>Registrar libro</h2>
            <label>Código de catálogo<input value={bookForm.catalog_code} onChange={(e) => setBookForm({ ...bookForm, catalog_code: e.target.value.toUpperCase() })} placeholder="Ej. LIB-004" /></label>
            <label>Título<input required value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} /></label>
            <div className="form-grid"><label>Autor<input required value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} /></label><label>ISBN<input value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} /></label></div>
            <div className="form-grid"><label>Categoría<input value={bookForm.category} onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })} /></label><label>Año publicación<input type="number" min="1000" max="2100" value={bookForm.publication_year} onChange={(e) => setBookForm({ ...bookForm, publication_year: e.target.value })} /></label></div>
            <button className="primary" type="submit">Guardar libro</button>
          </form>
          <form className="panel-card" onSubmit={saveCopy}>
            <h2>Registrar ejemplar</h2>
            <label>Libro<select required value={copyForm.book_id} onChange={(e) => setCopyForm({ ...copyForm, book_id: e.target.value })}><option value="">Seleccionar</option>{rows.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}</select></label>
            <label>Código de inventario<input required value={copyForm.inventory_code} onChange={(e) => setCopyForm({ ...copyForm, inventory_code: e.target.value })} /></label>
            <label>Estado<select value={copyForm.status} onChange={(e) => setCopyForm({ ...copyForm, status: e.target.value })}>{Object.entries(copyStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <button className="primary" type="submit">Guardar ejemplar</button>
          </form>
        </div>
      )}

      {tab === 'prestamos' && (
        <div className="admin-grid">
          <form className="panel-card" onSubmit={createLoan}>
            <h2>Registrar préstamo</h2>
            <label>Estudiante<select required value={loanForm.user_id} onChange={(e) => setLoanForm({ ...loanForm, user_id: e.target.value })}><option value="">Seleccionar</option>{students.filter((student) => student.enabled).map((student) => <option key={student.id} value={student.id}>{student.full_name || 'Sin nombre'} — {student.registration_code || 'Sin código'}</option>)}</select></label>
            <label>Ejemplares disponibles<div className="check-list">{copies.map((copy) => <label key={copy.id} className="check-row"><input type="checkbox" checked={loanForm.copy_ids.includes(copy.id)} onChange={(e) => setLoanForm({ ...loanForm, copy_ids: e.target.checked ? [...loanForm.copy_ids, copy.id] : loanForm.copy_ids.filter((id) => id !== copy.id) })} />{copy.inventory_code} — {copy.books?.title}</label>)}</div></label>
            <label>Fecha y hora de vencimiento (Bolivia)<input type="datetime-local" required min={boliviaDateTimeInput()} value={loanForm.due_at} onChange={(e) => setLoanForm({ ...loanForm, due_at: e.target.value })} /></label>
            <button className="primary" type="submit">Confirmar préstamo</button>
          </form>
          <section className="panel-card">
            <h2>Préstamos activos</h2>
            {rows.map((row) => <article className="record" key={row.id}>
              <div><strong>{row.profiles?.full_name || 'Estudiante'}</strong>
                {row.loan_items?.filter((item) => item.status === 'vigente').map((item) => <div className="return-row" key={item.id}><span>{item.copies?.inventory_code} — {item.copies?.books?.title}</span><div><button className="secondary small" onClick={() => returnItem(item.id, 'Bueno')}>Bueno</button><button className="danger-text small" onClick={() => returnItem(item.id, 'Dañado')}>Dañado</button></div></div>)}
              </div>
              <div><Status value={getLoanStatus(row, now)} /><p>Vence: {row.due_at ? dateTime(row.due_at) : date(row.due_date)}</p></div>
            </article>)}
            {!rows.length && <p className="empty">No hay préstamos registrados.</p>}
          </section>
        </div>
      )}

      {loading ? <p className="empty">Cargando...</p> : (
        <>
          {tab === 'catalogo' && <section className="table-wrap"><table><thead><tr><th>Código</th><th>Título</th><th>Autor</th><th>Ejemplares</th><th>Disponibilidad</th></tr></thead><tbody>{rows.map((book) => <tr key={book.id}><td>{book.catalog_code || '—'}{book.is_demo && <div><span className="demo-badge">DEMO</span></div>}</td><td>{book.title}</td><td>{book.author}</td><td>{book.copies?.length || 0}</td><td><div className="copy-list">{book.copies?.map((copy) => <span key={copy.id} className="copy-chip"><b>{copy.inventory_code}</b><select value={copy.status} onChange={(e) => updateCopy(copy.id, e.target.value)}>{Object.entries(copyStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></span>)}</div></td></tr>)}</tbody></table></section>}

          {tab === 'reservas' && <section className="table-wrap"><table><thead><tr><th>Estudiante</th><th>Libro</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.profiles?.full_name || '—'}</td><td>{row.books?.title}</td><td>{date(row.created_at)}</td><td><Status value={row.status} /></td><td>{row.status === 'activa' && <div className="actions"><button className="secondary" onClick={() => setReservationToAttend(row)}>Atender</button><button className="danger-text" onClick={() => manageReservation(row.id, 'cancelada')}>Cancelar</button></div>}</td></tr>)}</tbody></table></section>}

          {tab === 'multas' && <section className="table-wrap"><table><thead><tr><th>Estudiante</th><th>Importe</th><th>Días</th><th>Estado</th><th>Acreditación</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.profiles?.full_name || '—'}</td><td>{money(row.amount)}</td><td>{row.days_late}</td><td><Status value={row.status} /></td><td>{row.status === 'pendiente' ? <button className="secondary" onClick={() => regularizeFine(row.id)}>Acreditar</button> : <span>{row.receipt || 'Saldada'}</span>}</td></tr>)}</tbody></table></section>}

          {tab === 'estudiantes' && <section className="table-wrap"><table><thead><tr><th>Estudiante</th><th>Código</th><th>Estado</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.full_name || '—'}</td><td>{row.registration_code || '—'}</td><td><Status value={row.enabled ? 'habilitado' : 'inhabilitado'} /></td></tr>)}</tbody></table></section>}

          {tab === 'historial' && <section className="table-wrap"><table><thead><tr><th>Operación</th><th>Responsable</th><th>Registro</th><th>Fecha</th><th>Anterior</th><th>Nuevo</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.operation}</td><td>{row.profiles?.full_name || 'Sistema'}</td><td>{row.entity_type} #{row.entity_id?.slice(0, 8)}</td><td>{date(row.created_at)}</td><td>{row.previous_state || '—'}</td><td>{row.new_state || '—'}</td></tr>)}</tbody></table></section>}

          {tab === 'reportes' && <section className="panel-card"><h2>Reportes administrativos</h2><label>Periodo de consulta<input id="report-period" type="text" placeholder="Ej. 01/11/2026 - 30/11/2026" /></label><div className="report-grid">{[
            ['Préstamos vigentes y vencidos', 'prestamos'], ['Reservas activas y atendidas', 'reservas'], ['Multas pendientes y saldadas', 'multas'], ['Movimientos del periodo', 'historial'], ['Estado de ejemplares', 'catalogo'],
          ].map(([label, type]) => <button key={type} className="report-card" onClick={() => exportReport(type)}><strong>{label}</strong><span>Generar PDF</span></button>)}</div></section>}
        </>
      )}
      {reservationToAttend && (
        <AttendReservationModal
          reservation={reservationToAttend}
          onClose={() => setReservationToAttend(null)}
          onAttended={completeReservationAttendance}
          notify={notify}
        />
      )}
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [view, setView] = useState('catalogo')
  const [authOpen, setAuthOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [dark, setDark] = useState(() => localStorage.getItem('ucb-theme') === 'dark')

  function notify(message, type = 'success') {
    setToast({ message, type })
    window.clearTimeout(window.ucbToastTimer)
    window.ucbToastTimer = window.setTimeout(() => setToast(null), 5000)
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('ucb-theme', dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    if (!supabaseConfigured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session?.user) {
      setProfile(null)
      setView('catalogo')
      return
    }
    supabase.from('profiles').select('*').eq('id', session.user.id).single().then(({ data, error }) => {
      if (error) notify(error.message, 'error')
      else setProfile(data)
    })
  }, [session])

  async function logout() {
    await supabase.auth.signOut()
    setProfile(null)
    setView('catalogo')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setView('catalogo')} aria-label="Ir al catálogo">
          <span className="brand-mark">UCB</span>
          <span><b>Biblioteca</b><small>Universitaria</small></span>
        </button>
        <nav>
          <button className={view === 'catalogo' ? 'active' : ''} onClick={() => setView('catalogo')}>Catálogo</button>
          {profile?.role === 'student' && <button className={view === 'student' ? 'active' : ''} onClick={() => setView('student')}>Mi cuenta</button>}
          {profile?.role === 'librarian' && <button className={view === 'librarian' ? 'active' : ''} onClick={() => setView('librarian')}>Administración</button>}
        </nav>
        <div className="header-actions">
          <button className="icon-button" onClick={() => setDark((value) => !value)} aria-label="Cambiar tema">{dark ? '☀' : '◐'}</button>
          {session ? <button className="secondary" onClick={logout}>Salir</button> : <button className="primary" onClick={() => setAuthOpen(true)}>Iniciar sesión</button>}
        </div>
      </header>

      {!supabaseConfigured && <SetupNotice />}
      {toast && <div className={`toast ${toast.type}`}>{toast.message}</div>}
      {view === 'catalogo' && <Catalog profile={profile} notify={notify} />}
      {view === 'student' && profile?.role === 'student' && <StudentPanel profile={profile} notify={notify} />}
      {view === 'librarian' && profile?.role === 'librarian' && <LibrarianPanel notify={notify} />}
      {authOpen && <AuthPanel onClose={() => setAuthOpen(false)} />}
    </div>
  )
}
