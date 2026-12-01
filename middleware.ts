import { updateSession } from "@/lib/supabase/middleware"
import type { NextRequest } from "next/server"

export async function middleware(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images - .svg, .png, .jpg, .jpeg, .gif, .webp
     * - PWA: service worker, manifest y página offline (el navegador los pide
     *   sin sesión; no contienen datos)
     * - api/csp-report: los reportes de la CSP llegan también desde /login,
     *   sin sesión (sólo se registran en los logs)
     */
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|offline\\.html|api/csp-report$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
