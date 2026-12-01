import { notFound, redirect } from "next/navigation"
import { Header } from "@/components/layout/header"
import { CaseForm } from "@/components/cases/case-form"
import { createClient } from "@/lib/supabase/server"
import { resolveCaseId } from "@/lib/cases/resolve-case-id"

interface EditCasePageProps {
  params: Promise<{
    id: string
  }>
}

export default async function EditCasePage({ params }: EditCasePageProps) {
  const { id } = await params
  const resolved = await resolveCaseId(await createClient(), id)
  if (resolved.kind === "not_found") notFound()
  if (resolved.kind === "redirect") redirect(`/casos/${resolved.casoId}/editar`)

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <CaseForm mode="edit" caseId={resolved.casoId} />
    </div>
  )
}
