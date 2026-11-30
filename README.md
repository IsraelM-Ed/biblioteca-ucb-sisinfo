# Biblioteca Universitaria UCB

Aplicación web con Vite, React y Supabase para catálogo, reservas, préstamos, devoluciones, multas, trazabilidad y reportes PDF.

## Requisitos

- Node.js 20.19+ o 22.12+
- Proyecto de Supabase

## Configuración

La guía completa está en [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

### Resumen rápido

1. Copia `.env.example` como `.env`.
2. En Supabase, abre **Project Settings > API Keys**. Si tu panel no muestra esa opción, utiliza **Connect > App Frameworks > Vite**. Copia:
   - **Project URL** en `VITE_SUPABASE_URL`
   - **Publishable key** o **anon public key** en `VITE_SUPABASE_ANON_KEY`
3. Abre **SQL Editor** y ejecuta estos archivos, siempre en este orden:
   1. `supabase/migrations/202611290001_library_schema.sql`
   2. `supabase/migrations/202611290002_library_rls_and_rpc.sql`
   3. `supabase/migrations/202611290003_reservation_checkout.sql`
   4. `supabase/migrations/202611290004_create_loan_datetime.sql`
   5. `supabase/migrations/202611290005_bolivia_timezone.sql`
   6. `supabase/migrations/202611300006_demo_data_support.sql`
   7. `supabase/migrations/202611300007_fine_calculation_by_due_time.sql`
4. Después, vuelve a ejecutar **Run** una sola vez por archivo.
5. Si ya aplicaste las primeras seis migraciones, ejecuta solamente la séptima para que las multas consideren la hora exacta de vencimiento.
6. Opcional: ejecuta `supabase/seed.sql` para cargar solo los libros demo antiguos.

Puedes volver a ejecutar `seed.sql`: los libros de demostración existentes no se duplican y los códigos de ejemplares son estables.

```bash
npm install
npm run dev
```

Abrir: `http://localhost:5173`.

## Crear el primer bibliotecario

El registro normal crea estudiantes. Crea primero al usuario en **Authentication > Users > Add user** o mediante registro en la aplicación y luego ejecuta en SQL Editor con su UUID:

```sql
update public.profiles
set role = 'librarian',
    enabled = true,
    full_name = 'Bibliotecario principal'
where id = 'UUID_DEL_USUARIO';
```

No uses contraseñas institucionales reales ni compartas la clave `service_role`.

## Operaciones críticas

Los préstamos, devoluciones, reservas y acreditación de multas utilizan funciones PostgreSQL `SECURITY DEFINER` protegidas por el rol de bibliotecario y transacciones con bloqueos `FOR UPDATE`.

- `create_loan`: valida usuario habilitado, multas pendientes, disponibilidad y reserva prioritaria.
- `attend_reservation_with_loan`: atiende la reserva y crea el préstamo con un vencimiento de fecha y hora en una transacción.
- Las fechas y horas del sistema se muestran y validan en `America/La_Paz`.
- `return_loan_item`: registra devolución, estado físico y multa por retraso. Cuenta cada periodo iniciado de 24 horas desde `due_at`; la multa se crea al registrar la devolución, no mientras el ejemplar siga prestado.
- `create_reservation`: reserva de estudiante.
- `manage_reservation`: atención/cancelación/expiración administrativa.
- `regularize_fine`: exige constancia y acredita una multa.

Las reglas configurables son `loan_period_days` y `fine_per_day` en la tabla `settings`. Los valores provisionales son 14 días y 5 unidades monetarias por día; requieren validación institucional.

## Datos de demostración

La carga completa se ejecuta solamente contra un proyecto Supabase dedicado a demostraciones; nunca la ejecutes sobre producción.

1. En `.env`, agrega localmente la clave `SUPABASE_SERVICE_ROLE_KEY` y confirma el proyecto demo con `DEMO_SUPABASE_PROJECT_REF` y `DEMO_SEED_CONFIRM=SEED_ONLY_DEDICATED_DEMO_PROJECT`. El script valida que la referencia coincida con la URL y requiere esa confirmación.
2. Ejecuta `npm run seed:demo`. Crea/actualiza las cuatro cuentas mediante Supabase Auth Admin, asigna perfiles y hace upsert de libros, ejemplares, préstamos, devoluciones, multas, reservas y movimientos identificados con `is_demo`/`demo_key`.
3. Las contraseñas aleatorias se escriben solo en `.env.demo.local` (ignorado por Git) y se muestran localmente al terminar. No se guardan en la base de datos en texto plano. Volver a ejecutar el comando restablece los escenarios iniciales, no duplica sus filas y conserva las credenciales locales.
4. Ejecuta `npm run dev:demo`. La ventana de inicio de sesión mostrará las cuentas y permitirá completar sus credenciales **solo en Vite modo demo local**. El build de GitHub Pages/producción no incluye esa sección.

Identidades estables: `ana.rojas.demo@biblioteca-ucb.test`, `luis.quispe.demo@biblioteca-ucb.test`, `carla.mamani.demo@biblioteca-ucb.test` y `bibliotecario.demo@biblioteca-ucb.test`. Las contraseñas generadas se consultan en la sección **Usuarios de demostración** o en el `.env.demo.local` privado.

| Cuenta | Escenario preparado |
|---|---|
| Ana Rojas | Sin multas pendientes; préstamo vigente, devolución buena y saldada, devolución dañada, reservas e historial de búsquedas |
| Luis Quispe | Multa pendiente; el RPC de préstamos debe rechazar nuevos préstamos |
| Carla Mamani | Préstamo vencido de `LIB-004`; devolverlo debe calcular la multa y actualizar el ejemplar |
| Bibliotecario Demo | Préstamos, devoluciones, reservas, multas, estudiantes y movimientos |

Para demostrar los casos: consulta el catálogo como Ana; reserva `LIB-002` que está prestado; revisa sus reservas/historial; como bibliotecario presta un ejemplar disponible de `LIB-001`; intenta prestar a Luis o usar el ejemplar ocupado `DEMO-LIB-002-A` para ver el rechazo; devuelve `DEMO-LIB-004-A` de Carla para generar multa; finalmente acredita la multa pendiente de Luis con una referencia de constancia. Los cambios hechos en cuentas demo quedan marcados automáticamente como demo.

## Pruebas y compilación

```bash
npm test
npm run build
```

Las pruebas automatizadas cubren cálculo de retraso, no generación de multa el mismo día y validación básica de acreditación.

## Despliegue

El repositorio incluye un workflow que construye y publica el frontend en GitHub Pages al hacer push a `main`.

1. En GitHub, abre **Settings > Secrets and variables > Actions > Variables** y crea:
   - `VITE_SUPABASE_URL`: URL del proyecto Supabase.
   - `VITE_SUPABASE_ANON_KEY`: clave pública `publishable` o `anon`.
2. Abre **Settings > Pages** y elige **Source: GitHub Actions**.
3. Envía los cambios a la rama `main`. Revisa **Actions** hasta que termine el workflow **Deploy to GitHub Pages**.
4. El sitio se publica en <https://israelm-ed.github.io/biblioteca-ucb-sisinfo/>.
5. En Supabase, abre **Authentication > URL Configuration** y agrega la URL del sitio a **Redirect URLs**:
   `https://israelm-ed.github.io/biblioteca-ucb-sisinfo/**`

GitHub Pages solo sirve archivos estáticos; Supabase sigue siendo necesario para autenticación y persistencia. La clave `publishable`/`anon` está diseñada para el frontend y se protege con RLS. Nunca subas `.env`, contraseñas ni la clave `service_role`.
