# Configuración paso a paso de Supabase

Esta guía explica cómo conectar y preparar la base de datos. No necesitas usar la terminal ni modificar archivos desde Supabase.

## 1. Crear el proyecto

1. Ingresa a https://supabase.com/dashboard.
2. Selecciona **New project**.
3. Elige una organización, escribe un nombre y una contraseña segura para la base de datos.
4. Espera a que Supabase termine de crear el proyecto.

## 2. Obtener las claves públicas

Supabase cambió recientemente los nombres de esta sección. Usa la opción disponible en tu panel:

### Método nuevo: API Keys

1. Dentro del proyecto, abre **Project Settings** en el menú lateral izquierdo.
2. Busca y abre **API Keys**.
3. Copia el **Project URL**.
4. En **Publishable and secret API keys**, busca la clave **Publishable**.
5. Copia solamente la clave marcada como **Publishable**.

Si no ves **Publishable and secret API keys**, usa la pestaña o sección **Legacy API keys** y copia la clave **anon public**.

### Si aparece el botón Connect

1. Haz clic en **Connect** en la parte superior del proyecto.
2. Selecciona **App Frameworks** y luego **Vite**.
3. Copia la URL que corresponde a `VITE_SUPABASE_URL`.
4. Copia la clave que corresponde a `VITE_SUPABASE_ANON_KEY`.

### Si no aparece API Keys ni Connect

1. Abre **Project Settings**.
2. Abre **General**.
3. Copia el **Reference ID** del proyecto.
4. Usa como URL: `https://TU-REFERENCE-ID.supabase.co`.
5. La clave pública debe obtenerse desde **Project Settings > API Keys** o **Legacy API keys**.

En la raíz de este proyecto, copia `.env.example` y renómbralo como `.env`.

```dotenv
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICA
```

No uses ni publiques la clave `service_role`. Las aplicaciones frontend deben usar únicamente la clave pública.

## 3. Crear las tablas y políticas

1. En Supabase, abre **SQL Editor**.
2. Selecciona **New query**.
3. Abre el archivo `supabase/migrations/202611290001_library_schema.sql` desde Visual Studio Code.
4. Copia todo el contenido del archivo.
5. Pega el contenido en la consulta de Supabase.
6. Presiona **Run** una sola vez.
7. No continúes si aparece un error en rojo.

Repite exactamente el mismo proceso con:

```text
supabase/migrations/202611290002_library_rls_and_rpc.sql
```

Después ejecuta:

```text
supabase/migrations/202611290003_reservation_checkout.sql
```

Finalmente ejecuta:

```text
supabase/migrations/202611290004_create_loan_datetime.sql
```

Ejecuta también la migración de zona horaria:

```text
supabase/migrations/202611290005_bolivia_timezone.sql
```

Ejecuta la migración que prepara el soporte de cuentas y registros demo:

```text
supabase/migrations/202611300006_demo_data_support.sql
```

Ejecuta la migración que calcula multas desde la hora exacta de vencimiento:

```text
supabase/migrations/202611300007_fine_calculation_by_due_time.sql
```

**Orden obligatorio:**

```text
1. 202611290001_library_schema.sql
2. 202611290002_library_rls_and_rpc.sql
3. 202611290003_reservation_checkout.sql
4. 202611290004_create_loan_datetime.sql
5. 202611290005_bolivia_timezone.sql
6. 202611300006_demo_data_support.sql
7. 202611300007_fine_calculation_by_due_time.sql
```

Ejecutar el segundo archivo primero puede producir errores porque necesita que existan las tablas creadas por el primero.
Si ya aplicaste las primeras seis migraciones, aplica únicamente la séptima para actualizar el cálculo de multas.

Si apareció el error `syntax error at or near ";"` en la línea 46, vuelve a copiar el archivo corregido completo
`202611290002_library_rls_and_rpc.sql` y ejecútalo otra vez. No ejecutes solo una parte de la consulta:

1. Crea una consulta nueva en **SQL Editor**.
2. Elimina cualquier consulta anterior.
3. Copia todo el contenido corregido del archivo.
4. Presiona **Run**.

## 4. Comprobar que las tablas existen

En **SQL Editor**, ejecuta:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'profiles', 'settings', 'books', 'copies', 'reservations',
    'loans', 'loan_items', 'fines', 'movement_log'
  )
order by table_name;
```

Debes obtener estas nueve tablas:

```text
books
copies
fines
loan_items
loans
movement_log
profiles
reservations
settings
```

Comprueba las funciones críticas:

```sql
select routine_name
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'create_reservation', 'create_loan', 'return_loan_item',
    'manage_reservation', 'regularize_fine'
  )
order by routine_name;
```

## 5. Crear cuentas de prueba

La aplicación puede registrar estudiantes desde su pantalla de inicio de sesión.

El disparador `on_auth_user_created` crea automáticamente un registro en `profiles` con rol `student`.

Para crear un estudiante manualmente:

1. Abre **Authentication > Users**.
2. Selecciona **Add user**.
3. Ingresa una dirección de correo de prueba y una contraseña temporal.
4. Confirma el usuario.

## 6. Convertir una cuenta en bibliotecario

Primero crea el usuario desde la aplicación o desde **Authentication > Users**.

Luego abre **SQL Editor** y reemplaza `TU-UUID-AQUI` por el **UUID** visible en **Authentication > Users**:

```sql
update public.profiles
set role = 'librarian',
    enabled = true,
    full_name = 'Bibliotecario principal'
where id = 'TU-UUID-AQUI';
```

Ejecuta:

```sql
select id, full_name, role, enabled
from public.profiles
where role = 'librarian';
```

El resultado debe mostrar al usuario como `librarian`.

No cambies el rol modificando directamente las tablas desde la aplicación, ni uses la clave `service_role` en el frontend.

## 7. Cargar datos de demostración

Hay dos opciones:

### Solo catálogo

Ejecuta `supabase/seed.sql` en **SQL Editor**. Crea únicamente libros y ejemplares `DEMO-*`; no crea personas ni contraseñas.

### Cuentas y escenarios completos

**No ejecutes la carga en una base de producción ni en la base con datos reales.** Crea un proyecto Supabase separado, exclusivo para demo, aplica las seis migraciones anteriores y copia `.env.example` a `.env`.

En el `.env` local, conserva las dos variables públicas de conexión y añade:

```dotenv
SUPABASE_SERVICE_ROLE_KEY=clave-secreta-del-proyecto-demo
DEMO_SUPABASE_PROJECT_REF=referencia-del-proyecto-demo
DEMO_SEED_CONFIRM=SEED_ONLY_DEDICATED_DEMO_PROJECT
```

Obtén la referencia en **Project Settings > General > Reference ID**. La clave de servicio es privada: no la pongas en variables `VITE_`, no la compartas ni la subas a Git.

Desde PowerShell, en la raíz del proyecto:

```powershell
npm install
npm run seed:demo
npm run dev:demo
```

El script verifica que la referencia coincida con la URL del proyecto y exige la confirmación explícita. Crea cuatro usuarios mediante Supabase Auth Admin, perfiles, libros, ejemplares, reservas, préstamos, devoluciones, multas e historial. Los registros demo quedan marcados. La carga es idempotente: puede repetirse sin duplicar sus registros etiquetados y restablece los escenarios iniciales.

Las contraseñas aleatorias se escriben solo en `.env.demo.local` (archivo ignorado por Git) y aparecen localmente al terminar el script. En `npm run dev:demo`, la pantalla de inicio de sesión muestra las cuentas y completa credenciales al pulsar **Usar cuenta**. Esta sección no aparece en el build de producción ni en GitHub Pages. No compartas la ventana ni el archivo de credenciales durante una exposición pública.

| Cuenta | Correo | Escenario |
|---|---|---|
| Ana Rojas | `ana.rojas.demo@biblioteca-ucb.test` | Estudiante activa, sin multas pendientes |
| Luis Quispe | `luis.quispe.demo@biblioteca-ucb.test` | Multa pendiente; préstamos bloqueados por la regla SQL |
| Carla Mamani | `carla.mamani.demo@biblioteca-ucb.test` | Préstamo vencido de `LIB-004`, preparado para devolución |
| Bibliotecario Demo | `bibliotecario.demo@biblioteca-ucb.test` | Operaciones de bibliotecario y consulta de estudiantes |

Las contraseñas no son fijas: consúltalas en **Usuarios de demostración** o en el `.env.demo.local` de la máquina que ejecutó la carga. Si se pierde ese archivo, repetir `npm run seed:demo` genera nuevas credenciales y actualiza las cuentas demo.

#### Guion de los diez casos de uso

1. Inicia sesión con Ana y luego con Bibliotecario Demo para mostrar la diferencia de paneles y permisos.
2. Busca `LIB-004` o un título y revisa el código, ejemplares y disponibilidad.
3. Como Ana, reserva `LIB-002`, cuyo ejemplar `DEMO-LIB-002-A` está prestado; consulta la reserva después.
4. En el panel de estudiante, consulta reservas, préstamos, multas e historial personal.
5. Como bibliotecario, registra un préstamo a Ana con un ejemplar disponible de `LIB-001`.
6. Intenta prestar a Luis: el RPC debe rechazarlo por multa pendiente. Para disponibilidad, el ejemplar prestado `DEMO-LIB-002-A` no aparece como disponible; si se intenta enviar manualmente, la función SQL también debe rechazarlo.
7. En préstamos, devuelve `DEMO-LIB-004-A` de Carla y elige **Bueno** o **Dañado**; revisa la actualización de estado físico y disponibilidad.
8. La devolución atrasada de Carla debe generar automáticamente una multa por la tarifa `fine_per_day`.
9. En **Multas**, acredita la multa pendiente de Luis ingresando el identificador de una constancia de pago; la función existente exige una referencia no vacía, no valida pagos con un proveedor externo.
10. Consulta **Reservas** como bibliotecario para ver las activas, atiende una seleccionando fecha y hora, o cancela una para demostrar los estados.

También se pueden repetir dos operaciones de préstamo sobre el mismo ejemplar: la transacción y el bloqueo `FOR UPDATE` existentes impiden que se preste dos veces. El historial conserva las operaciones hechas por el sistema. Las consultas de catálogo de estudiantes se incluyen como eventos de demostración precargados porque el catálogo actual no persiste automáticamente cada búsqueda.

**Limitación funcional:** no existe integración con pasarela o conciliación bancaria; la acreditación de una multa confirma una referencia/constancia textual ingresada por el bibliotecario. La operación sí cambia el estado de la multa dentro de la base de datos.

## 8. Iniciar la aplicación

Después de crear `.env`:

```powershell
npm install
npm run dev
```

Abre la dirección que muestre Vite, normalmente:

```text
http://localhost:5173
```

## Confirmación por correo electrónico

El documento del proyecto requiere autenticación, pero no exige que Supabase confirme las cuentas por correo.

Para deshabilitar la confirmación durante el prototipo:

1. Abre el proyecto de Supabase.
2. Ve a **Authentication**.
3. Abre **Sign In / Providers** o **Providers**.
4. Selecciona **Email**.
5. Desactiva **Confirm email**.
6. Guarda los cambios.

El recorrido puede variar según la versión del panel, pero suele aparecer como:

```text
Authentication > Providers > Email > Confirm email
```

Al deshabilitarlo, el registro puede iniciar la sesión inmediatamente sin revisar el correo.

## 9. Publicar en GitHub Pages

El repositorio incluye `.github/workflows/deploy.yml`. Cada push a la rama `main` construye la aplicación y publica `dist/` en GitHub Pages.

1. En GitHub, abre el repositorio y ve a **Settings > Secrets and variables > Actions > Variables**.
2. Crea estas variables del repositorio:
   - `VITE_SUPABASE_URL`: URL de Project Settings / API Keys.
   - `VITE_SUPABASE_ANON_KEY`: clave pública Publishable o anon.
3. Abre **Settings > Pages** y elige **GitHub Actions** como fuente.
4. Ve a **Authentication > URL Configuration** en Supabase y agrega esta dirección a **Redirect URLs**:
   `https://israelm-ed.github.io/biblioteca-ucb-sisinfo/**`
5. Envía los cambios a `main` y revisa el workflow **Deploy to GitHub Pages** en la pestaña **Actions**.

La URL del sitio será <https://israelm-ed.github.io/biblioteca-ucb-sisinfo/>.
GitHub Pages solo aloja el frontend; la base de datos y autenticación continúan en Supabase.
No subas `.env` ni la clave `service_role`.

## 10. Problemas frecuentes

### “Invalid API key” o “Failed to fetch”

- Comprueba que `.env` está en la raíz del proyecto, junto a `package.json`.
- Reinicia `npm run dev` después de modificar `.env`.
- Confirma que el archivo usa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
- Usa la clave pública, nunca la clave `service_role`.

### “relation does not exist”

Ejecutaste una consulta antes de aplicar las migraciones o no ejecutaste el primer archivo.

### “permission denied”

El usuario no tiene el rol correcto en `public.profiles`, o las políticas RLS no están aplicadas. Comprueba:

```sql
select id, full_name, role, enabled
from public.profiles
where id = auth.uid();
```

Si el usuario debería ser bibliotecario, actualiza su rol siguiendo el paso 6.

### Error al ejecutar el seed

No ejecutes `seed.sql` varias veces. Primero elimina únicamente los registros marcados como demostración si necesitas volver a cargarlo:

```sql
delete from public.copies where is_demo = true;
delete from public.books where is_demo = true;
```

Este borrado solo afecta a registros con `is_demo = true`.
