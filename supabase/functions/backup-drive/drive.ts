// Cliente mínimo de Google Drive (API v3) con una cuenta de servicio.
// Trabaja dentro de una Unidad compartida (las cuentas de servicio no tienen
// espacio propio). Los endpoints se pueden cambiar por variables de entorno
// sólo para probarlo contra un servidor falso.

const TOKEN_URL = Deno.env.get("GDRIVE_TOKEN_URL") ?? "https://oauth2.googleapis.com/token"
const API = Deno.env.get("GDRIVE_API_URL") ?? "https://www.googleapis.com/drive/v3"
const UPLOAD = Deno.env.get("GDRIVE_UPLOAD_URL") ?? "https://www.googleapis.com/upload/drive/v3"
const FOLDER = "application/vnd.google-apps.folder"

export interface ServiceAccount {
  client_email: string
  private_key: string
}

export interface DriveFile {
  id: string
  name: string
  appProperties?: Record<string, string>
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** Token OAuth de la cuenta de servicio (JWT firmado con RS256). */
export async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const now = Math.floor(Date.now() / 1000)
  const unsigned =
    b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) +
    "." +
    b64url(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/drive",
        aud: TOKEN_URL,
        iat: now,
        exp: now + 3600,
      }),
    )
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)))
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${b64url(sig)}`,
    }),
  })
  if (!res.ok) throw new Error(`Google token: ${res.status} ${await res.text()}`)
  return (await res.json()).access_token
}

export class Drive {
  constructor(
    private token: string,
    private driveId: string,
  ) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, ...(init.headers ?? {}) },
    })
    if (!res.ok) throw new Error(`Drive ${init.method ?? "GET"} ${url.split("?")[0]}: ${res.status} ${await res.text()}`)
    return res
  }

  /** Todos los archivos (no borrados) dentro de `parentId`. */
  async list(parentId: string, extraQuery = ""): Promise<DriveFile[]> {
    const out: DriveFile[] = []
    let pageToken = ""
    do {
      const q = `'${parentId}' in parents and trashed = false${extraQuery ? ` and ${extraQuery}` : ""}`
      const params = new URLSearchParams({
        q,
        corpora: "drive",
        driveId: this.driveId,
        includeItemsFromAllDrives: "true",
        supportsAllDrives: "true",
        pageSize: "1000",
        fields: "nextPageToken,files(id,name,appProperties)",
      })
      if (pageToken) params.set("pageToken", pageToken)
      const data = await (await this.call(`${API}/files?${params}`)).json()
      out.push(...(data.files ?? []))
      pageToken = data.nextPageToken ?? ""
    } while (pageToken)
    return out
  }

  /** Carpeta `name` dentro de la raíz de la Unidad compartida (la crea si falta). */
  async folder(name: string): Promise<string> {
    const found = await this.list(this.driveId, `mimeType = '${FOLDER}' and name = '${name}'`)
    if (found.length > 0) return found[0].id
    const res = await this.call(`${API}/files?supportsAllDrives=true&fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [this.driveId] }),
    })
    return (await res.json()).id
  }

  /** Sube `data` como archivo nuevo (subida reanudable: sirve para cualquier tamaño). */
  async upload(
    parentId: string,
    name: string,
    data: Uint8Array,
    appProperties: Record<string, string> = {},
  ): Promise<string> {
    const start = await this.call(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/octet-stream",
        "X-Upload-Content-Length": String(data.length),
      },
      body: JSON.stringify({ name, parents: [parentId], appProperties }),
    })
    const location = start.headers.get("Location")
    if (!location) throw new Error("Drive no devolvió la URL de subida")
    const res = await this.call(location, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: data as BodyInit,
    })
    return (await res.json()).id
  }

  /** Manda a la papelera de la Unidad (Drive la vacía sola a los 30 días). */
  async trash(fileId: string): Promise<void> {
    await this.call(`${API}/files/${fileId}?supportsAllDrives=true`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trashed: true }),
    })
  }
}
