import { describe, expect, it, vi } from "vitest"
import { POST } from "@/app/api/csp-report/route"
import { parseReport } from "@/lib/csp-report"

const req = (body: unknown) => new Request("http://x/api/csp-report", { method: "POST", body: JSON.stringify(body) })
const report = (blocked: string) => ({
  "csp-report": { "violated-directive": "frame-src", "blocked-uri": blocked, "document-uri": "https://app/casos/1?x=1" },
})

describe("api/csp-report", () => {
  it("reconoce reportes de CSP (ambos formatos) e ignora lo demás", () => {
    expect(parseReport(report("https://a.com"))).toEqual({ directiva: "frame-src", bloqueado: "https://a.com", pagina: "https://app/casos/1" })
    expect(parseReport([{ body: { effectiveDirective: "img-src", blockedURL: "https://b.com/x.png" } }])?.directiva).toBe("img-src")
    expect(parseReport({})).toBeNull()
    expect(parseReport({ "csp-report": {} })).toBeNull()
    expect(parseReport("hola")).toBeNull()
  })

  it("no registra basura, deduplica y limita la cantidad por minuto", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    expect((await POST(req({}))).status).toBe(204)
    await POST(new Request("http://x", { method: "POST", body: "no es json" }))
    expect(warn).not.toHaveBeenCalled()

    await POST(req(report("https://a.com")))
    await POST(req(report("https://a.com"))) // repetido: no se vuelve a registrar
    expect(warn).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 50; i++) await POST(req(report(`https://spam${i}.com`)))
    expect(warn.mock.calls.length).toBeLessThanOrEqual(20)
    warn.mockRestore()
  })
})
