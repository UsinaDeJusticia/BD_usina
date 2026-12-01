import { notFound, redirect } from "next/navigation"
import { Header } from "@/components/layout/header"
import { CaseDetailContent } from "@/components/cases/case-detail-content"
import { createClient } from "@/lib/supabase/server"
import { resolveCaseId } from "@/lib/cases/resolve-case-id"

interface CaseDetailPageProps {
  params: Promise<{
    id: string
  }>
}

export default async function CaseDetailPage({ params }: CaseDetailPageProps) {
  const { id } = await params
  const resolved = await resolveCaseId(await createClient(), id)
  if (resolved.kind === "not_found") notFound()
  if (resolved.kind === "redirect") redirect(`/casos/${resolved.casoId}`)

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <CaseDetailContent caseId={resolved.casoId} />
    </div>
  )
}
