import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/types/supabase"

export type CaseIdResolution =
  | { kind: "caso"; casoId: string }
  | { kind: "redirect"; casoId: string }
  | { kind: "not_found" }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * La dirección de un caso es /casos/{id del caso}. Antes también se abría
 * con el id de la víctima o del hecho (y así quedaron links en avisos ya
 * enviados y en favoritos): esos se resuelven al caso para redirigir.
 *  - id de caso   → { kind: "caso" }
 *  - id de víctima → su caso
 *  - id de hecho  → el primer caso del hecho (el más antiguo)
 */
export async function resolveCaseId(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<CaseIdResolution> {
  if (!UUID.test(id)) return { kind: "not_found" }

  const first = async (col: "id" | "victima_id" | "hecho_id") => {
    const { data, error } = await supabase
      .from("casos")
      .select("id")
      .eq(col, id)
      .order("created_at", { ascending: true })
      .limit(1)
    if (error) throw new Error(`No se pudo buscar el caso: ${error.message}`)
    return data?.[0]?.id as string | undefined
  }

  if (await first("id")) return { kind: "caso", casoId: id }
  const porVictima = await first("victima_id")
  if (porVictima) return { kind: "redirect", casoId: porVictima }
  const porHecho = await first("hecho_id")
  if (porHecho) return { kind: "redirect", casoId: porHecho }
  return { kind: "not_found" }
}
