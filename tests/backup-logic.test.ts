import { describe, expect, it } from "vitest"
import {
  backupsToDelete,
  dbBackupDay,
  dbBackupName,
  filesToCopy,
  storageBackupName,
} from "../supabase/functions/backup-drive/logic"

const name = (day: string) => `usina-base-${day}T0700Z.json.gz.age`

describe("backup: nombres", () => {
  it("nombre del backup de base en UTC y su fecha", () => {
    const n = dbBackupName(new Date("2026-12-01T07:05:33Z"))
    expect(n).toBe("usina-base-2026-12-01T0705Z.json.gz.age")
    expect(dbBackupDay(n)).toBe("2026-12-01")
    expect(dbBackupDay("otra-cosa.txt")).toBeNull()
  })

  it("archivos de Storage: sin barras, con .age", () => {
    expect(storageBackupName("casos/abc/foto.jpg")).toBe("casos__abc__foto.jpg.age")
  })
})

describe("backup: retención", () => {
  const now = new Date("2026-12-31T08:00:00Z")

  it("conserva los últimos 30 días y la primera de cada mes", () => {
    const names = [
      name("2026-10-01"), // primera de octubre: queda
      name("2026-10-02"), // se borra
      name("2026-10-15"), // se borra
      name("2026-11-01"), // primera de noviembre: queda
      name("2026-11-20"), // se borra (más de 30 días)
      name("2026-12-05"), // últimos 30 días: queda
      name("2026-12-30"), // queda
    ]
    expect(backupsToDelete(names, now).sort()).toEqual([name("2026-10-02"), name("2026-10-15"), name("2026-11-20")])
  })

  it("nunca borra la copia más reciente aunque sea vieja", () => {
    const names = [name("2026-01-01"), name("2026-01-02"), name("2026-01-03")]
    expect(backupsToDelete(names, now)).toEqual([name("2026-01-02")])
  })

  it("ignora archivos que no son backups de base", () => {
    expect(backupsToDelete(["LEEME.txt", name("2026-12-30")], now)).toEqual([])
  })
})

describe("backup: archivos a copiar", () => {
  it("copia los que faltan o cambiaron de tamaño", () => {
    const objects = [
      { path: "a.jpg", size: 10 },
      { path: "b.pdf", size: 20 },
      { path: "c.png", size: 30 },
    ]
    const inDrive = new Map([
      ["a.jpg", 10],
      ["b.pdf", 99],
    ])
    expect(filesToCopy(objects, inDrive).map((o) => o.path)).toEqual(["b.pdf", "c.png"])
  })
})
