#!/usr/bin/env node
// Genera el par de claves del backup. Correrlo EN LA COMPUTADORA de quien va a
// custodiar la clave privada (nunca en un servidor):
//
//   node scripts/backup/generar-claves.mjs clave-privada-backup-usina.txt
//
// - Guarda la clave PRIVADA en el archivo indicado. Guardala fuera de línea
//   (gestor de contraseñas + una copia en papel o pendrive). Sin ella, los
//   backups no se pueden abrir. Nunca la subas a ningún lado.
// - Muestra la clave PÚBLICA (age1…): esa va al secret BACKUP_AGE_RECIPIENT.
/* eslint-disable no-console -- script de línea de comandos: imprime para quien lo corre */
import { existsSync, writeFileSync } from "node:fs"
import { newKeyPair } from "./restore-lib.mjs"

const file = process.argv[2]
if (!file) {
  console.error("Uso: node scripts/backup/generar-claves.mjs <archivo-para-la-clave-privada>")
  process.exit(1)
}
if (existsSync(file)) {
  console.error(`${file} ya existe: no lo piso. Elegí otro nombre.`)
  process.exit(1)
}
const { identity, recipient } = await newKeyPair()
writeFileSync(file, `# Clave privada de los backups de la BD de Usina. NO COMPARTIR.\n# Pública: ${recipient}\n${identity}\n`, {
  mode: 0o600,
})
console.log(`Clave privada guardada en: ${file}`)
console.log(`Clave pública (para BACKUP_AGE_RECIPIENT):\n${recipient}`)
