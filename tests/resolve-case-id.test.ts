// resolveCaseId contra el esquema real: id de caso, links viejos por víctima
// o por hecho, y ids que no existen. Requiere TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Client } from "pg"
import { resolveCaseId } from "@/lib/cases/resolve-case-id"
import { createPgSupabase } from "./helpers/pg-supabase"
import { createMigratedDb } from "./helpers/migrated-db"

const ADMIN_URL = process.env.TEST_DATABASE_URL
const DB_NAME = `usina_resolve_${process.pid}`
const run = ADMIN_URL ? describe : describe.skip

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`
const VA = id(1), VB = id(2), H = id(3), CASO_A = id(4), CASO_B = id(5), V_SOLA = id(6)

let db: Client
let drop: () => Promise<void>
let supabase: any

run("resolveCaseId", () => {
  beforeAll(async () => {
    ;({ db, drop } = await createMigratedDb(ADMIN_URL!, DB_NAME))
    await db.query(`
      insert into victimas(id,nombre_completo) values ('${VA}','A'),('${VB}','B'),('${V_SOLA}','Sin caso');
      insert into hechos(id,victima_id) values ('${H}','${VA}');
      insert into casos(id,victima_id,hecho_id,created_at) values
        ('${CASO_B}','${VB}','${H}', now()),
        ('${CASO_A}','${VA}','${H}', now() - interval '1 day');
    `)
    supabase = createPgSupabase(db).client
  }, 60_000)
  afterAll(async () => {
    await drop?.()
  })

  it("id de caso: se muestra tal cual", async () => {
    expect(await resolveCaseId(supabase, CASO_B)).toEqual({ kind: "caso", casoId: CASO_B })
  })

  it("id de víctima (link viejo): redirige a su caso", async () => {
    expect(await resolveCaseId(supabase, VB)).toEqual({ kind: "redirect", casoId: CASO_B })
  })

  it("id de hecho (link viejo): redirige al caso más antiguo del hecho", async () => {
    expect(await resolveCaseId(supabase, H)).toEqual({ kind: "redirect", casoId: CASO_A })
  })

  it("víctima sin caso, id inexistente o texto cualquiera: no encontrado", async () => {
    expect(await resolveCaseId(supabase, V_SOLA)).toEqual({ kind: "not_found" })
    expect(await resolveCaseId(supabase, id(99))).toEqual({ kind: "not_found" })
    expect(await resolveCaseId(supabase, "nuevo")).toEqual({ kind: "not_found" })
  })
})
