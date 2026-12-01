// Funciones para abrir y restaurar los backups de supabase/functions/backup-drive.
// Las usan los scripts de esta carpeta y tests/backup-restore.test.ts.
import { gunzipSync } from "node:zlib"
import { Decrypter, generateX25519Identity, identityToRecipient } from "age-encryption"

/** Orden de restauración (padres antes que hijos). Igual que BACKUP_TABLES. */
export const RESTORE_ORDER = [
  "allowed_users",
  "victimas",
  "hechos",
  "casos",
  "imputados",
  "instancias_judiciales",
  "fechas_juicio",
  "seguimiento",
  "recursos",
  "notificacion_preferencias",
]

/** Par de claves nuevo: { identity: "AGE-SECRET-KEY-1…", recipient: "age1…" }. */
export async function newKeyPair() {
  const identity = await generateX25519Identity()
  return { identity, recipient: await identityToRecipient(identity) }
}

/** Descifra un archivo `.age` con la clave privada. */
export async function decrypt(identity, bytes) {
  const d = new Decrypter()
  d.addIdentity(identity.trim())
  return await d.decrypt(bytes)
}

/** Descifra y descomprime un backup de base → objeto { formato, creado, tablas }. */
export async function openDbBackup(identity, bytes) {
  const gz = await decrypt(identity, bytes)
  return JSON.parse(gunzipSync(Buffer.from(gz)).toString("utf8"))
}

const quote = (s) => "'" + String(s).replace(/'/g, "''") + "'"

/**
 * SQL que inserta las filas del backup en una base con el mismo esquema
 * (supabase/migrations). Pensado para una base NUEVA o vacía: si una fila ya
 * existe (mismo id), se deja la que está (`on conflict do nothing`).
 */
export function buildRestoreSql(backup) {
  const out = [
    `-- Restauración del backup creado ${backup.creado}`,
    "-- Revisar antes de correr. Pensado para una base nueva o vacía.",
    "begin;",
  ]
  for (const table of RESTORE_ORDER) {
    const rows = backup.tablas?.[table]
    if (!rows || rows.length === 0) continue
    out.push(
      `insert into public.${table}`,
      `select * from json_populate_recordset(null::public.${table}, ${quote(JSON.stringify(rows))}::json)`,
      "on conflict do nothing;",
    )
  }
  out.push("commit;")
  return out.join("\n") + "\n"
}
