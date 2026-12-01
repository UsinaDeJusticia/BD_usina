# Backups

Todas las noches (04:00 hora argentina) la edge function `backup-drive` guarda
una copia **cifrada** de la base y de los archivos en la Unidad compartida de
Google Drive **"Backups BD Usina"**.

| Qué | Dónde (en la Unidad compartida) | Cuánto se guarda |
|---|---|---|
| Base de datos completa (víctimas, hechos, casos, imputados, instancias, fechas de juicio, seguimiento, recursos, whitelist, preferencias), en **una sola foto consistente**, más el índice de archivos | `base/usina-base-AAAA-MM-DDTHHMMZ.json.gz.age` | Las de los últimos 30 días + la primera de cada mes, para siempre |
| Fotos y documentos del bucket `archivos-casos` | `archivos/<id>.age` | Todos. Se suben sólo los nuevos (hasta 25 MB por noche). Lo que se borra de la app **queda** en el backup |

En Drive los archivos se llaman con un **id opaco** (`3a51b6….age`): ni el
nombre ni la ruta, que pueden incluir nombres de personas, quedan a la vista.
La relación id → ruta está en el índice, **dentro** del backup cifrado de la base.

Las copias se cifran **antes de salir de Supabase** con `age`. Se abren sólo con
la **clave privada**, que guarda Usina fuera de línea. Ni Google, ni Supabase,
ni quien administre el código pueden leerlas.

> **Sin la clave privada los backups no sirven.** Guardala en dos lugares
> (gestor de contraseñas + papel o pendrive en un lugar seguro).

No depende de GitHub Actions ni de ninguna computadora encendida: lo dispara
`pg_cron` en Supabase, igual que el aviso de aniversarios.

## Configuración (una sola vez)

### 1. Google Cloud: cuenta de servicio (lo hace alguien con cuenta @usinadejusticia.org.ar)

1. Entrar a <https://console.cloud.google.com/> con la cuenta de Usina y crear
   un proyecto: **"Backups BD Usina"**.
2. **APIs y servicios → Biblioteca** → buscar **Google Drive API** → **Habilitar**.
3. **IAM y administración → Cuentas de servicio → Crear cuenta de servicio**.
   Nombre: `backup-bd`. No necesita roles en el proyecto (Continuar → Listo).
4. Abrir la cuenta creada → pestaña **Claves → Agregar clave → Crear clave nueva → JSON**.
   Se descarga un archivo `.json`: es una credencial, tratarlo como contraseña.
   - Si Google dice que la creación de claves está **bloqueada por una política
     de la organización**, un administrador de Workspace tiene que permitirla
     para este proyecto (política `iam.disableServiceAccountKeyCreation`).
5. Copiar el **email** de la cuenta de servicio (termina en `iam.gserviceaccount.com`).
6. En Drive, Unidad compartida **"Backups BD Usina"** → **Gestionar miembros** →
   agregar ese email con el rol **Gestor de contenido** → sin notificar.
7. Copiar el **ID de la Unidad compartida**: es la última parte de la URL al
   abrirla (`https://drive.google.com/drive/folders/ESTE_ES_EL_ID`).

### 2. Claves de cifrado (en la computadora de quien custodia la clave)

```bash
node scripts/backup/generar-claves.mjs clave-privada-backup-usina.txt
```

Guarda la clave privada en ese archivo y muestra la **clave pública** (`age1…`).
Guardar la privada fuera de línea y **borrar el archivo** de la computadora
cuando esté resguardada.

### 3. Supabase: migración, secrets, función y programación

La función usa `backup_export()` (migración `20261201000000_backup_export.sql`).
Tiene que estar aplicada en producción antes de la primera corrida: se aplica
sola al mergear, con la aprobación de *Migraciones a producción* en GitHub
Actions. Si GitHub no tiene minutos de Actions, aplicarla a mano:
`npx supabase db push --linked` (ver `docs/migraciones.md`).

```bash
npx supabase secrets set --project-ref cvxlbhykhvefufikspsm \
  BACKUP_AGE_RECIPIENT="age1…" \
  GDRIVE_DRIVE_ID="<ID de la Unidad compartida>" \
  GDRIVE_SA_KEY="$(cat ruta/al/archivo-de-la-cuenta-de-servicio.json)"
npx supabase functions deploy backup-drive --project-ref cvxlbhykhvefufikspsm
```

(`CRON_SECRET`, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya existen.)
Después de cargar `GDRIVE_SA_KEY`, borrar el `.json` de la computadora.

Programación (SQL Editor), usa los mismos secretos de Vault que el aviso de
aniversarios (`cron_anon_key` y `cron_secret`):

```sql
select cron.schedule(
  'backup-drive',
  '0 7 * * *', -- 07:00 UTC = 04:00 Argentina
  $$
  select net.http_post(
    url     := 'https://cvxlbhykhvefufikspsm.supabase.co/functions/v1/backup-drive',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_anon_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
```

## Verificar que funciona

- **Drive**: cada mañana tiene que haber un `usina-base-…` nuevo en `base/`.
- **Supabase**: *Edge Functions → backup-drive → Logs*. Cada corrida deja un
  resumen: filas por tabla, archivos copiados y pendientes.
- **SQL**:
  ```sql
  select status, return_message, start_time from cron.job_run_details
  where jobid = (select jobid from cron.job where jobname = 'backup-drive')
  order by start_time desc limit 5;
  ```

**Una vez por mes, probar abrir una copia** (ver abajo). Un backup que nunca se
probó no es un backup.

## Restaurar

1. Descargar de Drive el archivo que se necesite.
2. Abrirlo con la clave privada:
   ```bash
   node scripts/backup/abrir-backup.mjs clave-privada-backup-usina.txt usina-base-2026-12-01T0700Z.json.gz.age
   ```
   - Backup de la base → deja el `.json` y un `.restaurar.sql`.
   - Archivo (`archivos/<id>.age`) → pasar también un backup de la base (tiene
     el índice con la ruta original):
     ```bash
     node scripts/backup/abrir-backup.mjs clave-privada-backup-usina.txt 3a51b6….age usina-base-2026-12-01T0700Z.json.gz.age
     ```
     Deja el archivo en `restaurados/<ruta original>`. Para encontrar el id de
     un archivo, abrir el backup de la base y buscar su ruta en `archivos`.
3. **Base de datos**: nunca correr el `.sql` directo en producción. Restaurar en
   una base **nueva** (proyecto de Supabase aparte o `npm run db:start` local,
   que ya tiene el esquema), revisar, y desde ahí recuperar lo que falte.
   Para una ficha o una tabla borrada por error, copiar sólo esas filas.
4. **Archivos**: volver a subirlos desde la app o al bucket con la misma ruta
   (la que quedó en `restaurados/`).

## Si hay que cambiar algo

- **Rotar la clave de cifrado**: generar un par nuevo, actualizar
  `BACKUP_AGE_RECIPIENT`. Las copias viejas se siguen abriendo con la clave
  vieja: **no la descartes** hasta que esas copias venzan (las mensuales no
  vencen).
- **Rotar la credencial de Google**: crear una clave nueva en la cuenta de
  servicio, actualizar `GDRIVE_SA_KEY` y borrar la vieja en Google Cloud.
- La función está en `supabase/functions/backup-drive/`; los scripts para abrir
  y restaurar, en `scripts/backup/`. Los tests (`tests/backup-*.test.ts`)
  prueban el ciclo completo: exportar, cifrar, abrir y restaurar en una base nueva.
