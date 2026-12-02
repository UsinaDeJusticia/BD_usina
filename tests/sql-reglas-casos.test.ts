// Migración 20261202000000_reglas_modelo_casos.sql: la base rechaza casos sin
// víctima o sin hecho, una víctima en dos casos y dos seguimientos por hecho;
// y si los datos ya violan alguna regla, la migración no aplica nada.
// Requiere TEST_DATABASE_URL; sin ella se saltea.
import { readFileSync } from "node:fs"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Client } from "pg"
import { createMigratedDb } from "./helpers/migrated-db"

const ADMIN_URL = process.env.TEST_DATABASE_URL
const FILE = "20261202000000_reglas_modelo_casos.sql"
const SQL = readFileSync(new URL(`../supabase/migrations/${FILE}`, import.meta.url), "utf8")
const run = ADMIN_URL ? describe : describe.skip

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`
const VA = id(1), VB = id(2), H1 = id(3), H2 = id(4)
const SEED = `
  insert into victimas(id,nombre_completo) values ('${VA}','A'),('${VB}','B');
  insert into hechos(id) values ('${H1}'),('${H2}');
  insert into casos(victima_id,hecho_id) values ('${VA}','${H1}');
  insert into seguimiento(hecho_id) values ('${H1}');
`

run("reglas del modelo de casos", () => {
  let db: Client
  let drop: () => Promise<void>

  beforeAll(async () => {
    ;({ db, drop } = await createMigratedDb(ADMIN_URL!, `usina_reglas_${process.pid}`))
    await db.query(SEED)
  }, 60_000)
  afterAll(async () => {
    await drop?.()
  })

  it("rechaza un caso sin hecho o sin víctima", async () => {
    await expect(db.query(`insert into casos(victima_id) values ('${VB}')`)).rejects.toThrow(/hecho_id/)
    await expect(db.query(`insert into casos(hecho_id) values ('${H2}')`)).rejects.toThrow(/victima_id/)
  })

  it("rechaza una víctima en un segundo caso (aunque sea de otro hecho)", async () => {
    await expect(db.query(`insert into casos(victima_id,hecho_id) values ('${VA}','${H2}')`)).rejects.toThrow(/casos_victima_id_key/)
    await db.query(`insert into casos(victima_id,hecho_id) values ('${VB}','${H1}')`)
  })

  it("rechaza un segundo seguimiento para el mismo hecho", async () => {
    await expect(db.query(`insert into seguimiento(hecho_id) values ('${H1}')`)).rejects.toThrow(/seguimiento_hecho_id_key/)
    await db.query(`insert into seguimiento(hecho_id) values ('${H2}')`)
  })
})

run("reglas del modelo de casos: datos que ya las violan", () => {
  const casosDuplicados = async (sqlExtra: string, mensaje: RegExp) => {
    const { db, drop } = await createMigratedDb(ADMIN_URL!, `usina_reglas_mal_${process.pid}`, { skip: [FILE] })
    try {
      await db.query(SEED)
      await db.query(sqlExtra)
      await expect(db.query(SQL)).rejects.toThrow(mensaje)
      // No quedó nada aplicado.
      const r = await db.query(
        "select is_nullable from information_schema.columns where table_schema='public' and table_name='casos' and column_name='hecho_id'",
      )
      expect(r.rows[0].is_nullable).toBe("YES")
    } finally {
      await drop()
    }
  }

  it("caso sin hecho: frena y lo nombra", async () => {
    await casosDuplicados(`insert into casos(id,victima_id) values ('${id(9)}','${VB}')`, new RegExp(`sin víctima o sin hecho: ${id(9)}`))
  }, 60_000)

  it("víctima en dos casos: frena y la nombra", async () => {
    await casosDuplicados(`insert into casos(victima_id,hecho_id) values ('${VA}','${H2}')`, new RegExp(`más de un caso: ${VA}`))
  }, 60_000)

  it("hecho con dos seguimientos: frena y lo nombra", async () => {
    await casosDuplicados(`insert into seguimiento(hecho_id) values ('${H1}')`, new RegExp(`más de un seguimiento: ${H1}`))
  }, 60_000)
})
