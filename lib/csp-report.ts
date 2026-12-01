// Lectura de los reportes de violaciones de la CSP (los recibe
// app/api/csp-report/route.ts).

const pick = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 300) : undefined)

/** Extrae los campos útiles de un reporte (formato report-uri o Reporting API). */
export function parseReport(body: unknown) {
  const b = body as Record<string, any> | undefined
  const r = b?.["csp-report"] ?? (Array.isArray(b) ? b[0]?.body : undefined)
  if (!r || typeof r !== "object") return null
  const directiva = pick(r["violated-directive"] ?? r["effective-directive"] ?? r.effectiveDirective)
  const bloqueado = pick(r["blocked-uri"] ?? r.blockedURL)
  if (!directiva || bloqueado === undefined) return null
  return { directiva, bloqueado, pagina: pick(r["document-uri"] ?? r.documentURL)?.split("?")[0] }
}
