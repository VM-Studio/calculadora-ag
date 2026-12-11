// Detección de encabezados, formato (largo/ancho) y extracción de pagos desde una grilla de celdas.
import { extraerQuincena, normalizarTexto, parseFecha, parseMonto, parsePeriodo } from '../core/parse'
import type { AnalisisTabla, CampoMapeo, Celda, ColumnaPeriodo, Grilla, Mapeo, Origen, PagoLeido, Registro } from './tipos'

const FILAS_A_ESCANEAR = 30

export function textoCelda(c: Celda): string {
  if (c === null || c === undefined) return ''
  if (c instanceof Date) {
    return `${String(c.getDate()).padStart(2, '0')}/${String(c.getMonth() + 1).padStart(2, '0')}/${c.getFullYear()}`
  }
  return String(c).trim()
}

function celdaVacia(c: Celda): boolean {
  return textoCelda(c) === ''
}

const RE_TOTAL = /^(sub\s*-?\s*)?total(es)?\b|^total general|^suma(s)?\b|^importe total del|^totales? (del|de la|general)/

export function esFilaDeTotales(fila: Celda[]): boolean {
  return fila.some((c) => typeof c === 'string' && RE_TOTAL.test(normalizarTexto(c)))
}

interface Clasificacion {
  campo: CampoMapeo | 'noRemunerativo'
  prioridad: number
}

/** Clasifica un encabezado por sinónimos (sin mayúsculas ni acentos). Menor prioridad = mejor. */
export function clasificarEncabezado(encabezado: string): Clasificacion | null {
  const h = normalizarTexto(encabezado).replace(/[.:_*]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!h) return null
  if (/\bno\s*rem/.test(h) || /\bno\s+remunerativ/.test(h)) return { campo: 'noRemunerativo', prioridad: 0 }
  if (/\begreso\b|\bbaja\b|desvinculacion|fecha de salida/.test(h)) return { campo: 'egreso', prioridad: 1 }
  if (/\bingreso\b|\balta\b|antiguedad/.test(h)) return { campo: 'ingreso', prioridad: /fecha/.test(h) ? 1 : 2 }
  if (/\bcuil\b/.test(h)) return { campo: 'cuil', prioridad: 1 }
  if (/\bcuit\b/.test(h)) return { campo: 'cuil', prioridad: 2 }
  if (/\bdni\b|documento|nro doc|\bdoc\b/.test(h)) return { campo: 'cuil', prioridad: 3 }
  if (/\blegajo\b|\bleg\b/.test(h)) return { campo: 'cuil', prioridad: 4 }
  if (/apellidos? y nombres?|nombres? y apellidos?|nombre completo|apellido, nombre/.test(h)) return { campo: 'nombre', prioridad: 1 }
  if (/\b(trabajador|empleado|obrero|operario|colaborador|personal)\b/.test(h)) return { campo: 'nombre', prioridad: 2 }
  if (/^apellidos?$/.test(h)) return { campo: 'nombre', prioridad: 3 }
  if (/^nombres?$/.test(h)) return { campo: 'nombre2', prioridad: 3 }
  // Un encabezado que nombra un mes ("Quincena 1 Marzo", "Total Enero") es una columna de período (formato ancho).
  if (parsePeriodo(h, 2000) !== null) return null
  if (/^(n[°ºro]*\s*)?(de\s+)?quincena$|^q$|^qna$/.test(h)) return { campo: 'quincena', prioridad: 1 }
  if (/\bquincena\b|\bperiodo\b|^mes\b|\bmes liquidado\b|^fecha$|fecha de pago|fecha pago|fecha de liquidacion|^liquidacion\b/.test(h))
    return { campo: 'periodo', prioridad: /quincena|periodo/.test(h) ? 1 : 2 }
  if (/total remunerativo|remunerativo|total rem\b|\brem\b/.test(h)) return { campo: 'monto', prioridad: 1 }
  if (/\bbruto\b/.test(h)) return { campo: 'monto', prioridad: 2 }
  if (/^total$|total haberes|total a pagar|^total pagado/.test(h)) return { campo: 'monto', prioridad: 3 }
  if (/\bneto\b|a cobrar|\bimporte\b|\bmonto\b|\bsueldo\b|\bhaberes\b|\btotal\b|\bpagado\b/.test(h)) return { campo: 'monto', prioridad: 4 }
  return null
}

/** Encabezado con el texto de la fila de arriba cuando la celda sólo dice "1Q"/"2da" (grupos de celdas combinadas). */
function etiquetasCompuestas(grilla: Grilla, fila: number): string[] {
  const actual = grilla[fila] ?? []
  const arriba = fila > 0 ? grilla[fila - 1] ?? [] : []
  const ancho = Math.max(actual.length, arriba.length)
  const res: string[] = []
  let ultimoArriba = ''
  for (let c = 0; c < ancho; c++) {
    const a = textoCelda(arriba[c] ?? null)
    if (a) ultimoArriba = a
    const t = textoCelda(actual[c] ?? null)
    const q = extraerQuincena(normalizarTexto(t))
    const soloQuincena = t && q.quincena !== null && !/[a-z]{3,}/.test(q.resto.replace(/quincena|qna/g, '')) && !/\d{2}/.test(q.resto)
    res.push(soloQuincena && ultimoArriba ? `${t} ${ultimoArriba}` : t)
  }
  return res
}

function periodoDeEncabezado(celda: Celda, etiqueta: string, anio: number): Omit<ColumnaPeriodo, 'col' | 'etiqueta'> | null {
  if (!etiqueta) return null
  const clas = clasificarEncabezado(etiqueta)
  if (clas && ['nombre', 'nombre2', 'cuil', 'ingreso', 'egreso', 'periodo', 'quincena'].includes(clas.campo)) return null
  const valor = celda instanceof Date || typeof celda === 'number' ? celda : etiqueta
  if (typeof valor === 'number' && !(valor > 20000)) return null
  const p = parsePeriodo(valor, anio)
  if (!p) return null
  let quincena = p.quincena
  if (p.quincenaInferida) {
    const f = parseFecha(valor)
    if (f && f.getDate() === 1) quincena = null
  }
  const ignorada = clas?.campo === 'noRemunerativo' ? 'concepto no remunerativo' : undefined
  return { anio: p.anio, mes: p.mes, quincena, ignorada }
}

function mapeoVacio(): Mapeo {
  return { nombre: null, nombre2: null, cuil: null, ingreso: null, egreso: null, periodo: null, quincena: null, monto: null }
}

export function analizarTabla(grilla: Grilla, anioPorDefecto: number): AnalisisTabla {
  let mejor: { fila: number; puntaje: number } | null = null
  const limite = Math.min(grilla.length, FILAS_A_ESCANEAR)
  for (let f = 0; f < limite; f++) {
    const fila = grilla[f] ?? []
    const campos = new Set<string>()
    for (const c of fila) {
      const cl = typeof c === 'string' ? clasificarEncabezado(c) : null
      if (cl && cl.campo !== 'noRemunerativo') campos.add(cl.campo === 'nombre2' ? 'nombre' : cl.campo)
    }
    const etiquetas = etiquetasCompuestas(grilla, f)
    const periodos = new Set<string>()
    etiquetas.forEach((e, i) => {
      // Sólo celdas de texto o fechas cuentan como encabezado de período.
      const celda = fila[i] ?? null
      if (typeof celda === 'number') return
      const p = periodoDeEncabezado(celda, e, anioPorDefecto)
      if (p) periodos.add(`${p.anio}-${p.mes}-${p.quincena}`)
    })
    const tieneIdentidad = campos.has('nombre') || campos.has('cuil')
    if (!tieneIdentidad) continue
    const puntaje = campos.size * 2 + Math.min(periodos.size, 12)
    if (puntaje >= 3 && (!mejor || puntaje > mejor.puntaje)) mejor = { fila: f, puntaje }
  }

  if (!mejor) {
    // Sin encabezados reconocibles: se ofrece la primera fila con datos para que la contadora elija las columnas.
    const primera = grilla.findIndex((f) => f.some((c) => !celdaVacia(c)))
    return {
      filaEncabezado: primera,
      encabezados: primera < 0 ? [] : (grilla[primera] ?? []).map((c, i) => textoCelda(c) || `Columna ${i + 1}`),
      formato: 'desconocido',
      mapeo: mapeoVacio(),
      confianza: { nombre: 'baja', monto: 'baja' },
      columnasPeriodo: [],
      descartadas: [],
    }
  }

  const filaEnc = grilla[mejor.fila] ?? []
  const etiquetas = etiquetasCompuestas(grilla, mejor.fila)
  const encabezados = etiquetas.map((e, i) => e || `Columna ${i + 1}`)
  const candidatos: Partial<Record<CampoMapeo, { col: number; prioridad: number }[]>> = {}
  const descartadas: string[] = []
  filaEnc.forEach((c, col) => {
    if (typeof c !== 'string') return
    const cl = clasificarEncabezado(c)
    if (!cl) return
    if (cl.campo === 'noRemunerativo') {
      descartadas.push(`"${c.trim()}" (concepto no remunerativo)`)
      return
    }
    ;(candidatos[cl.campo] ??= []).push({ col, prioridad: cl.prioridad })
  })

  const mapeo = mapeoVacio()
  const confianza: AnalisisTabla['confianza'] = {}
  for (const campo of Object.keys(candidatos) as CampoMapeo[]) {
    const lista = candidatos[campo]!.sort((a, b) => a.prioridad - b.prioridad || a.col - b.col)
    mapeo[campo] = lista[0].col
    const empatados = lista.filter((x) => x.prioridad === lista[0].prioridad)
    confianza[campo] = empatados.length > 1 ? 'baja' : 'alta'
    if (campo === 'monto') {
      for (const x of lista.slice(1)) descartadas.push(`"${encabezados[x.col]}" (se prefirió "${encabezados[lista[0].col]}")`)
    }
  }
  // "Quincena" sola sin otra columna de período: es la columna de período.
  if (mapeo.quincena !== null && mapeo.periodo === null) {
    mapeo.periodo = mapeo.quincena
    mapeo.quincena = null
  }
  // Nombre separado: si sólo hay "Nombre", es el nombre completo.
  if (mapeo.nombre === null && mapeo.nombre2 !== null) {
    mapeo.nombre = mapeo.nombre2
    mapeo.nombre2 = null
  }

  const usadas = new Set(Object.values(mapeo).filter((v): v is number => v !== null))
  const columnasPeriodo: ColumnaPeriodo[] = []
  etiquetas.forEach((e, col) => {
    if (usadas.has(col)) return
    const celda = filaEnc[col] ?? null
    if (typeof celda === 'number' && !(celda > 20000)) return
    const p = periodoDeEncabezado(celda, e, anioPorDefecto)
    if (p) columnasPeriodo.push({ col, etiqueta: encabezados[col], ...p })
  })

  let formato: AnalisisTabla['formato']
  if (mapeo.periodo !== null && mapeo.monto !== null) formato = 'largo'
  else if (columnasPeriodo.filter((c) => !c.ignorada).length >= 1 && (mapeo.periodo === null || mapeo.monto === null)) formato = 'ancho'
  else formato = mapeo.monto !== null ? 'largo' : 'desconocido'

  if (formato === 'ancho') {
    // Si un mes tiene columnas por quincena y también una mensual, la mensual se ignora (evita sumar dos veces).
    for (const c of columnasPeriodo) {
      if (c.ignorada) {
        descartadas.push(`"${c.etiqueta}" (${c.ignorada})`)
        continue
      }
      if (c.quincena === null && columnasPeriodo.some((o) => !o.ignorada && o.quincena !== null && o.anio === c.anio && o.mes === c.mes)) {
        c.ignorada = 'el mes ya tiene columnas por quincena'
        descartadas.push(`"${c.etiqueta}" (${c.ignorada})`)
      }
    }
    if (mapeo.monto !== null) {
      descartadas.push(`"${encabezados[mapeo.monto]}" (total de la fila; se usan las columnas por período)`)
      mapeo.monto = null
    }
    if (mapeo.periodo !== null) mapeo.periodo = null
  }

  if (mapeo.nombre === null && mapeo.cuil === null) confianza.nombre = 'baja'
  if (formato !== 'ancho') {
    if (mapeo.monto === null) confianza.monto = 'baja'
    if (mapeo.periodo === null) confianza.periodo = 'baja'
  }
  if (mapeo.ingreso === null) confianza.ingreso = 'baja'

  return { filaEncabezado: mejor.fila, encabezados, formato, mapeo, confianza, columnasPeriodo, descartadas }
}

function valorEn(fila: Celda[], col: number | null): Celda {
  return col === null ? null : fila[col] ?? null
}

export function extraerTabla(
  grilla: Grilla,
  analisis: AnalisisTabla,
  anioPorDefecto: number,
  base: Omit<Origen, 'fila'>,
): { registros: Registro[]; avisos: string[] } {
  const registros: Registro[] = []
  const avisos: string[] = []
  if (analisis.formato === 'desconocido' || analisis.filaEncabezado < 0) {
    avisos.push('No se reconoció una tabla de pagos en esta hoja.')
    return { registros, avisos }
  }
  const { mapeo } = analisis
  let anterior: Registro | null = null
  let filasTotales = 0

  for (let f = analisis.filaEncabezado + 1; f < grilla.length; f++) {
    const fila = grilla[f] ?? []
    if (fila.every(celdaVacia)) continue
    if (esFilaDeTotales(fila)) {
      filasTotales++
      continue
    }
    const origen: Origen = { ...base, fila: f + 1 }
    let nombre = textoCelda(valorEn(fila, mapeo.nombre))
    const nombre2 = textoCelda(valorEn(fila, mapeo.nombre2))
    if (nombre2) nombre = nombre ? `${nombre} ${nombre2}` : nombre2
    const cuil = textoCelda(valorEn(fila, mapeo.cuil))
    const ingreso = parseFecha(valorEn(fila, mapeo.ingreso))
    const egreso = parseFecha(valorEn(fila, mapeo.egreso))
    const textoIngreso = textoCelda(valorEn(fila, mapeo.ingreso))
    if (textoIngreso && !ingreso && !/^-+$/.test(textoIngreso)) avisos.push(`Fila ${f + 1}: no se entendió la fecha de ingreso "${textoIngreso}".`)

    if (analisis.formato === 'largo') {
      const celdaMonto = valorEn(fila, mapeo.monto)
      if (celdaVacia(celdaMonto)) continue
      const monto = parseMonto(celdaMonto)
      if (monto === null) {
        avisos.push(`Fila ${f + 1}: el monto "${textoCelda(celdaMonto)}" no es un número; se ignoró.`)
        continue
      }
      let celdaPeriodo = valorEn(fila, mapeo.periodo)
      const q = textoCelda(valorEn(fila, mapeo.quincena))
      if (q) celdaPeriodo = `${textoCelda(celdaPeriodo)} quincena ${q}`
      const p = parsePeriodo(celdaPeriodo, anioPorDefecto)
      if (!p) {
        avisos.push(`Fila ${f + 1}: no se pudo interpretar el período "${textoCelda(celdaPeriodo)}"; se ignoró el pago.`)
        continue
      }
      const pago: PagoLeido = { ...p, monto, textoPeriodo: textoCelda(celdaPeriodo), origen }
      if (!nombre && !cuil) {
        // Celdas combinadas verticalmente: el pago pertenece al trabajador de la fila anterior.
        if (anterior) {
          anterior.pagos.push(pago)
          continue
        }
        avisos.push(`Fila ${f + 1}: pago sin trabajador; se ignoró.`)
        continue
      }
      const reg: Registro = { nombre, cuil, ingreso, egreso, pagos: [pago], origen }
      registros.push(reg)
      anterior = reg
    } else {
      if (!nombre && !cuil) continue
      const pagos: PagoLeido[] = []
      for (const cp of analisis.columnasPeriodo) {
        if (cp.ignorada) continue
        const celda = fila[cp.col] ?? null
        if (celdaVacia(celda)) continue
        const monto = parseMonto(celda)
        if (monto === null) {
          if (!/^-+$/.test(textoCelda(celda))) avisos.push(`Fila ${f + 1}, columna "${cp.etiqueta}": "${textoCelda(celda)}" no es un monto; se ignoró.`)
          continue
        }
        pagos.push({ anio: cp.anio, mes: cp.mes, quincena: cp.quincena, monto, textoPeriodo: cp.etiqueta, origen })
      }
      if (pagos.length === 0 && !cuil && !ingreso) continue
      registros.push({ nombre, cuil, ingreso, egreso, pagos, origen })
    }
  }
  if (filasTotales) avisos.push(`Se ignoraron ${filasTotales} fila(s) de totales/subtotales.`)
  return { registros, avisos }
}
