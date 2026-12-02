// loadCase (cargador único de ficha y formulario) y caseToFormData contra el
// esquema real. Requiere TEST_DATABASE_URL; sin ella se saltea.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Client } from "pg"
import { loadCase } from "@/lib/cases/load-case"
import { caseToFormData } from "@/lib/cases/case-to-form"
import { createPgSupabase } from "./helpers/pg-supabase"
import { createMigratedDb } from "./helpers/migrated-db"

const ADMIN_URL = process.env.TEST_DATABASE_URL
const DB_NAME = `usina_load_${process.pid}`
const run = ADMIN_URL ? describe : describe.skip

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`
const VA = id(1), VB = id(2), H = id(3), CASO_A = id(4), CASO_B = id(5)
const I1 = id(6), I2 = id(7), H_OTRO = id(8), V_OTRA = id(9), CASO_OTRO = id(10)
const R_GENERAL = id(11), R_VA = id(12), R_VB = id(13), R_I1 = id(14), R_OTRO = id(15)

let db: Client
let drop: () => Promise<void>
let supabase: any

run("loadCase", () => {
  beforeAll(async () => {
    ;({ db, drop } = await createMigratedDb(ADMIN_URL!, DB_NAME))
    await db.query(`
      insert into victimas(id,nombre_completo,fecha_fallecimiento,foto_path) values
        ('${VA}','Víctima A','2024-01-02','fotos-perfil/a.jpg'),('${VB}','Víctima B',null,null),('${V_OTRA}','Otra',null,null);
      insert into hechos(id,victima_id,fecha_hecho,provincia) values ('${H}','${VA}','2024-01-01','Córdoba'),('${H_OTRO}','${V_OTRA}',null,null);
      insert into casos(id,victima_id,hecho_id,estado,created_at) values
        ('${CASO_B}','${VB}','${H}','Sentencia', now()),
        ('${CASO_A}','${VA}','${H}','Sentencia', now() - interval '1 day'),
        ('${CASO_OTRO}','${V_OTRA}','${H_OTRO}','En investigación', now());
      insert into imputados(id,hecho_id,apellido_nombre) values ('${I1}','${H}','Imp 1'),('${I2}','${H}','Imp 2');
      insert into instancias_judiciales(imputado_id,numero_causa,fiscal) values ('${I1}','C-1','Fiscal X'),('${I1}','C-2',null),('${I2}','C-3',null);
      insert into fechas_juicio(imputado_id,fecha_audiencia) values ('${I2}','2025-05-05');
      insert into seguimiento(hecho_id,notas_seguimiento,lista_contactos_familiares) values ('${H}','notas','[{"nombre":"N"}]');
      insert into recursos(id,hecho_id,victima_id,imputado_id,tipo,titulo) values
        ('${R_GENERAL}','${H}',null,null,'Nota','general'),
        ('${R_VA}','${H}','${VA}',null,'Foto','de A'),
        ('${R_VB}',null,'${VB}',null,'Foto','de B sin hecho'),
        ('${R_I1}','${H}',null,'${I1}','Nota','de imp 1'),
        ('${R_OTRO}','${H_OTRO}','${V_OTRA}',null,'Foto','de otro hecho');
    `)
    supabase = createPgSupabase(db).client
  }, 60_000)
  afterAll(async () => {
    await drop?.()
  })

  it("caso inexistente: null", async () => {
    expect(await loadCase(supabase, id(99))).toBeNull()
  })

  it("trae el caso completo, con todas las víctimas del hecho en orden", async () => {
    const c = (await loadCase(supabase, CASO_B))!
    expect(c.caso.id).toBe(CASO_B)
    expect(c.victima.id).toBe(VB)
    expect(c.hecho?.id).toBe(H)
    expect(c.victimasDelHecho.map((v) => [v.casoId, v.victima.id])).toEqual([[CASO_A, VA], [CASO_B, VB]])
    expect(c.seguimiento?.notas_seguimiento).toBe("notas")
    const imp1 = c.imputados.find((i) => i.id === I1)!
    const imp2 = c.imputados.find((i) => i.id === I2)!
    expect(imp1.instancias_judiciales.map((i) => i.numero_causa).sort()).toEqual(["C-1", "C-2"])
    expect(imp2.fechas_juicio.map((f) => f.fecha_audiencia)).toEqual(["2025-05-05"])
  })

  it("archivos del hecho, de sus víctimas y de sus imputados, sin repetir ni de otros hechos", async () => {
    const c = (await loadCase(supabase, CASO_A))!
    expect(c.recursos.map((r) => r.id).sort()).toEqual([R_GENERAL, R_VA, R_VB, R_I1].sort())
  })

  it("caseToFormData reparte los archivos y arma el formulario como antes", async () => {
    const f = caseToFormData((await loadCase(supabase, CASO_A))!)
    expect(f.victims.map((v) => v.id)).toEqual([VA, VB])
    expect(f.victims[0]).toMatchObject({ casoId: CASO_A, nombreCompleto: "Víctima A", fechaFallecimiento: "2024-01-02", fotoPath: "fotos-perfil/a.jpg" })
    expect(f.victims[0].resources.map((r) => r.id)).toEqual([R_VA])
    expect(f.victims[1].resources.map((r) => r.id)).toEqual([R_VB])
    expect(f.incident).toMatchObject({ provincia: "Córdoba", fechaHecho: "2024-01-01", estadoCaso: "Sentencia" })
    const imp1 = f.accused.find((a) => a.id === I1)!
    expect(imp1.resources.map((r) => r.id)).toEqual([R_I1])
    expect(imp1.instanciasJudiciales.find((i) => i.numeroCausa === "C-1")?.fiscalFiscalia).toBe("Fiscal X")
    expect(f.accused.find((a) => a.id === I2)!.trialDates).toEqual(["2025-05-05"])
    expect(f.resources.map((r) => r.id)).toEqual([R_GENERAL])
    expect(f.followUp).toMatchObject({ notasSeguimiento: "notas", listaContactosFamiliares: [{ nombre: "N" }], tieneAbogadoQuerellante: "ns_nc" })
  })
})
