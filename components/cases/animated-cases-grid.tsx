"use client"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { MapPin, User, Phone, Loader2, ArrowRight } from "lucide-react"
import { type CaseListItem } from "@/lib/data/casos"
import { useCasesList } from "@/lib/queries/casos"
import { getStatusColor } from "@/lib/cases/status"
import { usePhotoUrls } from "@/lib/photos/use-photo-urls"
import { VictimPhoto } from "@/components/victims/victim-photo"

type CaseData = CaseListItem

const NOT_SPECIFIED = "No especificado"
const shown = (v: string | null | undefined) => (v && v !== NOT_SPECIFIED ? v : "")

interface CaseCardProps {
  case: CaseData
  photoUrl?: string | null
}

// Tarjeta "retrato" (diseño B aprobado): foto arriba que se funde con el
// texto, datos del caso y, separado, el contacto de la familia.
function CaseCard({ case: c, photoUrl }: CaseCardProps) {
  const place = shown(c.municipio) || shown(c.provincia)
  const where = [place, c.incidentYear].filter(Boolean).join(" · ")
  const contact = shown(c.familyContactName)
  const relation = shown(c.familyRelationship)
  const phone = shown(c.familyContactPhone)

  return (
    <Link
      href={`/casos/${c.id}`}
      className="block w-[172px] flex-shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:border-blue-300 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [content-visibility:auto] [contain-intrinsic-size:172px_280px]"
    >
      <VictimPhoto name={c.victimName} url={photoUrl} variant="tile" />
      <div className="relative -mt-6 px-2.5 pb-2.5">
        <h3 className="mb-1.5 line-clamp-2 font-heading text-sm font-semibold leading-tight text-slate-900">
          {c.victimName}
        </h3>
        <Badge className={`text-[11px] ${getStatusColor(c.status)}`}>{c.status}</Badge>
        {where && (
          <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-slate-600">
            <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-blue-600" aria-hidden />
            <span className="truncate">{where}</span>
          </p>
        )}
        {(contact || phone) && (
          <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
            {contact && (
              <p className="flex items-center gap-1">
                <User className="h-3.5 w-3.5 flex-shrink-0 text-blue-600" aria-hidden />
                <span className="truncate">
                  {contact}
                  {relation && ` · ${relation}`}
                </span>
              </p>
            )}
            {phone && (
              <p className="flex items-center gap-1 tabular-nums text-slate-700">
                <Phone className="h-3.5 w-3.5 flex-shrink-0 text-blue-600" aria-hidden />
                <span className="truncate">{phone}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </Link>
  )
}

// Velocidad de la vitrina en px por segundo, elegida en la maqueta aprobada
// (antes cada fila tardaba un tiempo fijo y las de abajo iban a la mitad:
// 25-46 px/s). Cada fila varía ±8% para que no se muevan en bloque.
const SPEED_PX_PER_S = 30

interface ScrollingRowProps {
  cases: CaseData[]
  photoUrls: Record<string, string>
  direction: "left" | "right"
  index: number
}

function ScrollingRow({ cases, photoUrls, direction, index }: ScrollingRowProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [duration, setDuration] = useState(40)
  const tripled = [...cases, ...cases, ...cases]

  // La animación recorre un tercio del track (una copia de las tarjetas):
  // duración = ese ancho / velocidad. Se recalcula si cambia el tamaño.
  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const speed = SPEED_PX_PER_S * (1 + ((index % 3) - 1) * 0.08)
    const update = () => {
      const third = el.scrollWidth / 3
      if (third > 0) setDuration(third / speed)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [index, cases.length])

  return (
    <div className="marquee-fade relative overflow-hidden py-1">
      <div
        ref={trackRef}
        className={`flex w-max gap-3 ${direction === "left" ? "animate-scroll-left" : "animate-scroll-right"}`}
        style={{ animationDuration: `${duration}s`, willChange: "transform" }}
      >
        {tripled.map((caseData, i) => (
          <CaseCard
            key={`${caseData.id}-${i}`}
            case={caseData}
            photoUrl={caseData.photoPath ? photoUrls[caseData.photoPath] : null}
          />
        ))}
      </div>
    </div>
  )
}

// Vista animada de la home: vitrina, no listado completo. Limitamos a
// los más recientes para no triplicar 200 cards en el DOM (3x = animación
// de marquee). Con la query ordenada por created_at desc esto deja los
// últimos 24 casos -> 3 filas de 8 -> ~72 nodos animados en el DOM.
const VITRINA_MAX_CASES = 24

export function AnimatedCasesGrid() {
  const { data: allCases = [], isLoading, error, refetch } = useCasesList()
  const [rows, setRows] = useState<CaseData[][]>([])
  const photoUrls = usePhotoUrls(allCases.slice(0, VITRINA_MAX_CASES).map((c) => c.photoPath))

  useEffect(() => {
    const cases = allCases.slice(0, VITRINA_MAX_CASES)
    if (cases.length > 0) {
      // 8 por fila: con tarjetas de 172 px, cada copia del track mide ~1470 px,
      // más que el ancho de la pantalla, así nunca queda un hueco al girar.
      const chunkSize = 8
      const caseRows = []
      for (let i = 0; i < cases.length; i += chunkSize) {
        caseRows.push(cases.slice(i, i + chunkSize))
      }
      setRows(caseRows)
    }
  }, [allCases])

  // Para chequeos de "no hay nada" usamos el dataset original (no la slice).
  const cases = allCases

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <span className="ml-2 text-slate-600">Cargando casos...</span>
      </div>
    )
  }

  if (error || cases.length === 0) {
    return (
      <div className="text-center py-12">
        <h2 className="text-3xl font-bold text-slate-900 font-heading mb-4">Casos Recientes</h2>
        <p className="text-lg text-slate-600 max-w-2xl mx-auto mb-8">
          {error ? "Error al cargar los casos" : "No hay casos disponibles para mostrar"}
        </p>
        {error && (
          <button onClick={() => refetch()} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
            Reintentar
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="pt-1 pb-4 md:py-4">
      {/* En el celular se omite: ocupa lugar y "Ver todos" ya está abajo. */}
      <div className="mb-4 hidden md:flex items-baseline justify-between gap-4">
        <h2 className="font-heading text-xl font-bold text-slate-900 sm:text-2xl">Casos recientes</h2>
        <Link
          href="/casos"
          className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-blue-700 hover:text-blue-800"
        >
          Ver todos <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      <div className="space-y-3">
        {rows.map((rowCases, index) => (
          <ScrollingRow
            key={index}
            cases={rowCases}
            photoUrls={photoUrls}
            direction={index % 2 === 0 ? "left" : "right"}
            index={index}
          />
        ))}
      </div>

      <div className="mt-8 text-center">
        <Link
          href="/casos"
          className="inline-flex items-center px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          Ver Todos los Casos
        </Link>
      </div>
    </div>
  )
}
