// Backup nocturno cifrado a Google Drive.
//
// Disparada por pg_cron (ver docs/backups.md). En cada corrida:
//  1. Exporta las tablas de la base en una sola foto consistente (RPC
//     backup_export) junto con el índice de archivos, lo comprime y lo cifra
//     con `age` → "base/usina-base-AAAA-MM-DDTHHMMZ.json.gz.age".
//  2. Copia, cifrados, los archivos del bucket `archivos-casos` que todavía no
//     están en Drive → "archivos/<id>.age". El nombre es un id opaco: la ruta
//     (que puede incluir nombres de personas) sólo está en el índice cifrado. Hasta 25 MB por noche (límites
//     de la edge function); lo que falta sigue la noche siguiente. Lo que se
//     borra del Storage queda en Drive.
//  3. Borra copias viejas de la base: quedan las de los últimos 30 días y la
//     primera de cada mes.
//
// Todo se cifra ANTES de salir de Supabase con la clave pública
// BACKUP_AGE_RECIPIENT. Sólo quien tenga la clave privada (fuera de línea)
// puede abrir las copias: ni Google ni Supabase.
//
// Seguridad: exige el header `x-cron-secret` (secret CRON_SECRET, el mismo
// que usa check-anniversaries). Sin ese secret configurado, no corre.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2"
import { Encrypter } from "npm:age-encryption@0.3.1"
import { Drive, getAccessToken, type ServiceAccount } from "./drive.ts"
import {
  BACKUP_TABLES,
  backupsToDelete,
  dbBackupName,
  filesToCopy,
  indexStorage,
  type StorageObject,
} from "./logic.ts"

const BUCKET = "archivos-casos"
/** Margen para no pasarse del límite de tiempo de la edge function. */
const TIME_BUDGET_MS = Number(Deno.env.get("BACKUP_TIME_BUDGET_MS") ?? 110_000)
/** Tope de archivos por corrida (CPU y memoria de la edge function). Lo que
 *  no entra se copia la noche siguiente. Un archivo solo siempre entra. */
const MAX_FILE_BYTES_PER_RUN = Number(Deno.env.get("BACKUP_MAX_FILE_BYTES") ?? 25 * 1024 * 1024)

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const ab = enc.encode(a)
  const bb = enc.encode(b)
  let diff = ab.length ^ bb.length
  for (let i = 0; i < Math.max(ab.length, bb.length); i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0)
  return diff === 0
}

function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Falta el secret ${name}`)
  return v
}

async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function encrypt(recipient: string, data: Uint8Array): Promise<Uint8Array> {
  const e = new Encrypter()
  e.addRecipient(recipient)
  return await e.encrypt(data)
}

// deno-lint-ignore no-explicit-any
type Supa = SupabaseClient<any, "public", "public", any, any>

/** Todas las tablas en UNA consulta (una sola foto consistente): ver la migración 20261201000000. */
async function exportTables(supabase: Supa) {
  const { data, error } = await supabase.rpc("backup_export")
  if (error) throw new Error(`Exportando la base (backup_export): ${error.message}`)
  const tables = data as Record<string, unknown[]>
  const counts: Record<string, number> = {}
  for (const table of BACKUP_TABLES) {
    if (!Array.isArray(tables?.[table])) throw new Error(`backup_export no devolvió la tabla ${table}`)
    counts[table] = tables[table].length
  }
  return { tables, counts }
}

/** Todos los archivos del bucket (recorre las carpetas). */
async function listStorage(supabase: Supa, prefix = ""): Promise<StorageObject[]> {
  const out: StorageObject[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000, offset })
    if (error) throw new Error(`Listando Storage (${prefix || "/"}): ${error.message}`)
    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id === null) out.push(...(await listStorage(supabase, path))) // carpeta
      else out.push({ path, size: Number(item.metadata?.size ?? 0) })
    }
    if (!data || data.length < 1000) break
  }
  return out
}

Deno.serve(async (req) => {
  const started = Date.now()
  try {
    const cronSecret = Deno.env.get("CRON_SECRET")
    if (!cronSecret) return new Response("CRON_SECRET no configurado", { status: 500 })
    if (!safeEqual(req.headers.get("x-cron-secret") ?? "", cronSecret)) {
      return new Response("No autorizado", { status: 401 })
    }

    const recipient = env("BACKUP_AGE_RECIPIENT")
    if (!recipient.startsWith("age1")) throw new Error("BACKUP_AGE_RECIPIENT no es una clave pública de age")
    const sa = JSON.parse(env("GDRIVE_SA_KEY")) as ServiceAccount
    const drive = new Drive(await getAccessToken(sa), env("GDRIVE_DRIVE_ID"))
    const supabase = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false },
    })

    // Índice de archivos del Storage (id opaco → ruta). Va dentro del backup
    // cifrado de la base: en Drive los archivos sólo tienen el id.
    const objects = await indexStorage(await listStorage(supabase))

    // 1. Base de datos (una sola foto) + índice de archivos
    const now = new Date()
    const { tables, counts } = await exportTables(supabase)
    const payload = { formato: 2, creado: now.toISOString(), tablas: tables, archivos: objects }
    const plain = new TextEncoder().encode(JSON.stringify(payload))
    const sealed = await encrypt(recipient, await gzip(plain))
    const baseFolder = await drive.folder("base")
    const dbName = dbBackupName(now)
    await drive.upload(baseFolder, dbName, sealed, { tipo: "base", formato: "2" })

    // 2. Archivos del Storage que faltan. En Drive: "<id>.age", sin la ruta.
    const archivosFolder = await drive.folder("archivos")
    const inDrive = new Map<string, number>()
    for (const f of await drive.list(archivosFolder)) {
      if (f.appProperties?.id) inDrive.set(f.appProperties.id, Number(f.appProperties.size ?? -1))
    }
    const pending = filesToCopy(objects, inDrive)
    let copied = 0
    let copiedBytes = 0
    const failed: string[] = []
    for (const obj of pending) {
      if (Date.now() - started > TIME_BUDGET_MS) break
      if (copied > 0 && copiedBytes + obj.size > MAX_FILE_BYTES_PER_RUN) break
      const { data, error } = await supabase.storage.from(BUCKET).download(obj.path)
      if (error || !data) {
        failed.push(obj.id)
        continue
      }
      const bytes = new Uint8Array(await data.arrayBuffer())
      await drive.upload(archivosFolder, `${obj.id}.age`, await encrypt(recipient, bytes), {
        id: obj.id,
        size: String(obj.size),
      })
      copied++
      copiedBytes += obj.size
    }

    // 3. Retención de copias de la base
    const existing = await drive.list(baseFolder)
    const toDelete = new Set(backupsToDelete(existing.map((f) => f.name), now))
    for (const f of existing) if (toDelete.has(f.name)) await drive.trash(f.id)

    const summary = {
      ok: true,
      base: { archivo: dbName, bytes: sealed.length, filas: counts },
      archivos: { copiados: copied, pendientes: pending.length - copied - failed.length, fallidos: failed },
      copias_borradas: toDelete.size,
      segundos: Math.round((Date.now() - started) / 1000),
    }
    console.log(JSON.stringify(summary))
    return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error("backup-drive:", message)
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
})
