"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { LogOut, BarChart3 } from "lucide-react"
import Image from "next/image"
import { createClient } from "@/lib/supabase/client"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { releasePushOnSignOut } from "@/lib/notifications/push"

export function Header() {
  const pathname = usePathname()
  const supabase = createClient()

  const handleLogout = async () => {
    // Antes del signOut: con la sesión todavía activa, RLS permite borrar la
    // suscripción propia de este dispositivo.
    await releasePushOnSignOut(supabase)
    await supabase.auth.signOut()
    window.location.href = "/login"
  }

  return (
    <header className="bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-14 md:h-16">
          <div className="flex items-center space-x-8">
            <Link href="/" className="flex items-center gap-3">
              <Image
                src="/images/logo-usina-justicia.png"
                alt="Usina de Justicia"
                width={120}
                height={40}
                className="h-8 w-auto md:h-10"
                priority
              />
            </Link>

            <nav className="hidden md:flex space-x-6">
              <Link
                href="/"
                className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                  pathname === "/"
                    ? "bg-blue-50 text-blue-900 border border-blue-200"
                    : "text-slate-600 hover:text-blue-700 hover:bg-blue-50"
                }`}
              >
                Casos
              </Link>
              <Link
                href="/dashboard"
                className={`px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2 ${
                  pathname === "/dashboard"
                    ? "bg-blue-50 text-blue-900 border border-blue-200"
                    : "text-slate-600 hover:text-blue-700 hover:bg-blue-50"
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                Dashboard
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2 md:gap-3">
            <NotificationBell />
            <Button
              variant="outline"
              size="sm"
              className="flex items-center gap-2 border-blue-200 text-blue-700 hover:bg-blue-50 bg-transparent"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Cerrar Sesión</span>
            </Button>
          </div>
        </div>

        {/* Celular: las secciones como control segmentado (en escritorio van arriba). */}
        <nav aria-label="Secciones" className="md:hidden pb-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {[
              { href: "/", label: "Casos", icon: null },
              { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
            ].map(({ href, label, icon: Icon }) => {
              const active = pathname === href
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-all ${
                    active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {Icon && <Icon className="h-4 w-4" />}
                  {label}
                </Link>
              )
            })}
          </div>
        </nav>
      </div>
    </header>
  )
}
