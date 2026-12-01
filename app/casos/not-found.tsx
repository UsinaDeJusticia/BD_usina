import Link from "next/link"
import { Header } from "@/components/layout/header"
import { Button } from "@/components/ui/button"

export default function CasoNoEncontrado() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-900 font-heading">Caso no encontrado</h1>
        <p className="mt-2 text-sm text-slate-600">
          El link no corresponde a ningún caso. Puede que el caso se haya eliminado.
        </p>
        <Button asChild className="mt-6">
          <Link href="/casos">Ver todos los casos</Link>
        </Button>
      </main>
    </div>
  )
}
