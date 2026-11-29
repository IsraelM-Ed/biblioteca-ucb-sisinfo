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
4. Después, vuelve a ejecutar **Run** una sola vez por archivo.
5. Si ya aplicaste las primeras cuatro migraciones, ejecuta solamente la quinta para aplicar la zona horaria de Bolivia a vencimientos y multas.
6. Opcional: ejecuta `supabase/seed.sql` para crear libros y ejemplares de demostración.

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
- `return_loan_item`: registra devolución, estado físico y multa por retraso.
- `create_reservation`: reserva de estudiante.
- `manage_reservation`: atención/cancelación/expiración administrativa.
- `regularize_fine`: exige constancia y acredita una multa.

Las reglas configurables son `loan_period_days` y `fine_per_day` en la tabla `settings`. Los valores provisionales son 14 días y 5 unidades monetarias por día; requieren validación institucional.

## Datos de demostración

El archivo `supabase/seed.sql` carga libros y ejemplares con `is_demo = true` e inventarios `DEMO-*`. No crea personas ni credenciales.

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
