"use client"

import { useState } from "react"
import { Header } from "@/components/layout/header"
import { CasesGrid } from "@/components/cases/cases-grid"
import { CasesFilters } from "@/components/cases/cases-filters"
import { AnimatedCasesGrid } from "@/components/cases/animated-cases-grid"
import { Button } from "@/components/ui/button"
import { Plus, Filter, GalleryHorizontalEnd, LayoutGrid } from "lucide-react"
import Link from "next/link"

export default function HomePage() {
  const [filters, setFilters] = useState({
    dateFrom: "",
    dateTo: "",
    province: "",
    location: "",
    status: "",
    assignedMember: "",
    searchTerm: "",
  })

  const [showFilters, setShowFilters] = useState(false)
  const [viewMode, setViewMode] = useState<"animated" | "grid">("animated")

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-8">
        <div className="mb-3 md:mb-12 md:text-center">
          <h1 className="text-2xl md:text-4xl font-bold tracking-tight md:tracking-normal text-slate-900 font-heading mb-1 md:mb-4">
            Base de Datos de Víctimas
          </h1>
          <p className="text-sm md:text-xl text-slate-500 md:text-slate-600 mb-4 md:mb-8 max-w-3xl md:mx-auto">
            Historias de los casos que acompañamos
          </p>

          {/* Celular: una sola fila. */}
          <div className="flex md:hidden items-center gap-2">
            <Button asChild className="h-11 flex-1 bg-blue-600 hover:bg-blue-700 text-white text-base shadow-sm">
              <Link href="/casos/nuevo">
                <Plus className="w-5 h-5 mr-1.5" />
                Nuevo caso
              </Link>
            </Button>
            <div role="group" aria-label="Vista" className="flex h-11 items-center gap-0.5 rounded-xl bg-slate-100 p-1">
              {[
                { mode: "animated" as const, label: "Vista animada", Icon: GalleryHorizontalEnd },
                { mode: "grid" as const, label: "Vista de grilla", Icon: LayoutGrid },
              ].map(({ mode, label, Icon }) => (
                <button
                  key={mode}
                  type="button"
                  aria-label={label}
                  aria-pressed={viewMode === mode}
                  title={label}
                  onClick={() => setViewMode(mode)}
                  className={`flex h-9 w-10 items-center justify-center rounded-lg transition-all ${
                    viewMode === mode ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </button>
              ))}
            </div>
            {viewMode === "grid" && (
              <Button
                variant="outline"
                aria-label={showFilters ? "Ocultar filtros" : "Mostrar filtros"}
                aria-pressed={showFilters}
                title={showFilters ? "Ocultar filtros" : "Mostrar filtros"}
                onClick={() => setShowFilters(!showFilters)}
                className={`h-11 w-11 p-0 border-blue-200 ${showFilters ? "bg-blue-50 text-blue-800" : "text-blue-700"}`}
              >
                <Filter className="w-[18px] h-[18px]" />
              </Button>
            )}
          </div>

          <div className="hidden md:flex flex-row gap-4 justify-center items-center">
            <Link href="/casos/nuevo">
              <Button className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 text-lg">
                <Plus className="w-5 h-5 mr-2" />
                Añadir Nuevo Caso
              </Button>
            </Link>

            <div className="flex gap-2">
              <Button
                variant={viewMode === "animated" ? "default" : "outline"}
                onClick={() => setViewMode("animated")}
                className={
                  viewMode === "animated"
                    ? "bg-blue-600 hover:bg-blue-700"
                    : "border-blue-200 text-blue-700 hover:bg-blue-50"
                }
              >
                Vista Animada
              </Button>
              <Button
                variant={viewMode === "grid" ? "default" : "outline"}
                onClick={() => setViewMode("grid")}
                className={
                  viewMode === "grid"
                    ? "bg-blue-600 hover:bg-blue-700"
                    : "border-blue-200 text-blue-700 hover:bg-blue-50"
                }
              >
                Vista de Grilla
              </Button>
            </div>

            <Button
              variant="outline"
              onClick={() => setShowFilters(!showFilters)}
              className="border-blue-200 text-blue-700 hover:bg-blue-50"
            >
              <Filter className="w-4 h-4 mr-2" />
              {showFilters ? "Ocultar Filtros" : "Mostrar Filtros"}
            </Button>
          </div>
        </div>

        {viewMode === "animated" ? (
          <AnimatedCasesGrid />
        ) : (
          <>
            {showFilters && (
              <div className="mb-6 md:mb-8">
                <CasesFilters onFiltersChange={setFilters} showNewCaseButton={false} />
              </div>
            )}
            <CasesGrid filters={filters} />
          </>
        )}
      </main>
    </div>
  )
}
