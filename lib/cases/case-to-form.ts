import type { Tables } from "@/lib/types/supabase"
import type { LoadedCase } from "@/lib/cases/load-case"
import { initialIncidentDate } from "@/lib/cases/payloads"

type Recurso = Tables<"recursos">

function toResource(r: Recurso) {
  return {
    id: r.id,
    tipo: r.tipo || "",
    titulo: r.titulo || "",
    url: r.url || "",
    fuente: r.fuente || "",
    descripcion: r.descripcion || "",
    archivo_path: r.archivo_path,
    archivo_nombre: r.archivo_nombre,
    archivo_tipo: r.archivo_tipo,
    archivo_size: r.archivo_size,
    input_mode: r.archivo_path ? "file" : "url",
  }
}

const list = (v: unknown) => (Array.isArray(v) ? v : [])

/** Pasa un caso cargado con loadCase al estado del formulario de edición. */
export function caseToFormData(loaded: LoadedCase) {
  const { caso, hecho, seguimiento: s, recursos } = loaded

  const victims = loaded.victimasDelHecho.map(({ casoId, victima: v }) => ({
    id: v.id,
    casoId,
    nombreCompleto: v.nombre_completo || "",
    fechaNacimiento: v.fecha_nacimiento || "",
    edad: v.edad?.toString() || "",
    profesion: v.profesion || "",
    redesSociales: v.redes_sociales || "",
    nacionalidad: v.nacionalidad || "",
    notasAdicionales: v.notas_adicionales || "",
    provinciaResidencia: v.provincia_residencia || "",
    municipioResidencia: v.municipio_residencia || "",
    fechaHecho: v.fecha_hecho || "",
    fechaFallecimiento: v.fecha_fallecimiento || "",
    // undefined si la base todavía no tiene la columna (017): así no se escribe.
    fotoPath: v.foto_path,
    resources: recursos.filter((r) => r.victima_id === v.id && !r.imputado_id).map(toResource),
  }))

  return {
    victims,
    incident: {
      provincia: hecho?.provincia || "",
      municipio: hecho?.municipio || "",
      localidadBarrio: hecho?.localidad_barrio || "",
      tipoLugar: hecho?.tipo_lugar || "",
      lugarOtro: hecho?.lugar_otro || "",
      resumenHecho: hecho?.resumen_hecho || "",
      tipoCrimen: hecho?.tipo_crimen || "",
      tipoArma: hecho?.tipo_arma || "",
      estadoCaso: caso.estado || "En investigación",
      // La fecha vive en el hecho; respaldo para fichas viejas: la de las
      // víctimas, sólo si todas coinciden. Al guardar queda en el hecho.
      fechaHecho: initialIncidentDate(hecho?.fecha_hecho, victims.map((v) => v.fechaHecho)),
    },
    accused: loaded.imputados.map((imp) => ({
      id: imp.id,
      apellidoNombre: imp.apellido_nombre || "",
      alias: imp.alias || "",
      edad: imp.edad || "",
      menorEdad: imp.menor_edad || false,
      nacionalidad: imp.nacionalidad || "",
      juzgadoUfi: imp.juzgado_ufi || "",
      estadoProcesal: imp.estado_procesal || "",
      pena: imp.pena || "",
      juicioAbreviado: imp.juicio_abreviado || false,
      prisionPerpetua: imp.prision_perpetua || false,
      fechaVeredicto: imp.fecha_veredicto || "",
      documentoIdentidad: imp.documento_identidad || "",
      tribunalFallo: imp.tribunal_fallo || "",
      esExtranjero: imp.es_extranjero || false,
      detenidoPrevio: imp.detenido_previo || false,
      fallecido: imp.fallecido || false,
      esReincidente: imp.es_reincidente || false,
      cargos: imp.cargos || "",
      trialDates: imp.fechas_juicio.map((f) => f.fecha_audiencia),
      instanciasJudiciales: imp.instancias_judiciales.map((inst) => ({
        id: inst.id,
        numeroCausa: inst.numero_causa || "",
        fiscalFiscalia: (inst as any).fiscal_fiscalia || inst.fiscal || "",
        caratula: inst.caratula || "",
        ordenNivel: inst.orden_nivel || "",
      })),
      resources: recursos.filter((r) => r.imputado_id === imp.id).map(toResource),
    })),
    followUp: {
      miembroAsignado: s?.miembro_asignado || "",
      contactoFamiliar: s?.contacto_familia || "",
      telefonoContacto: s?.telefono_contacto || "",
      tipoAcompanamiento: s?.tipo_acompanamiento || [],
      abogadoQuerellante: s?.abogado_querellante || "",
      amicusCuriae: s?.amicus_curiae || false,
      comoLlegoCaso: s?.como_llego_caso || "",
      primerContacto: s?.primer_contacto || false,
      notasSeguimiento: s?.notas_seguimiento || "",
      emailContacto: s?.email_contacto || "",
      direccionContacto: s?.direccion_contacto || "",
      telefonoMiembro: s?.telefono_miembro || "",
      emailMiembro: s?.email_miembro || "",
      fechaAsignacion: s?.fecha_asignacion || "",
      proximasAcciones: s?.proximas_acciones || "",
      parentescoContacto: s?.parentesco_contacto || "",
      parentescoOtro: s?.parentesco_otro || "",
      tieneAbogadoQuerellante: s?.tiene_abogado_querellante || "ns_nc",
      abogadoUsinaAmicus: s?.abogado_usina_amicus || "",
      abogadoAmicusFirmante: s?.abogado_amicus_firmante || "",
      listaMiembrosAsignados: list(s?.lista_miembros_asignados),
      listaContactosFamiliares: list(s?.lista_contactos_familiares),
      datosAbogadosQuerellantes: list(s?.datos_abogados_querellantes),
      otraIntervencion: s?.otra_intervencion || false,
      otraIntervencionDescripcion: s?.otra_intervencion_descripcion || "",
    },
    resources: recursos
      .filter((r) => hecho && r.hecho_id === hecho.id && !r.imputado_id && !r.victima_id)
      .map(toResource),
  }
}
