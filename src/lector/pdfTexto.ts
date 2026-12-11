// Reconstrucción de filas a partir de textos posicionados (PDF con texto u OCR) y extracción de recibos.
import { normalizarTexto, parseFecha, parseMonto, parsePeriodo, buscarFechaEnTexto } from '../core/parse'
import { soloDigitos } from '../core/identidad'
import { analizarTabla, clasificarEncabezado, extraerTabla } from './tabla'
import type { Grilla, Registro, TablaLeida } from './tipos'

export interface ItemTexto {
  texto: string
  /** x izquierda, y superior (y crece hacia abajo), en puntos */
  x: number
  y: number
  ancho: number
  alto: number
}

export interface CeldaPos {
  texto: string
  x: number
  x2: number
}

export interface FilaPos {
  y: number
  celdas: CeldaPos[]
}

/** Agrupa los textos en filas por su coordenada y, y une en una celda los textos muy próximos en x. */
export function agruparFilas(items: ItemTexto[]): FilaPos[] {
  const validos = items.filter((i) => i.texto.trim() !== '')
  if (validos.length === 0) return []
  const altos = validos.map((i) => i.alto || 10).sort((a, b) => a - b)
  const altoMediano = altos[Math.floor(altos.length / 2)] || 10
  const tolerancia = altoMediano * 0.5
  const ordenados = [...validos].sort((a, b) => a.y - b.y || a.x - b.x)
  const filas: { y: number; items: ItemTexto[] }[] = []
  for (const it of ordenados) {
    const fila = filas.find((f) => Math.abs(f.y - it.y) <= tolerancia)
    if (fila) fila.items.push(it)
    else filas.push({ y: it.y, items: [it] })
  }
  filas.sort((a, b) => a.y - b.y)
  return filas.map((f) => {
    const its = f.items.sort((a, b) => a.x - b.x)
    const celdas: CeldaPos[] = []
    for (const it of its) {
      const ult = celdas[celdas.length - 1]
      const hueco = ult ? it.x - ult.x2 : Infinity
      // Hueco menor a ~1 carácter: es la misma celda (pdf.js suele partir palabras).
      if (ult && hueco < altoMediano * 0.9) {
        ult.texto += (hueco > altoMediano * 0.15 ? ' ' : '') + it.texto
        ult.x2 = Math.max(ult.x2, it.x + it.ancho)
      } else celdas.push({ texto: it.texto, x: it.x, x2: it.x + it.ancho })
    }
    for (const c of celdas) c.texto = c.texto.replace(/\s+/g, ' ').trim()
    return { y: f.y, celdas: celdas.filter((c) => c.texto) }
  })
}

/** Si las filas forman una tabla con encabezados reconocibles, arma una grilla alineando por columnas. */
export function grillaDesdeFilas(filas: FilaPos[]): Grilla | null {
  let filaEnc = -1
  let mejor = 0
  filas.slice(0, 60).forEach((f, i) => {
    const campos = new Set(f.celdas.map((c) => clasificarEncabezado(c.texto)?.campo).filter(Boolean))
    if (campos.size > mejor) {
      mejor = campos.size
      filaEnc = i
    }
  })
  if (filaEnc < 0 || mejor < 3) return null
  const enc = filas[filaEnc].celdas
  // Una tabla tiene filas de datos con varias celdas debajo del encabezado.
  const datos = filas.slice(filaEnc + 1).filter((f) => f.celdas.length >= Math.min(3, enc.length))
  if (datos.length < 1) return null
  const centro = (c: CeldaPos) => (c.x + c.x2) / 2
  const grilla: Grilla = [enc.map((c) => c.texto)]
  for (const f of filas.slice(filaEnc + 1)) {
    const fila: (string | null)[] = enc.map(() => null)
    for (const c of f.celdas) {
      // Columna cuyo rango se superpone o cuyo centro es el más cercano.
      let col = enc.findIndex((e) => c.x < e.x2 + 2 && c.x2 > e.x - 2)
      if (col < 0) {
        let dist = Infinity
        enc.forEach((e, i) => {
          const d = Math.abs(centro(e) - centro(c))
          if (d < dist) {
            dist = d
            col = i
          }
        })
      }
      fila[col] = fila[col] ? `${fila[col]} ${c.texto}` : c.texto
    }
    grilla.push(fila)
  }
  return grilla
}

type Validador = (v: string) => boolean

/** Busca un dato por etiqueta: en la misma celda tras la etiqueta, en la celda siguiente o en la de abajo. */
function buscarPorEtiqueta(filas: FilaPos[], etiquetas: RegExp[], valido: Validador, excluir?: RegExp): { valor: string; etiqueta: string } | null {
  for (const re of etiquetas) {
    for (let i = 0; i < filas.length; i++) {
      const celdas = filas[i].celdas
      for (let j = 0; j < celdas.length; j++) {
        const t = normalizarTexto(celdas[j].texto)
        const m = t.match(re)
        if (!m || m.index === undefined) continue
        if (excluir && excluir.test(t)) continue
        const etiqueta = celdas[j].texto
        const original = celdas[j].texto
        // Resto de la misma celda (después de la etiqueta y de ":")
        const resto = original.slice(m.index + m[0].length).replace(/^[\s:.\-–]+/, '').trim()
        const candidatos: string[] = []
        if (resto) candidatos.push(resto)
        if (celdas[j + 1]) candidatos.push(celdas[j + 1].texto.replace(/^[\s:]+/, ''))
        const abajo = filas[i + 1]?.celdas.find((c) => c.x < celdas[j].x2 + 5 && c.x2 > celdas[j].x - 5)
        if (abajo) candidatos.push(abajo.texto)
        for (const v of candidatos) if (valido(v)) return { valor: v, etiqueta: etiqueta.replace(/[:\s]+$/, '') }
      }
    }
  }
  return null
}

const esMonto: Validador = (v) => /\d/.test(v) && parseMonto(v.replace(/^\$\s*/, '')) !== null
const esFecha: Validador = (v) => buscarFechaEnTexto(v) !== null || parseFecha(v) !== null
const esCuil: Validador = (v) => soloDigitos(v.match(/\d{2}[-\s.]?\d{7,8}[-\s.]?\d/)?.[0] ?? v).length >= 7
const esNombre: Validador = (v) => /[a-záéíóúñ]{2,}/i.test(v) && !/\d{3,}/.test(v) && !/:$/.test(v.trim())

export interface DatosRecibo {
  nombre: string
  cuil: string
  ingreso: Date | null
  egreso: Date | null
  periodoTexto: string
  monto: number | null
  campos: Record<string, string>
  avisos: string[]
}

/** Extrae los datos de un recibo de sueldo individual buscando por etiqueta. */
export function extraerRecibo(filas: FilaPos[], anioPorDefecto: number): DatosRecibo {
  const campos: Record<string, string> = {}
  const avisos: string[] = []
  const nombre = buscarPorEtiqueta(
    filas,
    [/apellidos? y nombres?|nombres? y apellidos?/, /\b(trabajador|empleado|operario|obrero)\b/, /^nombre\b/],
    esNombre,
    /empleador|razon social|firma/,
  )
  const cuil = buscarPorEtiqueta(filas, [/\bc\.?u\.?i\.?l\.?\b/, /\bdni\b|documento/, /\blegajo\b/], esCuil, /empleador|\bcuit\b/)
  const ingreso = buscarPorEtiqueta(filas, [/fecha de ingreso|f\.? ?ingreso|\bingreso\b/, /fecha (de )?alta|antiguedad/], esFecha)
  const egreso = buscarPorEtiqueta(filas, [/fecha de egreso|\begreso\b|fecha de baja/], esFecha)
  const periodo = buscarPorEtiqueta(
    filas,
    [/periodo( de pago| liquidado)?|quincena liquidada|mes liquidado/, /\bquincena\b/, /fecha de pago/],
    (v) => parsePeriodo(v, anioPorDefecto) !== null,
  )
  const noRem = /no\s*rem/
  const monto =
    buscarPorEtiqueta(filas, [/total remunerativo|total rem\b|total haberes remunerativos/], esMonto, noRem) ??
    buscarPorEtiqueta(filas, [/total bruto|\bbruto\b/], esMonto, noRem) ??
    buscarPorEtiqueta(filas, [/total haberes|^total\b/], esMonto, /no\s*rem|descuento|deduccion|retencion|neto/) ??
    buscarPorEtiqueta(filas, [/neto a cobrar|total neto|\bneto\b|a cobrar/], esMonto)

  if (nombre) campos['Nombre'] = nombre.etiqueta
  if (cuil) campos['CUIL'] = cuil.etiqueta
  if (ingreso) campos['Fecha de ingreso'] = ingreso.etiqueta
  if (periodo) campos['Período'] = periodo.etiqueta
  if (monto) campos['Monto'] = monto.etiqueta
  if (monto && /neto|cobrar/i.test(normalizarTexto(monto.etiqueta))) avisos.push('No se encontró "Total remunerativo" ni "Bruto": se usó el neto.')
  const todo = filas.map((f) => f.celdas.map((c) => c.texto).join(' ')).join('\n')
  if (/no\s*remunerativ/i.test(normalizarTexto(todo))) avisos.push('Se descartaron los conceptos no remunerativos del recibo.')

  let cuilTexto = cuil?.valor ?? ''
  const mCuil = cuilTexto.match(/\d{2}[-\s.]?\d{7,8}[-\s.]?\d/)
  if (mCuil) cuilTexto = mCuil[0]
  return {
    nombre: nombre?.valor ?? '',
    cuil: cuilTexto,
    ingreso: ingreso ? buscarFechaEnTexto(ingreso.valor) ?? parseFecha(ingreso.valor) : null,
    egreso: egreso ? buscarFechaEnTexto(egreso.valor) ?? parseFecha(egreso.valor) : null,
    periodoTexto: periodo?.valor ?? '',
    monto: monto ? parseMonto(monto.valor.replace(/^\$\s*/, '')) : null,
    campos,
    avisos,
  }
}

/** Procesa las páginas (ya agrupadas en filas) de un PDF o imagen: tabla o recibos individuales. */
export function procesarPaginas(paginas: FilaPos[][], archivo: string, anio: number): TablaLeida[] {
  // ¿Es una tabla (planilla exportada a PDF)? Se intenta con todas las páginas juntas.
  const todas = paginas.flat()
  const grilla = grillaDesdeFilas(todas)
  if (grilla) {
    const analisis = analizarTabla(grilla, anio)
    if (analisis.formato !== 'desconocido') {
      const { registros, avisos } = extraerTabla(grilla, analisis, anio, { archivo, hoja: 'PDF' })
      if (registros.length > 0) {
        return [{ id: `${archivo}#tabla`, archivo, hoja: 'PDF', tipo: 'tabla', grilla, analisis, registros, avisos }]
      }
    }
  }
  const tablas: TablaLeida[] = []
  paginas.forEach((filas, i) => {
    if (filas.length === 0) return
    const r = extraerRecibo(filas, anio)
    const avisos = [...r.avisos]
    const registros: Registro[] = []
    const origen = { archivo, hoja: `Página ${i + 1}`, pagina: i + 1 }
    const p = r.periodoTexto ? parsePeriodo(r.periodoTexto, anio) : null
    if (!r.nombre && !r.cuil) avisos.push('No se encontró el nombre ni el CUIL del trabajador.')
    if (r.monto === null) avisos.push('No se encontró el total del recibo.')
    if (!p) avisos.push('No se encontró el período liquidado.')
    if (r.nombre || r.cuil) {
      registros.push({
        nombre: r.nombre,
        cuil: r.cuil,
        ingreso: r.ingreso,
        egreso: r.egreso,
        origen,
        pagos: p && r.monto !== null ? [{ ...p, monto: r.monto, textoPeriodo: r.periodoTexto, origen }] : [],
      })
    }
    tablas.push({ id: `${archivo}#p${i + 1}`, archivo, hoja: `Página ${i + 1}`, tipo: 'recibo', grilla: [], analisis: null, camposRecibo: r.campos, registros, avisos })
  })
  return tablas
}
