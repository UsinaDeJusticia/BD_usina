#!/usr/bin/env node
// Abre un archivo descargado de la Unidad compartida "Backups BD Usina".
//
//   node scripts/backup/abrir-backup.mjs <clave-privada.txt> <archivo.age> [salida]
//
// - Backup de la base (usina-base-…json.gz.age): escribe el JSON y, al lado,
//   un .sql para restaurarlo en una base NUEVA (nunca directo en producción).
// - Archivo del Storage (…pdf.age, …jpg.age): escribe el archivo original.
/* eslint-disable no-console -- script de línea de comandos: imprime para quien lo corre */
import { readFileSync, writeFileSync } from "node:fs"
import { basename } from "node:path"
import { buildRestoreSql, decrypt, openDbBackup } from "./restore-lib.mjs"

const [keyFile, input, outArg] = process.argv.slice(2)
if (!keyFile || !input) {
  console.error("Uso: node scripts/backup/abrir-backup.mjs <clave-privada.txt> <archivo.age> [salida]")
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
    const out = outArg ?? name.replace(/\.json\.gz\.age$/, ".json")
    writeFileSync(out, JSON.stringify(backup, null, 2))
    const sqlOut = out.replace(/\.json$/, "") + ".restaurar.sql"
    writeFileSync(sqlOut, buildRestoreSql(backup))
    console.log(`Backup del ${backup.creado}`)
    for (const [t, rows] of Object.entries(backup.tablas)) console.log(`  ${t}: ${rows.length} filas`)
    console.log(`JSON: ${out}\nSQL para restaurar (en una base nueva): ${sqlOut}`)
  } else {
    const out = outArg ?? name.replace(/\.age$/, "").split("__").pop()
    writeFileSync(out, await decrypt(identity, bytes))
    console.log(`Archivo restaurado: ${out} (ruta original: ${name.replace(/\.age$/, "").replace(/__/g, "/")})`)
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
