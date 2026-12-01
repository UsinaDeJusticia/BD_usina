// Recibe los reportes de violaciones de la Content-Security-Policy (ver
// next.config.mjs) y los deja en los logs de Vercel con el prefijo "[csp]".
// No guarda nada ni devuelve datos.
//
// La ruta es pública (los reportes llegan también desde /login, sin sesión),
// así que para que no se pueda usar para llenar los logs:
//  - sólo se registra si el cuerpo es un reporte de CSP reconocible;
//  - cada combinación directiva + recurso se registra una vez por ventana;
//  - como máximo LIMITE registros por ventana (por instancia del servidor).
// Lo que se descarta se cuenta y se informa en el siguiente registro.

import { parseReport } from "@/lib/csp-report"

const MAX_BODY = 8 * 1024
const VENTANA_MS = 60_000
const LIMITE = 20

let ventanaDesde = 0
let registrados = 0
let descartados = 0
const vistos = new Set<string>()

export async function POST(req: Request) {
  try {
    const report = parseReport(JSON.parse((await req.text()).slice(0, MAX_BODY)))
    if (report) {
      const now = Date.now()
      if (now - ventanaDesde > VENTANA_MS) {
        ventanaDesde = now
        registrados = 0
        vistos.clear()
      }
      const clave = `${report.directiva}|${report.bloqueado}`
      if (vistos.has(clave) || registrados >= LIMITE) {
        descartados++
      } else {
        vistos.add(clave)
        registrados++
        console.warn("[csp]", JSON.stringify({ ...report, ...(descartados ? { descartados } : {}) }))
        descartados = 0
      }
    }
  } catch {
    // Cuerpo mal formado: se ignora.
  }
  return new Response(null, { status: 204 })
}
