import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const demoAccounts = [
  {
    key: 'ana-rojas',
    name: 'Ana Rojas',
    email: 'ana.rojas.demo@biblioteca-ucb.test',
    role: 'student',
    registrationCode: 'DEMO-ANA',
    scenario: 'Estudiante activa, sin multas pendientes; tiene una reserva y actividad de catálogo.',
  },
  {
    key: 'luis-quispe',
    name: 'Luis Quispe',
    email: 'luis.quispe.demo@biblioteca-ucb.test',
    role: 'student',
    registrationCode: 'DEMO-LUIS',
    scenario: 'Estudiante con una multa pendiente; los nuevos préstamos deben rechazarse.',
  },
  {
    key: 'carla-mamani',
    name: 'Carla Mamani',
    email: 'carla.mamani.demo@biblioteca-ucb.test',
    role: 'student',
    registrationCode: 'DEMO-CARLA',
    scenario: 'Estudiante con préstamo vencido del libro LIB-004; puede procesarse la devolución.',
  },
  {
    key: 'bibliotecario',
    name: 'Bibliotecario Demo',
    email: 'bibliotecario.demo@biblioteca-ucb.test',
    role: 'librarian',
    registrationCode: 'DEMO-BIBLIOTECARIO',
    scenario: 'Bibliotecario con acceso a operaciones administrativas y movimientos.',
  },
]

const booksToCreate = [
  { catalog_code: 'LIB-001', title: 'Introducción a los Sistemas de Información', author: 'Equipo de demostración', category: 'Informática' },
  { catalog_code: 'LIB-002', title: 'Sistemas Operativos Modernos', author: 'Equipo de demostración', category: 'Informática' },
  { catalog_code: 'LIB-003', title: 'Bases de Datos', author: 'Equipo de demostración', category: 'Informática' },
  { catalog_code: 'LIB-004', title: 'Fundamentos de Ingeniería de Software', author: 'Equipo de demostración', category: 'Ingeniería' },
  { catalog_code: 'LIB-005', title: 'Cálculo de una Variable', author: 'Equipo de demostración', category: 'Matemáticas' },
]

function requireDemoTarget(url) {
  const parsedUrl = new URL(url)
  if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.endsWith('.supabase.co')) {
    throw new Error('La carga demo requiere la URL HTTPS de un proyecto Supabase alojado.')
  }
  const projectRef = parsedUrl.hostname.slice(0, -'.supabase.co'.length)
  if (!projectRef || projectRef !== process.env.DEMO_SUPABASE_PROJECT_REF) {
    throw new Error('DEMO_SUPABASE_PROJECT_REF debe coincidir con el proyecto Supabase de demostración.')
  }
  if (process.env.DEMO_SEED_CONFIRM !== 'SEED_ONLY_DEDICATED_DEMO_PROJECT') {
    throw new Error('Confirma que este es un proyecto Supabase exclusivo de demostración con DEMO_SEED_CONFIRM.')
  }
  if (process.env.CI) {
    throw new Error('La carga de usuarios demo solo puede ejecutarse manualmente desde un entorno local.')
  }
  return projectRef
}

function loadSavedCredentials() {
  const path = '.env.demo.local'
  if (!existsSync(path)) return []
  const contents = readFileSync(path, 'utf8')
  const line = contents.split(/\r?\n/).find((item) => item.startsWith('VITE_DEMO_ACCOUNTS_JSON='))
  if (!line) return []
  try {
    return JSON.parse(JSON.parse(line.slice('VITE_DEMO_ACCOUNTS_JSON='.length)))
  } catch {
    throw new Error('.env.demo.local contiene credenciales demo ilegibles; corrige o elimina ese archivo antes de continuar.')
  }
}

function generatePassword() {
  return `${randomBytes(24).toString('base64url')}aA1!`
}

function persistCredentials(credentials) {
  const serialized = JSON.stringify(JSON.stringify(credentials))
  writeFileSync('.env.demo.local', `VITE_DEMO_ACCOUNTS_JSON=${serialized}\n`, { encoding: 'utf8', mode: 0o600 })
}

function boliviaDate(offsetDays = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type) => Number(parts.find((item) => item.type === type)?.value)
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') + offsetDays, 12))
    .toISOString()
    .slice(0, 10)
}

function boliviaTimestamp(date, hour = 12) {
  const localHour = String(hour).padStart(2, '0')
  return new Date(`${date}T${localHour}:00:00-04:00`).toISOString()
}

function failOnError(error, action) {
  if (error) throw new Error(`${action}: ${error.message}`)
}

async function findAuthUserByEmail(client, email) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 1000 })
    failOnError(error, 'No se pudieron consultar las cuentas de autenticación')
    const found = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())
    if (found) return found
    if (data.users.length < 1000) return null
  }
}

async function ensureAuthUser(client, account, password) {
  const existing = await findAuthUserByEmail(client, account.email)
  const userMetadata = {
    full_name: account.name,
    is_demo: true,
    demo_account_key: account.key,
  }

  if (existing && existing.user_metadata?.demo_account_key !== account.key) {
    throw new Error(`El correo ${account.email} ya pertenece a una cuenta que no está identificada como demo; no se modificó.`)
  }

  if (existing) {
    const { data, error } = await client.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { ...existing.user_metadata, ...userMetadata },
    })
    failOnError(error, `No se pudo actualizar la cuenta demo ${account.key}`)
    return data.user
  }

  const { data, error } = await client.auth.admin.createUser({
    email: account.email,
    password,
    email_confirm: true,
    user_metadata: userMetadata,
  })
  failOnError(error, `No se pudo crear la cuenta demo ${account.key}`)
  return data.user
}

async function ensureBook(client, book) {
  const { data: matchingBooks, error: findError } = await client
    .from('books')
    .select('id,catalog_code,title,is_demo')
    .eq('catalog_code', book.catalog_code)
    .limit(2)
  failOnError(findError, `No se pudo consultar ${book.catalog_code}`)
  if (matchingBooks.length > 1) throw new Error(`Hay más de un registro ${book.catalog_code}; corrige el catálogo antes de cargar demos.`)
  if (matchingBooks[0]) return matchingBooks[0]

  const { data: legacyBooks, error: legacyError } = await client
    .from('books')
    .select('id,catalog_code,title,is_demo')
    .eq('title', book.title)
    .eq('is_demo', true)
    .is('catalog_code', null)
    .limit(2)
  failOnError(legacyError, `No se pudo consultar el libro demo ${book.title}`)
  if (legacyBooks.length > 1) throw new Error(`Hay varios libros demo titulados "${book.title}"; no se asignó un código automáticamente.`)
  if (legacyBooks[0]) {
    const { data, error } = await client
      .from('books')
      .update({ catalog_code: book.catalog_code })
      .eq('id', legacyBooks[0].id)
      .select('id,catalog_code,title,is_demo')
      .single()
    failOnError(error, `No se pudo conservar y codificar el libro ${book.catalog_code}`)
    return data
  }

  const { data, error } = await client
    .from('books')
    .insert({ ...book, is_demo: true })
    .select('id,catalog_code,title,is_demo')
    .single()
  failOnError(error, `No se pudo crear el libro demo ${book.catalog_code}`)
  return data
}

async function ensureCopy(client, copy) {
  const { data: existingRows, error: findError } = await client
    .from('copies')
    .select('id,is_demo')
    .eq('inventory_code', copy.inventory_code)
    .limit(2)
  failOnError(findError, `No se pudo consultar el ejemplar ${copy.inventory_code}`)
  if (existingRows.length > 1) throw new Error(`El inventario ${copy.inventory_code} no es único.`)
  if (existingRows[0] && !existingRows[0].is_demo) {
    throw new Error(`El código ${copy.inventory_code} ya pertenece a un ejemplar real; no se modificó.`)
  }

  const { error } = existingRows[0]
    ? await client.from('copies').update(copy).eq('id', existingRows[0].id)
    : await client.from('copies').insert(copy)
  failOnError(error, `No se pudo preparar el ejemplar ${copy.inventory_code}`)
}

async function upsertDemo(client, table, row) {
  const { data, error } = await client
    .from(table)
    .upsert({ ...row, is_demo: true }, { onConflict: 'demo_key' })
    .select('id')
    .single()
  failOnError(error, `No se pudo guardar el registro demo ${row.demo_key}`)
  return data.id
}

async function main() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('Configura VITE_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY localmente en .env; no compartas ni publiques la clave de servicio.')
  }
  const projectRef = requireDemoTarget(url)
  const client = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const savedCredentials = loadSavedCredentials()
  const credentials = demoAccounts.map((account) => ({
    key: account.key,
    name: account.name,
    role: account.role,
    scenario: account.scenario,
    email: account.email,
    password: savedCredentials.find((saved) => saved.key === account.key)?.password || generatePassword(),
  }))
  persistCredentials(credentials)

  const profiles = {}
  for (let index = 0; index < demoAccounts.length; index += 1) {
    const account = demoAccounts[index]
    const user = await ensureAuthUser(client, account, credentials[index].password)
    const { data: profile, error } = await client
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: account.name,
        registration_code: `${account.registrationCode}-${user.id.slice(0, 8).toUpperCase()}`,
        role: account.role,
        enabled: true,
        is_demo: true,
        demo_key: account.key,
      }, { onConflict: 'id' })
      .select('id')
      .single()
    failOnError(error, `No se pudo preparar el perfil de ${account.name}`)
    profiles[account.key] = profile.id
  }

  const books = {}
  for (const book of booksToCreate) {
    books[book.catalog_code] = await ensureBook(client, book)
  }

  const copies = [
    { inventory_code: 'DEMO-LIB-001-A', catalog_code: 'LIB-001', status: 'disponible' },
    { inventory_code: 'DEMO-LIB-001-B', catalog_code: 'LIB-001', status: 'disponible' },
    { inventory_code: 'DEMO-LIB-002-A', catalog_code: 'LIB-002', status: 'prestado' },
    { inventory_code: 'DEMO-LIB-003-A', catalog_code: 'LIB-003', status: 'disponible' },
    { inventory_code: 'DEMO-LIB-004-A', catalog_code: 'LIB-004', status: 'prestado' },
    { inventory_code: 'DEMO-LIB-005-A', catalog_code: 'LIB-005', status: 'disponible' },
    { inventory_code: 'DEMO-LIB-005-B', catalog_code: 'LIB-005', status: 'mantenimiento' },
  ]
  const copyIds = {}
  for (const copy of copies) {
    const row = {
      inventory_code: copy.inventory_code,
      book_id: books[copy.catalog_code].id,
      status: copy.status,
      is_demo: true,
    }
    await ensureCopy(client, row)
    const { data, error } = await client
      .from('copies')
      .select('id')
      .eq('inventory_code', copy.inventory_code)
      .single()
    failOnError(error, `No se pudo consultar ${copy.inventory_code}`)
    copyIds[copy.inventory_code] = data.id
  }

  const { data: settings, error: settingsError } = await client
    .from('settings')
    .select('value')
    .eq('key', 'fine_per_day')
    .single()
  failOnError(settingsError, 'No se pudo leer la tarifa de multa configurada')
  const finePerDay = Number(settings.value)
  if (!Number.isFinite(finePerDay) || finePerDay < 0) throw new Error('La tarifa configurada de multa no es válida.')

  const date = {
    today: boliviaDate(0),
    future: boliviaDate(7),
    carlaDue: boliviaDate(-5),
    luisDue: boliviaDate(-10),
    anaReturnedDue: boliviaDate(-18),
    anaReturnedAt: boliviaDate(-16),
    anaDamagedDue: boliviaDate(-24),
    anaDamagedAt: boliviaDate(-24),
  }
  const dueAt = (day, hour = 18) => boliviaTimestamp(day, hour)
  const createdAt = (day) => boliviaTimestamp(day, 12)

  const loans = {}
  const loanRows = [
    {
      demo_key: 'ana-active-lib-002',
      user_id: profiles['ana-rojas'],
      librarian_id: profiles.bibliotecario,
      loan_date: date.today,
      due_date: date.future,
      due_at: dueAt(date.future),
      status: 'vigente',
      created_at: createdAt(date.today),
    },
    {
      demo_key: 'carla-overdue-lib-004',
      user_id: profiles['carla-mamani'],
      librarian_id: profiles.bibliotecario,
      loan_date: boliviaDate(-12),
      due_date: date.carlaDue,
      due_at: dueAt(date.carlaDue),
      status: 'vencido',
      created_at: createdAt(boliviaDate(-12)),
    },
    {
      demo_key: 'luis-returned-pending-fine',
      user_id: profiles['luis-quispe'],
      librarian_id: profiles.bibliotecario,
      loan_date: boliviaDate(-20),
      due_date: date.luisDue,
      due_at: dueAt(date.luisDue),
      status: 'devuelto',
      created_at: createdAt(boliviaDate(-20)),
    },
    {
      demo_key: 'ana-returned-good',
      user_id: profiles['ana-rojas'],
      librarian_id: profiles.bibliotecario,
      loan_date: boliviaDate(-22),
      due_date: date.anaReturnedDue,
      due_at: dueAt(date.anaReturnedDue),
      status: 'devuelto',
      created_at: createdAt(boliviaDate(-22)),
    },
    {
      demo_key: 'ana-returned-damaged',
      user_id: profiles['ana-rojas'],
      librarian_id: profiles.bibliotecario,
      loan_date: boliviaDate(-28),
      due_date: date.anaDamagedDue,
      due_at: dueAt(date.anaDamagedDue),
      status: 'devuelto',
      created_at: createdAt(boliviaDate(-28)),
    },
  ]
  for (const loan of loanRows) loans[loan.demo_key] = await upsertDemo(client, 'loans', loan)

  const loanItems = {}
  const loanItemRows = [
    { demo_key: 'ana-active-lib-002-item', loan_id: loans['ana-active-lib-002'], copy_id: copyIds['DEMO-LIB-002-A'], status: 'vigente', returned_at: null, physical_condition: null },
    { demo_key: 'carla-overdue-lib-004-item', loan_id: loans['carla-overdue-lib-004'], copy_id: copyIds['DEMO-LIB-004-A'], status: 'vigente', returned_at: null, physical_condition: null },
    { demo_key: 'luis-returned-pending-fine-item', loan_id: loans['luis-returned-pending-fine'], copy_id: copyIds['DEMO-LIB-005-A'], status: 'devuelto', returned_at: dueAt(boliviaDate(-7), 12), physical_condition: 'Bueno' },
    { demo_key: 'ana-returned-good-item', loan_id: loans['ana-returned-good'], copy_id: copyIds['DEMO-LIB-001-A'], status: 'devuelto', returned_at: dueAt(date.anaReturnedAt, 12), physical_condition: 'Bueno' },
    { demo_key: 'ana-returned-damaged-item', loan_id: loans['ana-returned-damaged'], copy_id: copyIds['DEMO-LIB-005-B'], status: 'devuelto', returned_at: dueAt(date.anaDamagedAt, 12), physical_condition: 'Dañado' },
  ]
  for (const item of loanItemRows) loanItems[item.demo_key] = await upsertDemo(client, 'loan_items', item)

  await upsertDemo(client, 'fines', {
    demo_key: 'luis-pending-fine',
    user_id: profiles['luis-quispe'],
    loan_id: loans['luis-returned-pending-fine'],
    loan_item_id: loanItems['luis-returned-pending-fine-item'],
    days_late: 3,
    amount: 3 * finePerDay,
    status: 'pendiente',
    generated_at: createdAt(boliviaDate(-6)),
    regularized_at: null,
    librarian_id: profiles.bibliotecario,
    receipt: null,
  })
  await upsertDemo(client, 'fines', {
    demo_key: 'ana-settled-fine',
    user_id: profiles['ana-rojas'],
    loan_id: loans['ana-returned-good'],
    loan_item_id: loanItems['ana-returned-good-item'],
    days_late: 2,
    amount: 2 * finePerDay,
    status: 'saldada',
    generated_at: createdAt(boliviaDate(-15)),
    regularized_at: createdAt(boliviaDate(-14)),
    librarian_id: profiles.bibliotecario,
    receipt: 'DEMO-CONSTANCIA-ANA',
  })

  const reservations = [
    {
      demo_key: 'ana-active-reservation-lib-004',
      user_id: profiles['ana-rojas'],
      book_id: books['LIB-004'].id,
      status: 'activa',
      created_at: createdAt(boliviaDate(-2)),
      expires_at: dueAt(boliviaDate(5)),
      attended_at: null,
    },
    {
      demo_key: 'carla-waiting-reservation-lib-002',
      user_id: profiles['carla-mamani'],
      book_id: books['LIB-002'].id,
      status: 'activa',
      created_at: createdAt(boliviaDate(-1)),
      expires_at: dueAt(boliviaDate(6)),
      attended_at: null,
    },
  ]
  const reservationIds = {}
  for (const reservation of reservations) {
    reservationIds[reservation.demo_key] = await upsertDemo(client, 'reservations', reservation)
  }

  const activityRows = [
    { demo_key: 'ana-history-search-lib-001', operation: 'Consulta de catálogo: libros disponibles', actor_id: profiles['ana-rojas'], entity_type: 'book', entity_id: books['LIB-001'].id, previous_state: null, new_state: 'consultado', metadata: { scenario: 'catalog_search' }, created_at: createdAt(boliviaDate(-3)) },
    { demo_key: 'ana-history-search-lib-003', operation: 'Consulta de disponibilidad: LIB-003', actor_id: profiles['ana-rojas'], entity_type: 'book', entity_id: books['LIB-003'].id, previous_state: null, new_state: 'consultado', metadata: { scenario: 'availability_check' }, created_at: createdAt(boliviaDate(-2)) },
    { demo_key: 'ana-history-reservation', operation: 'Reserva creada para LIB-004', actor_id: profiles['ana-rojas'], entity_type: 'reservation', entity_id: reservationIds['ana-active-reservation-lib-004'], previous_state: null, new_state: 'activa', metadata: { scenario: 'reservation' }, created_at: createdAt(boliviaDate(-2)) },
    { demo_key: 'luis-history-pending-fine', operation: 'Préstamos bloqueados por multa pendiente', actor_id: profiles['luis-quispe'], entity_type: 'fine', entity_id: null, previous_state: null, new_state: 'pendiente', metadata: { scenario: 'loan_blocked_by_fine' }, created_at: createdAt(boliviaDate(-1)) },
    { demo_key: 'carla-history-overdue-loan', operation: 'Préstamo vencido pendiente de devolución: LIB-004', actor_id: profiles['carla-mamani'], entity_type: 'loan', entity_id: loans['carla-overdue-lib-004'], previous_state: null, new_state: 'vencido', metadata: { scenario: 'overdue_return' }, created_at: createdAt(date.carlaDue) },
    { demo_key: 'librarian-history-demo-seed', operation: 'Datos de demostración preparados', actor_id: profiles.bibliotecario, entity_type: 'demo_seed', entity_id: null, previous_state: null, new_state: 'vigente', metadata: { scenario: 'demo_setup' }, created_at: createdAt(date.today) },
  ]
  for (const activity of activityRows) await upsertDemo(client, 'movement_log', activity)

  const { data: blockedFine, error: fineCheckError } = await client
    .from('fines')
    .select('id')
    .eq('demo_key', 'luis-pending-fine')
    .eq('status', 'pendiente')
    .maybeSingle()
  failOnError(fineCheckError, 'No se pudo verificar la multa de Luis')
  const { data: overdueLoan, error: loanCheckError } = await client
    .from('loans')
    .select('id,due_date,status')
    .eq('demo_key', 'carla-overdue-lib-004')
    .single()
  failOnError(loanCheckError, 'No se pudo verificar el préstamo vencido de Carla')
  if (!blockedFine || overdueLoan.status !== 'vencido' || overdueLoan.due_date >= date.today) {
    throw new Error('La verificación de los escenarios demo encontró datos inconsistentes.')
  }

  console.log(`Datos demo cargados en el proyecto ${projectRef}.`)
  console.log('Credenciales (solo para esta instancia local de demostración):')
  for (const account of credentials) {
    console.log(`${account.name} (${account.role}) | ${account.email} | ${account.password}`)
  }
  console.log('Las credenciales también están en .env.demo.local, que está excluido de Git.')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
