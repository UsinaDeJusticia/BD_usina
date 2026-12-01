# Prompt para opencode: activar los backups a Google Drive

Copiar lo que está debajo de la línea. Antes, quien administre Google tiene que
haber hecho el paso 1 de `docs/backups.md` (cuenta de servicio + ID de la
Unidad compartida) y tener a mano el `.json` de la cuenta de servicio.

---

Necesito activar el backup nocturno cifrado de la base de Usina a Google Drive.
Proyecto Supabase: `cvxlbhykhvefufikspsm`. Todo está explicado en
`docs/backups.md` de la rama `main` del repo `UsinaDeJusticia/BD_usina`.

**Reglas:** no modifiques datos ni estructura de la base. Lo único que se crea
es: 3 secrets de edge functions, la función `backup-drive` y un job de
`pg_cron`. **Nunca muestres en tu respuesta** la clave privada, el contenido
del `.json` de Google ni ningún secret.

1. Actualizá el repo: `git checkout main && git pull && npm ci`.
   Verificá que la migración del backup esté aplicada en producción:
   ```bash
   npx supabase migration list --linked
   ```
   `20261201000000` tiene que aparecer en las dos columnas (Local y Remote).
   Si falta en Remote, aplicala con `npx supabase db push --linked` (el
   `--dry-run` primero: tiene que listar sólo esa migración) y avisame.

2. **Claves de cifrado**, en esta computadora:
   ```bash
   node scripts/backup/generar-claves.mjs "%USERPROFILE%\Documents\clave-privada-backup-usina.txt"
   ```
   (o una ruta equivalente fuera del repo). Copiá la **clave pública** (`age1…`)
   que muestra. **No subas la clave privada a ningún lado** y avisame la ruta
   donde quedó, para que la persona responsable la resguarde.

3. **Secrets** (te paso el ID de la Unidad compartida y la ruta del `.json`):
   ```bash
   npx supabase secrets set --project-ref cvxlbhykhvefufikspsm BACKUP_AGE_RECIPIENT="age1…" GDRIVE_DRIVE_ID="<ID>"
   npx supabase secrets set --project-ref cvxlbhykhvefufikspsm GDRIVE_SA_KEY="$(cat <ruta-al-json>)"
   ```
   En Windows, si `$(cat …)` no funciona, usá `--env-file` con un archivo
   temporal que borres enseguida. Verificá con `npx supabase secrets list`
   que estén los tres (más `CRON_SECRET`, que ya existía).

4. **Publicar la función**:
   ```bash
   npx supabase functions deploy backup-drive --project-ref cvxlbhykhvefufikspsm
   ```

5. **Primera corrida a mano** (SQL Editor). Usa los mismos secretos de Vault
   que el aviso de aniversarios:
   ```sql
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
   ```
   Esperá un minuto y mirá el resultado:
   ```sql
   select status_code, left(content, 600) from net._http_response order by created desc limit 1;
   ```
   Tiene que decir `"ok":true` con las filas por tabla (deberían coincidir
   con los conteos de siempre: 147 víctimas, 144 casos, 126 recursos, etc.)
   y los archivos copiados. Si dice `"ok":false`, pasame el error completo
   y **no sigas**.

6. **Probar que la copia se abre**: descargá de la Unidad compartida
   "Backups BD Usina" el archivo `base/usina-base-….json.gz.age` y uno de
   `archivos/` (se llaman con un id, p. ej. `3a51b6….age`), y corré:
   ```bash
   node scripts/backup/abrir-backup.mjs "<ruta-clave-privada>" "<archivo-base>.json.gz.age"
   node scripts/backup/abrir-backup.mjs "<ruta-clave-privada>" "<id>.age" "<archivo-base>.json.gz.age"
   ```
   Reportá sólo los conteos que imprime y si el archivo se restauró en
   `restaurados/` (no muestres nombres, rutas ni datos de personas). Después
   **borrá** todo lo descifrado (`.json`, `.restaurar.sql` y `restaurados/`).

7. **Programar la corrida nocturna** (SQL Editor):
   ```sql
   select cron.schedule('backup-drive', '0 7 * * *', $$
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
   $$);
   select jobid, jobname, schedule, active from cron.job;
   ```

## Reporte
- Ruta donde quedó la clave privada (no su contenido).
- Salida de `secrets list` (sólo nombres).
- Resultado de la primera corrida (paso 5): `ok`, filas por tabla, archivos copiados/pendientes.
- Resultado de abrir las copias (paso 6).
- Salida de `cron.job` (paso 7).
