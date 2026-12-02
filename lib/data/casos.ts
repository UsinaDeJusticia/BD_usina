// Data layer para los listados de casos.
//
// Centraliza la query que arma cada "tarjeta" de caso para `/`, `/casos` y
// la vista animada. Antes cada componente disparaba N+1 queries (una a `casos`
// + una a `seguimiento` por cada caso); ahora es una sola query con embeds.

import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/types/supabase"

export interface CaseListItem {
  id: string
  victimName: string
  incidentDate: string
  /** Año del hecho, o null si no se cargó la fecha. */
  incidentYear: string | null
  municipio: string
  provincia: string
  status: string
  familyContactName: string
  familyRelationship: string
  familyContactPhone: string
  hechoId: string
  totalVictimsInHecho: number
  /** Ruta de la foto de perfil (bucket privado) o null. */
  photoPath: string | null
}

const NOT_SPECIFIED = "No especificado"
const DEFAULT_STATUS = "En investigación"

interface ContactoFamiliarMin {
  nombre?: string | null
  parentesco?: string | null
  telefono?: string | null
}

interface SeguimientoMin {
  lista_contactos_familiares: ContactoFamiliarMin[] | null
  created_at: string | null
}

/**
 * Trae todos los casos con la info necesaria para los listados, en una sola
 * query embebida. La transformación a `CaseListItem` se hace en JS (no en
 * SQL) para mantener compatible la lógica con los componentes existentes.
 */
const listSelect = (victimCols: string) => `
      id,
      estado,
      hecho_id,
      victima_id,
      created_at,
      victimas (${victimCols}),
      hechos (
        id,
        fecha_hecho,
        municipio,
        provincia,
        seguimiento (lista_contactos_familiares, created_at)
      )
    `

export async function fetchCasesList(
  supabase: SupabaseClient<Database>,
): Promise<CaseListItem[]> {
  let { data: casos, error } = await supabase
    .from("casos")
    .select(listSelect("id, nombre_completo, foto_path, fecha_hecho"))
    .order("created_at", { ascending: false })

  // Base sin la columna de scripts/017: el listado sigue funcionando sin fotos.
  if (error && /foto_path/.test(error.message ?? "")) {
    ;({ data: casos, error } = await supabase
      .from("casos")
      .select(listSelect("id, nombre_completo, fecha_hecho"))
      .order("created_at", { ascending: false }))
  }

  if (error) throw error

  // Cantidad de víctimas por hecho — para el badge "N víctimas".
  const hechoVictimCounts: Record<string, number> = {}
  for (const c of (casos ?? []) as any[]) {
    if (c.hecho_id) {
      hechoVictimCounts[c.hecho_id] = (hechoVictimCounts[c.hecho_id] ?? 0) + 1
    }
  }

  return ((casos ?? []) as any[]).map((c): CaseListItem => {
    const victima = c.victimas ?? {}
    const hecho = c.hechos ?? {}

    // El componente original tomaba el seguimiento más viejo
    // (`order created_at asc limit 1`). Lo replicamos en memoria.
    // PostgREST lo devuelve como lista. Si algún día la regla "un seguimiento
    // por hecho" pasa a ser una constraint unique, llegaría como objeto: se
    // aceptan las dos formas.
    const seguimientos: SeguimientoMin[] = Array.isArray(hecho.seguimiento)
      ? hecho.seguimiento
      : hecho.seguimiento
        ? [hecho.seguimiento]
        : []
    const seguimientoMasViejo = seguimientos
      .slice()
      .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))[0]
    const primerContacto =
      seguimientoMasViejo?.lista_contactos_familiares?.[0] ?? null

    const familyContactName = primerContacto?.nombre || NOT_SPECIFIED
    const familyRelationship = primerContacto?.parentesco || ""
    const familyContactPhone =
      primerContacto?.telefono?.trim() || NOT_SPECIFIED

    // El estado vive sólo en casos.estado (estado_general siempre decía
    // "En investigación" y hechos.estado_caso quedaba desactualizado).
    const status = c.estado?.trim() || DEFAULT_STATUS
    // La fecha del hecho vive en el hecho. Respaldo: la que se cargaba en la
    // víctima (fichas viejas, hasta corregir esos datos).
    const fechaHecho = hecho.fecha_hecho || victima.fecha_hecho || null

    return {
      id: c.id,
      victimName: victima.nombre_completo || "Sin nombre",
      incidentDate: fechaHecho || new Date().toISOString(),
      incidentYear: fechaHecho ? String(fechaHecho).slice(0, 4) : null,
      municipio: hecho.municipio || NOT_SPECIFIED,
      provincia: hecho.provincia || NOT_SPECIFIED,
      status,
      familyContactName,
      familyRelationship,
      familyContactPhone,
      hechoId: c.hecho_id,
      totalVictimsInHecho: c.hecho_id ? hechoVictimCounts[c.hecho_id] : 1,
      photoPath: victima.foto_path ?? null,
    }
  })
}
