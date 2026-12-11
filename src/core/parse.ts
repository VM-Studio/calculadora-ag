// Interpretación de montos, fechas y períodos tal como suelen venir en planillas argentinas.

export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Convierte un monto a número. Acepta números nativos y textos como
 * "$ 1.234.567,89", "1234567,89", "1.234.567", "-1.234,50", "(1.234,50)", "1234.56".
 * Regla para ambigüedades: la coma siempre es decimal; un punto seguido de exactamente
 * 3 dígitos es separador de miles; un punto seguido de 1 o 2 dígitos es decimal.
 */
export function parseMonto(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor !== 'string') return null
  let s = valor.trim()
  if (!s) return null
  let negativo = false
  if (/^\(.*\)$/.test(s)) {
    negativo = true
    s = s.slice(1, -1)
  }
  s = s.replace(/ars|\$|\s| /gi, '')
  if (s.startsWith('-')) {
    negativo = !negativo
    s = s.slice(1)
  } else if (s.endsWith('-')) {
    negativo = !negativo
    s = s.slice(0, -1)
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null

  const ultPunto = s.lastIndexOf('.')
  const ultComa = s.lastIndexOf(',')
  let normal: string
  if (ultPunto >= 0 && ultComa >= 0) {
    // El último separador es el decimal.
    if (ultComa > ultPunto) normal = s.replace(/\./g, '').replace(',', '.')
    else normal = s.replace(/,/g, '')
  } else if (ultComa >= 0) {
    const partes = s.split(',')
    if (partes.length > 2) {
      // "1,234,567": comas como miles
      if (partes.slice(1).every((p) => p.length === 3)) normal = partes.join('')
      else return null
    } else normal = s.replace(',', '.')
  } else if (ultPunto >= 0) {
    const partes = s.split('.')
    if (partes.length > 2) {
      if (partes.slice(1).every((p) => p.length === 3)) normal = partes.join('')
      else return null
    } else if (partes[1].length === 3) normal = partes.join('')
    else normal = s
  } else normal = s

  const n = Number(normal)
  if (!Number.isFinite(n)) return null
  return negativo ? -n : n
}

function fechaValida(anio: number, mes: number, dia: number): Date | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null
  const d = new Date(anio, mes - 1, dia)
  if (d.getFullYear() !== anio || d.getMonth() !== mes - 1 || d.getDate() !== dia) return null
  return d
}

function anio4(a: string): number {
  const n = Number(a)
  if (a.length === 4) return n
  return n < 70 ? 2000 + n : 1900 + n
}

/** Convierte un número de serie de fecha de Excel (sistema 1900) a fecha local. */
export function fechaDesdeSerialExcel(serial: number): Date {
  const ms = Math.round((Math.floor(serial) - 25569) * 86400000)
  const utc = new Date(ms)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}

export function esSerialExcelPlausible(n: number): boolean {
  // 1/1/1960 .. 31/12/2099
  return Number.isFinite(n) && n >= 21916 && n <= 73415
}

/**
 * Convierte una fecha a Date local. Acepta Date, serial de Excel, "15/03/2027", "15-03-27",
 * "15.03.2027", "2027-03-15" (con o sin hora).
 */
export function parseFecha(valor: unknown): Date | null {
  if (valor === null || valor === undefined || valor === '') return null
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate())
  }
  if (typeof valor === 'number') return esSerialExcelPlausible(valor) ? fechaDesdeSerialExcel(valor) : null
  if (typeof valor !== 'string') return null
  const s = valor.trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/)
  if (m) return fechaValida(Number(m[1]), Number(m[2]), Number(m[3]))
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s.*)?$/)
  if (m) return fechaValida(anio4(m[3]), Number(m[2]), Number(m[1]))
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseFecha(Number(s))
  return null
}

/** Busca una fecha dd/mm/aaaa (o aaaa-mm-dd) dentro de un texto más largo. */
export function buscarFechaEnTexto(texto: string): Date | null {
  const m = texto.match(/\b(\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2}))\b|\b(\d{4}-\d{1,2}-\d{1,2})\b/)
  if (!m) return null
  return parseFecha(m[1] ?? m[2])
}

export interface Periodo {
  anio: number
  mes: number
  quincena: 1 | 2 | null
  /** true si la quincena se dedujo del día de una fecha concreta */
  quincenaInferida?: boolean
  /** true si el año no venía en el texto y se tomó el del semestre */
  anioSupuesto?: boolean
}

const MES_REGEX =
  /\b(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:tiembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\.?\b/

const MES_POR_PREFIJO: Record<string, number> = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
}

function quincenaDeDia(dia: number): 1 | 2 {
  return dia <= 15 ? 1 : 2
}

/** Extrae el número de quincena de un texto y devuelve el texto sin esa parte. */
export function extraerQuincena(t: string): { quincena: 1 | 2 | null; resto: string } {
  const patrones: [RegExp, (m: RegExpMatchArray) => 1 | 2][] = [
    [/\b(primera|segunda)\b(\s*quincena)?/, (m) => (m[1] === 'primera' ? 1 : 2)],
    [/\bquincena\s*(?:n[°ºro.]*\s*)?([12])(?:\s*(?:ra|era|da|do|°|º|a))?(?!\d)/, (m) => Number(m[1]) as 1 | 2],
    [/\bq\s*([12])(?!\d)/, (m) => Number(m[1]) as 1 | 2],
    [/(?<![\d/.-])([12])\s*(?:ra|era|da|do|°|º|a|q)\b\.?(\s*quincena|\s*qna\.?)?/, (m) => Number(m[1]) as 1 | 2],
    [/(?<![\d/.-])([12])\s*(?:°|º)(\s*quincena)?/, (m) => Number(m[1]) as 1 | 2],
    [/(?<![\d/.-])([12])\s+quincena\b/, (m) => Number(m[1]) as 1 | 2],
  ]
  for (const [re, f] of patrones) {
    const m = t.match(re)
    if (m) return { quincena: f(m), resto: t.replace(m[0], ' ') }
  }
  return { quincena: null, resto: t }
}

/**
 * Interpreta un período: "1ra quincena enero 2027", "1Q 01/2027", "01/01/2027 - 15/01/2027",
 * "Ene-27", "Enero", "01/2027", "2027-01", una fecha concreta o un serial de Excel.
 * Si no trae año se usa `anioPorDefecto`.
 */
export function parsePeriodo(valor: unknown, anioPorDefecto?: number): Periodo | null {
  if (valor === null || valor === undefined || valor === '') return null
  if (valor instanceof Date || typeof valor === 'number') {
    const f = parseFecha(valor)
    if (!f) return null
    return { anio: f.getFullYear(), mes: f.getMonth() + 1, quincena: quincenaDeDia(f.getDate()), quincenaInferida: true }
  }
  if (typeof valor !== 'string') return null
  let t = normalizarTexto(valor)
  if (!t) return null

  // Rango de fechas "01/01/2027 - 15/01/2027" o "del 16/01/2027 al 31/01/2027"
  const fechas = [...t.matchAll(/\b(\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{4}-\d{1,2}-\d{1,2})\b/g)]
    .map((m) => parseFecha(m[1]))
    .filter((d): d is Date => d !== null)
  if (fechas.length >= 2) {
    const [a, b] = fechas
    const mes = a.getMonth() + 1
    const anio = a.getFullYear()
    let quincena: 1 | 2 | null = null
    const mismoMes = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
    if (mismoMes && a.getDate() === 1 && b.getDate() <= 15) quincena = 1
    else if (mismoMes && a.getDate() >= 15 && a.getDate() <= 16) quincena = 2
    return { anio, mes, quincena }
  }

  const q = extraerQuincena(t)
  t = q.resto

  if (fechas.length === 1) {
    const f = fechas[0]
    if (q.quincena) return { anio: f.getFullYear(), mes: f.getMonth() + 1, quincena: q.quincena }
    return { anio: f.getFullYear(), mes: f.getMonth() + 1, quincena: quincenaDeDia(f.getDate()), quincenaInferida: true }
  }

  // Serial de Excel escrito como texto
  if (/^\d{5}$/.test(t)) return parsePeriodo(Number(t), anioPorDefecto)

  let mes: number | null = null
  let anio: number | null = null

  const mNombre = t.match(MES_REGEX)
  if (mNombre) {
    mes = MES_POR_PREFIJO[mNombre[1].slice(0, 3)]
    const despues = t.slice((mNombre.index ?? 0) + mNombre[0].length)
    const a4 = t.match(/\b(19|20)\d{2}\b/)
    if (a4) anio = Number(a4[0])
    else {
      const a2 = despues.match(/^\s*(?:de\s+|del\s+)?[-/.' ]?\s*(\d{2})\b/)
      if (a2) anio = 2000 + Number(a2[1])
    }
  } else {
    let m = t.match(/\b(\d{4})[-/.](\d{1,2})\b/)
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
      anio = Number(m[1])
      mes = Number(m[2])
    } else {
      m = t.match(/\b(\d{1,2})[-/.](\d{4}|\d{2})\b/)
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
        mes = Number(m[1])
        anio = anio4(m[2])
      }
    }
  }
  if (mes === null) return null
  let anioSupuesto = false
  if (anio === null) {
    if (anioPorDefecto === undefined) return null
    anio = anioPorDefecto
    anioSupuesto = true
  }
  const r: Periodo = { anio, mes, quincena: q.quincena }
  if (anioSupuesto) r.anioSupuesto = true
  return r
}
