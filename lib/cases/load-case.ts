import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Tables } from "@/lib/types/supabase"

type Caso = Tables<"casos">
type Victima = Tables<"victimas">
type Hecho = Tables<"hechos">
type Seguimiento = Tables<"seguimiento">
type Recurso = Tables<"recursos">
type InstanciaJudicial = Tables<"instancias_judiciales">
type FechaJuicio = Tables<"fechas_juicio">

export type ImputadoCompleto = Tables<"imputados"> & {
  instancias_judiciales: InstanciaJudicial[]
  fechas_juicio: FechaJuicio[]
}

export interface VictimaDelHecho {
  casoId: string
  victima: Victima
}

export interface LoadedCase {
  caso: Caso
  /** La víctima de este caso. */
  victima: Victima
  hecho: Hecho | null
  /** Todas las víctimas del hecho (esta incluida), en el orden en que se cargaron sus casos. */
  victimasDelHecho: VictimaDelHecho[]
  imputados: ImputadoCompleto[]
  seguimiento: Seguimiento | null
  /** Archivos del hecho, de cualquiera de sus víctimas y de sus imputados (sin repetir). */
  recursos: Recurso[]
}

function check<T>(label: string, r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`No se pudo cargar ${label}: ${r.error.message}`)
  return r.data
}

/**
 * Carga todo lo de un caso, a partir de su id. Lo usan la ficha y el
 * formulario de edición, así los dos muestran exactamente los mismos datos.
 * Devuelve null si el caso no existe. Un error de la base se lanza.
 *
 * Son 3 rondas de consultas en total, sin importar cuántos imputados haya.
 */
export async function loadCase(supabase: SupabaseClient<Database>, casoId: string): Promise<LoadedCase | null> {
  const caso = check("el caso", await supabase.from("casos").select("*").eq("id", casoId).maybeSingle())
  if (!caso) return null
  if (!caso.victima_id) throw new Error("El caso no tiene víctima.")
  const hechoId = caso.hecho_id

  // 1. Hecho, casos del hecho, imputados y seguimiento.
  const [hechoR, casosR, imputadosR, seguimientoR] = await Promise.all([
    hechoId ? supabase.from("hechos").select("*").eq("id", hechoId).maybeSingle() : null,
    hechoId
      ? supabase.from("casos").select("id, victima_id, created_at").eq("hecho_id", hechoId).order("created_at", { ascending: true })
      : null,
    hechoId ? supabase.from("imputados").select("*").eq("hecho_id", hechoId) : null,
    hechoId ? supabase.from("seguimiento").select("*").eq("hecho_id", hechoId).limit(1) : null,
  ])
  const hecho: Hecho | null = hechoR ? check("el hecho", hechoR) : null
  const casosDelHecho = (casosR ? check("las víctimas del hecho", casosR) : null) ?? []
  const imputados = (imputadosR ? check("los imputados", imputadosR) : null) ?? []
  const seguimiento: Seguimiento | null = (seguimientoR ? check("el seguimiento", seguimientoR) : null)?.[0] ?? null

  const orden = casosDelHecho.some((c) => c.victima_id === caso.victima_id)
    ? casosDelHecho.filter((c): c is typeof c & { victima_id: string } => !!c.victima_id)
    : [{ id: caso.id, victima_id: caso.victima_id }]
  const victimaIds = orden.map((c) => c.victima_id)
  const imputadoIds = imputados.map((i) => i.id)

  // 2. Víctimas, instancias, fechas de juicio y archivos.
  const [victimasR, instanciasR, fechasR, recHechoR, recVictimasR, recImputadosR] = await Promise.all([
    supabase.from("victimas").select("*").in("id", victimaIds),
    imputadoIds.length ? supabase.from("instancias_judiciales").select("*").in("imputado_id", imputadoIds) : null,
    imputadoIds.length ? supabase.from("fechas_juicio").select("*").in("imputado_id", imputadoIds) : null,
    hechoId ? supabase.from("recursos").select("*").eq("hecho_id", hechoId) : null,
    supabase.from("recursos").select("*").in("victima_id", victimaIds),
    imputadoIds.length ? supabase.from("recursos").select("*").in("imputado_id", imputadoIds) : null,
  ])
  const victimas = check("las víctimas", victimasR) ?? []
  const instancias = (instanciasR ? check("las instancias judiciales", instanciasR) : null) ?? []
  const fechas = (fechasR ? check("las fechas de juicio", fechasR) : null) ?? []

  const porId = new Map(victimas.map((v) => [v.id, v]))
  const victima = porId.get(caso.victima_id)
  if (!victima) throw new Error("No se encontró la víctima del caso.")

  const recursos = new Map<string, Recurso>()
  for (const r of [recHechoR, recVictimasR, recImputadosR]) {
    for (const rec of (r ? check("los archivos", r) : null) ?? []) recursos.set(rec.id, rec)
  }

  return {
    caso,
    victima,
    hecho,
    victimasDelHecho: orden.flatMap((c) => {
      const v = porId.get(c.victima_id)
      return v ? [{ casoId: c.id, victima: v }] : []
    }),
    imputados: imputados.map((imp) => ({
      ...imp,
      instancias_judiciales: instancias.filter((i) => i.imputado_id === imp.id),
      fechas_juicio: fechas.filter((f) => f.imputado_id === imp.id),
    })),
    seguimiento,
    recursos: [...recursos.values()],
  }
}
