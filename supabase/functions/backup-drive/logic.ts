// Lógica pura del backup (sin Deno ni red): nombres de archivo, qué copias
// conservar y qué archivos faltan copiar. La prueban tests/backup-logic.test.ts.

/** Tablas que se exportan, en orden de restauración (padres antes que hijos). */
export const BACKUP_TABLES = [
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
] as const

/** Clave por la que se ordena cada tabla al exportar (no todas tienen `id`). */
export function orderKey(table: string): string {
  if (table === "allowed_users") return "email"
  if (table === "notificacion_preferencias") return "user_email"
  return "id"
}

export const DB_PREFIX = "usina-base-"
export const DB_SUFFIX = ".json.gz.age"

/** "usina-base-2026-12-01T0700Z.json.gz.age" para la fecha dada (UTC). */
export function dbBackupName(now: Date): string {
  const iso = now.toISOString() // 2026-12-01T07:00:12.345Z
  const day = iso.slice(0, 10)
  const hhmm = iso.slice(11, 13) + iso.slice(14, 16)
  return `${DB_PREFIX}${day}T${hhmm}Z${DB_SUFFIX}`
}

/** Fecha (YYYY-MM-DD) de un nombre de backup de base, o null si no es uno. */
export function dbBackupDay(name: string): string | null {
  if (!name.startsWith(DB_PREFIX) || !name.endsWith(DB_SUFFIX)) return null
  const day = name.slice(DB_PREFIX.length, DB_PREFIX.length + 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
}

/**
 * Qué copias de la base borrar. Se conservan:
 *  - todas las de los últimos `keepDays` días;
 *  - de lo anterior, la primera de cada mes (una mensual, para siempre).
 * Nunca devuelve la copia más reciente, aunque tenga más de `keepDays` días
 * (si el backup dejó de correr, la última copia buena no se toca).
 */
export function backupsToDelete(names: string[], now: Date, keepDays = 30): string[] {
  const dated = names
    .map((name) => ({ name, day: dbBackupDay(name) }))
    .filter((x): x is { name: string; day: string } => x.day !== null)
    .sort((a, b) => (a.name < b.name ? -1 : 1))
  if (dated.length === 0) return []

  const newest = dated[dated.length - 1].name
  const cutoff = new Date(now.getTime() - keepDays * 86_400_000).toISOString().slice(0, 10)
  const firstOfMonth = new Set<string>()
  const seenMonths = new Set<string>()
  for (const x of dated) {
    const month = x.day.slice(0, 7)
    if (!seenMonths.has(month)) {
      seenMonths.add(month)
      firstOfMonth.add(x.name)
    }
  }
  return dated
    .filter((x) => x.name !== newest && x.day < cutoff && !firstOfMonth.has(x.name))
    .map((x) => x.name)
}

/** Nombre en Drive del archivo de Storage `path` ("casos/a/b.pdf" → "casos__a__b.pdf.age"). */
export function storageBackupName(path: string): string {
  return path.replace(/\//g, "__") + ".age"
}

export interface StorageObject {
  path: string
  size: number
}

/**
 * Archivos de Storage que todavía no están en Drive (o cambiaron de tamaño).
 * `inDrive` mapea path → tamaño guardado en el backup.
 */
export function filesToCopy(objects: StorageObject[], inDrive: Map<string, number>): StorageObject[] {
  return objects.filter((o) => inDrive.get(o.path) !== o.size)
}
