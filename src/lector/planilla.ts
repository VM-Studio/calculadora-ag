// Lectura de planillas (.xlsx, .xls, .ods) con SheetJS y de CSV con un parser propio.
import * as XLSX from 'xlsx'
import type { Celda, Grilla } from './tipos'

export interface HojaCruda {
  nombre: string
  grilla: Grilla
}

/** Lee todas las hojas. Las celdas con formato de fecha se devuelven como Date (local, sin hora). */
export function leerPlanilla(datos: ArrayBuffer | Uint8Array): HojaCruda[] {
  const wb = XLSX.read(datos, { type: 'array', cellDates: false, cellNF: true })
  return wb.SheetNames.map((nombre) => ({ nombre, grilla: hojaAGrilla(wb.Sheets[nombre]) }))
}

function hojaAGrilla(ws: XLSX.WorkSheet): Grilla {
  const ref = ws['!ref']
  if (!ref) return []
  const rango = XLSX.utils.decode_range(ref)
  const grilla: Grilla = []
  for (let r = rango.s.r; r <= rango.e.r; r++) {
    const fila: Celda[] = []
    for (let c = rango.s.c; c <= rango.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
      fila.push(valorCelda(cell))
    }
    grilla.push(fila)
  }
  return grilla
}

function valorCelda(cell: XLSX.CellObject | undefined): Celda {
  if (!cell || cell.v === undefined || cell.v === null) return null
  if (cell.t === 'd' && cell.v instanceof Date) {
    const d = cell.v
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
  }
  if (cell.t === 'n' && typeof cell.v === 'number') {
    const fmt = typeof cell.z === 'string' ? cell.z : ''
    if (fmt && XLSX.SSF.is_date(fmt)) {
      const p = XLSX.SSF.parse_date_code(cell.v)
      if (p) return new Date(p.y, p.m - 1, p.d)
    }
    return cell.v
  }
  if (cell.t === 'b') return cell.v ? 'VERDADERO' : 'FALSO'
  if (cell.t === 'e') return null
  const s = String(cell.v).trim()
  return s === '' ? null : s
}

/** Decodifica texto: UTF-8 si es válido, si no Windows-1252 (típico de Excel en español). */
export function decodificarTexto(datos: ArrayBuffer | Uint8Array): string {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

function detectarSeparador(texto: string): string {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20)
  let mejor = ','
  let mejorPuntaje = -1
  for (const sep of [';', '\t', ',', '|']) {
    const cuentas = lineas.map((l) => partirLinea(l, sep).length)
    const max = Math.max(...cuentas)
    if (max < 2) continue
    // Preferimos el separador que da muchas columnas de forma consistente.
    const consistentes = cuentas.filter((c) => c === max).length
    const puntaje = consistentes * 10 + max
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje
      mejor = sep
    }
  }
  return mejor
}

function partirLinea(linea: string, sep: string): string[] {
  const res: string[] = []
  let actual = ''
  let comillas = false
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i]
    if (comillas) {
      if (ch === '"' && linea[i + 1] === '"') {
        actual += '"'
        i++
      } else if (ch === '"') comillas = false
      else actual += ch
    } else if (ch === '"') comillas = true
    else if (ch === sep) {
      res.push(actual)
      actual = ''
    } else actual += ch
  }
  res.push(actual)
  return res
}

/** CSV: los valores quedan como texto (los montos y fechas argentinos se interpretan después). */
export function leerCSV(datos: ArrayBuffer | Uint8Array): HojaCruda[] {
  const texto = decodificarTexto(datos)
  const sep = detectarSeparador(texto)
  // Unimos líneas partidas por saltos dentro de comillas.
  const lineas: string[] = []
  let buffer = ''
  for (const l of texto.split(/\r?\n/)) {
    buffer = buffer ? buffer + '\n' + l : l
    if ((buffer.match(/"/g)?.length ?? 0) % 2 === 0) {
      lineas.push(buffer)
      buffer = ''
    }
  }
  if (buffer) lineas.push(buffer)
  const grilla: Grilla = lineas.map((l) => partirLinea(l, sep).map((v) => (v.trim() === '' ? null : v.trim())))
  return [{ nombre: 'CSV', grilla }]
}
