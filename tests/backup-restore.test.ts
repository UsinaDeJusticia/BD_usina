// Ciclo completo del backup sobre el esquema real: exportar → comprimir →
// cifrar → abrir con la clave privada → SQL de restauración → base nueva →
// mismas filas. Requiere TEST_DATABASE_URL; sin ella se saltea.
import { gzipSync } from "node:zlib"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Client } from "pg"
import { Encrypter } from "age-encryption"
import { createMigratedDb } from "./helpers/migrated-db"
import { BACKUP_TABLES } from "../supabase/functions/backup-drive/logic"
import { buildRestoreSql, newKeyPair, openDbBackup, RESTORE_ORDER } from "../scripts/backup/restore-lib.mjs"

const ADMIN_URL = process.env.TEST_DATABASE_URL
const run = ADMIN_URL ? describe : describe.skip

let origen: { db: Client; drop: () => Promise<void> }
let destino: { db: Client; drop: () => Promise<void> }

const SEED = `
insert into allowed_users(email) values ('ana@usina.org'), ('beto@usina.org');
insert into victimas(id, nombre_completo, fecha_nacimiento, notas_adicionales, foto_path)
  values ('a0000000-0000-0000-0000-00000000000a', 'María José O''Brien', '1990-03-04', 'Comillas '' y "dobles" y ñ', 'fotos-perfil/a.jpg');
insert into hechos(id, victima_id, provincia, fecha_hecho) values ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'Córdoba', '2024-01-01');
insert into casos(id, victima_id, hecho_id, estado) values ('ca000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'Sentencia');
insert into imputados(id, hecho_id, apellido_nombre, prision_perpetua) values ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Imputado Uno', true);
insert into instancias_judiciales(imputado_id, numero_causa) values ('11000000-0000-0000-0000-000000000001', 'C-1');
insert into fechas_juicio(imputado_id, fecha_audiencia) values ('11000000-0000-0000-0000-000000000001', '2025-02-02');
insert into seguimiento(hecho_id, lista_contactos_familiares, tipo_acompanamiento, primer_contacto)
  values ('10000000-0000-0000-0000-000000000001', '[{"nombre":"Ana","telefono":"11 5555-0000"}]', array['Asesoramiento Legal'], true);
insert into recursos(hecho_id, tipo, titulo, url) values ('10000000-0000-0000-0000-000000000001', 'Nota', 'Sentencia', 'https://x.org/s.pdf');
`

/** Lo mismo que hace la edge function: una sola llamada a backup_export(). */
async function exportar(db: Client) {
  const tablas = (await db.query("select public.backup_export() r")).rows[0].r as Record<string, unknown[]>
  return { formato: 2, creado: new Date().toISOString(), tablas, archivos: [] }
}

run("backup: exportar, cifrar, abrir y restaurar", () => {
  beforeAll(async () => {
    origen = await createMigratedDb(ADMIN_URL!, `usina_bk_src_${process.pid}`)
    destino = await createMigratedDb(ADMIN_URL!, `usina_bk_dst_${process.pid}`)
    await origen.db.query(SEED)
  })

  afterAll(async () => {
    await origen?.drop()
    await destino?.drop()
  })

  it("el orden de restauración es el mismo que el de exportación", () => {
    expect(RESTORE_ORDER).toEqual([...BACKUP_TABLES])
  })

  it("backup_export devuelve todas las tablas y sólo lo puede usar service_role", async () => {
    const tablas = (await origen.db.query("select public.backup_export() r")).rows[0].r
    expect(Object.keys(tablas).sort()).toEqual([...BACKUP_TABLES].sort())
    const r = await origen.db.query(`select
      has_function_privilege('anon', 'public.backup_export()', 'execute') anon,
      has_function_privilege('authenticated', 'public.backup_export()', 'execute') auth,
      has_function_privilege('service_role', 'public.backup_export()', 'execute') service`)
    expect(r.rows[0]).toEqual({ anon: false, auth: false, service: true })
  })

  it("restaura en una base nueva exactamente las mismas filas", async () => {
    const backup = await exportar(origen.db)
    const { identity, recipient } = await newKeyPair()
    const e = new Encrypter()
    e.addRecipient(recipient)
    const sellado = await e.encrypt(gzipSync(Buffer.from(JSON.stringify(backup))))

    const abierto = await openDbBackup(identity, sellado)
    await destino.db.query(buildRestoreSql(abierto))

    expect(await exportar(destino.db).then((b) => b.tablas)).toEqual(backup.tablas)
    // Restaurar dos veces no duplica nada.
    await destino.db.query(buildRestoreSql(abierto))
    expect(Number((await destino.db.query("select count(*) from victimas")).rows[0].count)).toBe(1)
    expect(Number((await destino.db.query("select count(*) from allowed_users")).rows[0].count)).toBe(2)
  })

  it("con otra clave no se puede abrir", async () => {
    const { recipient } = await newKeyPair()
    const { identity: otra } = await newKeyPair()
    const e = new Encrypter()
    e.addRecipient(recipient)
    const sellado = await e.encrypt(gzipSync(Buffer.from("{}")))
    await expect(openDbBackup(otra, sellado)).rejects.toThrow()
  })
})
