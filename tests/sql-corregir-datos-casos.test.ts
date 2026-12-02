// Migración 20261201000100_corregir_datos_casos.sql: se carga una base con los
// problemas que encontró el diagnóstico (con los ids reales), se aplica la
// migración y se verifica cada corrección, el respaldo en
// admin_backup.correcciones y que correrla dos veces no cambie nada más.
// Requiere TEST_DATABASE_URL; sin ella se saltea.
import { readFileSync } from "node:fs"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Client } from "pg"
import { createMigratedDb } from "./helpers/migrated-db"

const ADMIN_URL = process.env.TEST_DATABASE_URL
const DB_NAME = `usina_fix_${process.pid}`
const FILE = "20261201000100_corregir_datos_casos.sql"
const SQL = readFileSync(new URL(`../supabase/migrations/${FILE}`, import.meta.url), "utf8")
const run = ADMIN_URL ? describe : describe.skip

let db: Client
let drop: () => Promise<void>

// Ids reales del diagnóstico
const HUERF1 = "2f08c8d0-5625-4e49-ad07-22233a3d6aba"
const HUERF1_H = "863441f0-b7ad-46d5-ba3a-684ef2408b57"
const HUERF2 = "e6e3093a-869b-4cc7-9f21-df83c3d7b5fd"
const HUERF2_H = "1c6cef93-79aa-43b2-90ac-d5b4035bb31b"
const HUERF3 = "4384aaa8-ed00-47de-b71c-3cbb2d440903"
const CASO_FOTO = "caf1974a-e178-4ce2-b0a1-f884b15f3ac4"
const CASO_FECHA = "b5549c93-da16-42fa-8031-beb606101331"
const CASO_YA_CORREGIDO = "255ae6d9-53d0-46be-81d9-5b7bc08f3327"
const RECURSO = "084ab32a-a195-4ff5-bd3e-74b7437cc60a"
const RECURSO_V = "e6caaebd-12fd-4a25-ae62-f003ebc765de"

// Ids de prueba
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`
const V_FOTO = id(1), H_FOTO = id(2)
const V5 = id(5), H5 = id(6)
const V_YA = id(7), H_YA = id(8)
const V6A = id(9), V6B = id(10), H6 = id(11)
const V7A = id(12), V7B = id(13), H7 = id(14)
const H_REC = id(15)

const SEED = `
insert into victimas(id,nombre_completo,fecha_hecho,fecha_fallecimiento) values
  ('${HUERF1}','H1',null,null), ('${HUERF2}','H2',null,null), ('${HUERF3}','H3',null,null),
  ('${V_FOTO}','Foto',null,null),
  ('${V5}','V5','2022-09-05','2022-09-05'),
  ('${V_YA}','Ya','2025-01-30',null),
  ('${V6A}','V6A','2023-03-03',null), ('${V6B}','V6B','2023-03-03',null),
  ('${V7A}','V7A','2023-01-01',null), ('${V7B}','V7B','2023-02-02',null),
  ('${RECURSO_V}','Rec',null,null);
insert into hechos(id,victima_id,fecha_hecho,fecha_fallecimiento) values
  ('${HUERF1_H}',null,'2020-01-01',null), ('${HUERF2_H}',null,null,null),
  ('${H_FOTO}','${V_FOTO}',null,null),
  ('${H5}','${V5}','2022-08-05','2022-08-05'),
  ('${H_YA}','${V_YA}','2025-03-03',null),
  ('${H6}','${V6A}',null,'2023-03-04'),
  ('${H7}','${V7A}',null,null),
  ('${H_REC}','${RECURSO_V}',null,null);
insert into casos(id,victima_id,hecho_id,estado) values
  ('${CASO_FOTO}','${V_FOTO}','${H_FOTO}','pendiente'),
  ('${CASO_FECHA}','${V5}','${H5}','Sentencia'),
  ('${CASO_YA_CORREGIDO}','${V_YA}','${H_YA}','En investigación'),
  (gen_random_uuid(),'${V6A}','${H6}','En investigación'),
  (gen_random_uuid(),'${V6B}','${H6}','En investigación'),
  (gen_random_uuid(),'${V7A}','${H7}','En investigación'),
  (gen_random_uuid(),'${V7B}','${H7}','En investigación'),
  (gen_random_uuid(),'${RECURSO_V}','${H_REC}','En investigación');
insert into recursos(id,hecho_id,victima_id,tipo,titulo) values
  ('${RECURSO}',null,'${RECURSO_V}','Documento','sin hecho'),
  (gen_random_uuid(),'${H_FOTO}','${HUERF3}','Foto','foto huérfana');
`

const one = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0]
const count = async () => Number((await one("select count(*) from admin_backup.correcciones")).count)

run("migración corregir_datos_casos", () => {
  beforeAll(async () => {
    // Como en producción: se aplica antes de las reglas de la etapa 4.
    ;({ db, drop } = await createMigratedDb(ADMIN_URL!, DB_NAME, { skip: [FILE, "20261202000000_reglas_modelo_casos.sql"] }))
    await db.query(SEED)
    await db.query(SQL)
  }, 60_000)
  afterAll(async () => {
    await drop?.()
  })

  it("crea el caso que les faltaba a las víctimas huérfanas", async () => {
    const r = await db.query(
      "select victima_id, hecho_id, estado from casos where victima_id = any($1) order by victima_id",
      [[HUERF1, HUERF2, HUERF3]],
    )
    expect(r.rows).toEqual([
      { victima_id: HUERF1, hecho_id: HUERF1_H, estado: "En investigación" },
      { victima_id: HUERF3, hecho_id: H_FOTO, estado: "En investigación" },
      { victima_id: HUERF2, hecho_id: HUERF2_H, estado: "En investigación" },
    ])
  })

  it('"pendiente" pasa a "En investigación" y cambia el valor por defecto', async () => {
    expect((await one("select estado from casos where id=$1", [CASO_FOTO])).estado).toBe("En investigación")
    expect(Number((await one("select count(*) from casos where estado='pendiente'")).count)).toBe(0)
    const nuevo = await one(
      `insert into casos(victima_id,hecho_id) values ('${V_FOTO}','${H_FOTO}') returning id, estado`,
    )
    expect(nuevo.estado).toBe("En investigación")
    await db.query("delete from casos where id=$1", [nuevo.id])
  })

  it("las fechas en conflicto toman la de la víctima", async () => {
    const h = await one("select fecha_hecho::text, fecha_fallecimiento::text from hechos where id=$1", [H5])
    expect(h).toEqual({ fecha_hecho: "2022-09-05", fecha_fallecimiento: "2022-09-05" })
  })

  it("no pisa una fecha que ya se cambió después del diagnóstico", async () => {
    expect((await one("select fecha_hecho::text f from hechos where id=$1", [H_YA])).f).toBe("2025-03-03")
  })

  it("hecho sin fecha: copia la de las víctimas sólo si coinciden", async () => {
    expect((await one("select fecha_hecho::text f from hechos where id=$1", [H6])).f).toBe("2023-03-03")
    expect((await one("select fecha_hecho f from hechos where id=$1", [H7])).f).toBeNull()
  })

  it("fallecimiento del hecho: se copia sólo a su víctima principal", async () => {
    expect((await one("select fecha_fallecimiento::text f from victimas where id=$1", [V6A])).f).toBe("2023-03-04")
    expect((await one("select fecha_fallecimiento f from victimas where id=$1", [V6B])).f).toBeNull()
  })

  it("el documento sin hecho queda en el hecho del caso de su víctima", async () => {
    expect((await one("select hecho_id from recursos where id=$1", [RECURSO])).hecho_id).toBe(H_REC)
  })

  it("guarda cómo estaba cada fila antes del cambio", async () => {
    const h5 = await db.query(
      "select antes->>'fecha_hecho' fh, antes->>'fecha_fallecimiento' ff from admin_backup.correcciones where tabla='hechos' and fila_id=$1 order by id",
      [H5],
    )
    expect(h5.rows[0]).toEqual({ fh: "2022-08-05", ff: "2022-08-05" })
    const creados = await one("select count(*) from admin_backup.correcciones where tabla='casos' and antes is null")
    expect(Number(creados.count)).toBe(3)
    const rec = await one("select antes->>'hecho_id' h from admin_backup.correcciones where fila_id=$1", [RECURSO])
    expect(rec.h).toBeNull()
  })

  it("el respaldo no es visible para la app", async () => {
    await db.query("set role authenticated")
    await expect(db.query("select * from admin_backup.correcciones")).rejects.toThrow(/permission denied/)
    await db.query("reset role")
  })

  it("correrla otra vez no cambia nada", async () => {
    const antes = await count()
    const casos = Number((await one("select count(*) from casos")).count)
    await db.query(SQL)
    expect(await count()).toBe(antes)
    expect(Number((await one("select count(*) from casos")).count)).toBe(casos)
  })

  it("borrar la víctima principal ya no borra el hecho", async () => {
    await db.query("delete from victimas where id=$1", [V6A])
    const h = await one("select id, victima_id from hechos where id=$1", [H6])
    expect(h).toEqual({ id: H6, victima_id: null })
    expect(Number((await one("select count(*) from casos where hecho_id=$1", [H6])).count)).toBe(1)
  })
})
