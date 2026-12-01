// Recibe los reportes de violaciones de la Content-Security-Policy (ver
// next.config.mjs) y los deja en los logs de Vercel con el prefijo "[csp]".
// No guarda nada ni devuelve datos. Sólo registra lo mínimo para diagnosticar
// (qué directiva y qué recurso), recortado, para que no se pueda usar para
// llenar los logs.

const MAX_BODY = 8 * 1024

export async function POST(req: Request) {
  try {
    const text = (await req.text()).slice(0, MAX_BODY)
    const body = JSON.parse(text)
    const r = body?.["csp-report"] ?? body?.[0]?.body ?? body
    const pick = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : undefined)
    console.warn(
      "[csp]",
      JSON.stringify({
        directiva: pick(r?.["violated-directive"] ?? r?.effectiveDirective),
        bloqueado: pick(r?.["blocked-uri"] ?? r?.blockedURL),
        pagina: pick(r?.["document-uri"] ?? r?.documentURL)?.split("?")[0],
      }),
    )
  } catch {
    // Reporte mal formado: se ignora.
  }
  return new Response(null, { status: 204 })
}
