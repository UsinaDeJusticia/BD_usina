#!/usr/bin/env node
// Abre un archivo descargado de la Unidad compartida "Backups BD Usina".
//
//   Backup de la base (usina-base-…json.gz.age):
//     node scripts/backup/abrir-backup.mjs <clave-privada.txt> <usina-base-….json.gz.age>
//   → escribe el JSON y, al lado, un .sql para restaurarlo en una base NUEVA
//     (nunca directo en producción).
//
//   Archivo del Storage (archivos/<id>.age): en Drive no tiene la ruta (puede
//   incluir nombres de personas); la ruta está en el índice del backup de la
//   base. Pasá ese backup como tercer argumento:
//     node scripts/backup/abrir-backup.mjs <clave-privada.txt> <id>.age <usina-base-….json.gz.age>
//   → escribe el archivo en restaurados/<ruta original>.
/* eslint-disable no-console -- script de línea de comandos: imprime para quien lo corre */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { buildRestoreSql, decrypt, openDbBackup } from "./restore-lib.mjs"

const [keyFile, input, indexArg] = process.argv.slice(2)
if (!keyFile || !input) {
  console.error("Uso: node scripts/backup/abrir-backup.mjs <clave-privada.txt> <archivo.age> [backup-de-la-base-con-el-índice]")
  process.exit(1)
}
const identity = readFileSync(keyFile, "utf8")
  .split("\n")
  .find((l) => l.startsWith("AGE-SECRET-KEY-"))
if (!identity) {
  console.error("No encontré una clave privada (AGE-SECRET-KEY-…) en " + keyFile)
  process.exit(1)
}
const bytes = readFileSync(input)
const name = basename(input)
try {
  if (name.startsWith("usina-base-")) {
    const backup = await openDbBackup(identity, bytes)
    const out = name.replace(/\.json\.gz\.age$/, ".json")
    writeFileSync(out, JSON.stringify(backup, null, 2))
    const sqlOut = out.replace(/\.json$/, "") + ".restaurar.sql"
    writeFileSync(sqlOut, buildRestoreSql(backup))
    console.log(`Backup del ${backup.creado}`)
    for (const [t, rows] of Object.entries(backup.tablas)) console.log(`  ${t}: ${rows.length} filas`)
    if (backup.archivos) console.log(`  archivos en el índice: ${backup.archivos.length}`)
    console.log(`JSON: ${out}\nSQL para restaurar (en una base nueva): ${sqlOut}`)
  } else {
    const id = name.replace(/\.age$/, "")
    const plain = await decrypt(identity, bytes)
    let out = id
    if (indexArg) {
      const backup = await openDbBackup(identity, readFileSync(indexArg))
      const entry = (backup.archivos ?? []).find((a) => a.id === id)
      if (entry) out = join("restaurados", ...entry.path.split("/").filter((p) => p && p !== ".."))
      else console.error(`El índice de ${basename(indexArg)} no tiene ${id}: probá con un backup de la base más nuevo.`)
    } else {
      console.error("Sin el backup de la base no sé la ruta original: lo guardo con su id.")
    }
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, plain)
    console.log(`Archivo restaurado: ${out}`)
  }
} catch (e) {
  const msg = String(e?.message ?? e)
  console.error(
    /no identity matched|decrypt|header|invalid/i.test(msg)
      ? "No se pudo abrir: esta clave privada no corresponde a este backup (o el archivo está dañado)."
      : `Error: ${msg}`,
  )
  process.exit(1)
}
