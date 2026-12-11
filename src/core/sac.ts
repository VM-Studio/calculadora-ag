// Motor de cálculo del SAC (aguinaldo). Módulo puro: sin UI ni dependencias del navegador.
import { differenceInCalendarDays } from 'date-fns'
import { formatFecha, formatMoneda, nombreMes } from './formato'

export interface Semestre {
  numero: 1 | 2
  anio: number
}

export interface PagoSAC {
  anio: number
  /** 1 a 12 */
  mes: number
  /** 1 = primera quincena, 2 = segunda, null = pago mensual (sin quincena) */
  quincena: 1 | 2 | null
  monto: number
}

export interface MesAgrupado {
  anio: number
  mes: number
  q1: number | null
  q2: number | null
  /** Pagos sin quincena (mensuales) */
  mensual: number | null
  total: number
}

export type Caso = 'Semestre completo' | 'Proporcional' | 'No corresponde'

/** "antes-del-semestre" = trabaja desde antes del inicio del semestre (fecha exacta desconocida). */
export type Ingreso = Date | 'antes-del-semestre'

export interface ResultadoSAC {
  caso: Caso
  dias: number
  sac: number
  mejorMes: MesAgrupado | null
  meses: MesAgrupado[]
  pagosFueraDelSemestre: number
  detalle: string
}

export function inicioSemestre(s: Semestre): Date {
  return s.numero === 1 ? new Date(s.anio, 0, 1) : new Date(s.anio, 6, 1)
}

export function finSemestre(s: Semestre): Date {
  return s.numero === 1 ? new Date(s.anio, 5, 30) : new Date(s.anio, 11, 31)
}

/** Meses (1-12) que abarca el semestre. */
export function mesesDelSemestre(s: Semestre): number[] {
  return s.numero === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12]
}

export function nombreSemestre(s: Semestre): string {
  return `${s.numero}° semestre ${s.anio}`
}

export function estaEnSemestre(anio: number, mes: number, s: Semestre): boolean {
  return anio === s.anio && mesesDelSemestre(s).includes(mes)
}

/** Redondeo a 2 decimales, sólo para el resultado final. Evita errores de coma flotante (1.005 → 1.01). */
export function redondear2(n: number): number {
  // Primero se limpia el "ruido" de coma flotante de las sumas (1209126.5699999998 → 1209126.57),
  // que no es un redondeo del valor sino un artefacto binario; después se redondea a 2 decimales.
  const limpio = Number(n.toPrecision(12))
  const r = Math.round(Number(`${limpio}e2`))
  return Number(`${r}e-2`)
}

/** Quita el error de representación binaria de una suma (no es un redondeo del monto). */
function sinRuido(n: number): number {
  return Number(n.toPrecision(15))
}

/** Agrupa los pagos por mes. El monto del mes es la suma de sus quincenas (o la única que haya). */
export function agruparPorMes(pagos: PagoSAC[]): MesAgrupado[] {
  const mapa = new Map<string, MesAgrupado>()
  for (const p of pagos) {
    const clave = `${p.anio}-${String(p.mes).padStart(2, '0')}`
    let m = mapa.get(clave)
    if (!m) {
      m = { anio: p.anio, mes: p.mes, q1: null, q2: null, mensual: null, total: 0 }
      mapa.set(clave, m)
    }
    if (p.quincena === 1) m.q1 = (m.q1 ?? 0) + p.monto
    else if (p.quincena === 2) m.q2 = (m.q2 ?? 0) + p.monto
    else m.mensual = (m.mensual ?? 0) + p.monto
    m.total = sinRuido(m.total + p.monto)
    if (m.q1 !== null) m.q1 = sinRuido(m.q1)
    if (m.q2 !== null) m.q2 = sinRuido(m.q2)
    if (m.mensual !== null) m.mensual = sinRuido(m.mensual)
  }
  return [...mapa.values()].sort((a, b) => a.anio - b.anio || a.mes - b.mes)
}

/** Mes con el monto más alto. En caso de empate gana el primero (más antiguo). */
export function mejorMes(meses: MesAgrupado[]): MesAgrupado | null {
  let mejor: MesAgrupado | null = null
  for (const m of meses) if (!mejor || m.total > mejor.total) mejor = m
  return mejor
}

/** Días desde el ingreso hasta el último día del semestre, contando ambos extremos. */
export function diasTrabajados(ingreso: Date, s: Semestre): number {
  const fin = finSemestre(s)
  const inicio = inicioSemestre(s)
  if (ingreso > fin) return 0
  const desde = ingreso < inicio ? inicio : ingreso
  return differenceInCalendarDays(fin, desde) + 1
}

function describirMes(m: MesAgrupado): string {
  const partes: string[] = []
  if (m.q1 !== null) partes.push(`Q1 ${formatMoneda(m.q1)}`)
  if (m.q2 !== null) partes.push(`Q2 ${formatMoneda(m.q2)}`)
  if (m.mensual !== null) partes.push(`mensual ${formatMoneda(m.mensual)}`)
  const desglose = partes.length > 1 ? ` (${partes.join(' + ')})` : partes.length === 1 && m.mensual === null ? ` (sólo ${partes[0]})` : ''
  return `${nombreMes(m.mes, m.anio)} = ${formatMoneda(m.total)}${desglose}`
}

export function calcularSAC(params: { pagos: PagoSAC[]; ingreso: Ingreso; semestre: Semestre }): ResultadoSAC {
  const { semestre } = params
  const enSemestre = params.pagos.filter((p) => estaEnSemestre(p.anio, p.mes, semestre))
  const pagosFueraDelSemestre = params.pagos.length - enSemestre.length
  const meses = agruparPorMes(enSemestre)
  const mejor = mejorMes(meses)
  const montoMejor = mejor?.total ?? 0
  const textoMejor = mejor ? `Mejor mes: ${describirMes(mejor)}.` : 'Sin pagos en el semestre: mejor mes = $ 0,00.'

  const inicio = inicioSemestre(semestre)
  const fin = finSemestre(semestre)
  const ingreso = params.ingreso

  if (ingreso === 'antes-del-semestre' || ingreso <= inicio) {
    const sac = redondear2(montoMejor / 2)
    const desde = ingreso === 'antes-del-semestre' ? 'desde antes del semestre' : `desde el ${formatFecha(ingreso)}`
    return {
      caso: 'Semestre completo',
      dias: differenceInCalendarDays(fin, inicio) + 1,
      sac,
      mejorMes: mejor,
      meses,
      pagosFueraDelSemestre,
      detalle: `${textoMejor} Trabajó todo el semestre (${desde}) → ${formatMoneda(montoMejor)} / 2 = ${formatMoneda(sac)}`,
    }
  }

  if (ingreso > fin) {
    return {
      caso: 'No corresponde',
      dias: 0,
      sac: 0,
      mejorMes: mejor,
      meses,
      pagosFueraDelSemestre,
      detalle: `Ingresó el ${formatFecha(ingreso)}, después del fin del semestre (${formatFecha(fin)}) → No corresponde SAC: $ 0,00`,
    }
  }

  const dias = diasTrabajados(ingreso, semestre)
  // Sin redondeos intermedios: (mejor × días) / 360 es matemáticamente igual a mejor / 360 × días.
  const sac = redondear2((montoMejor * dias) / 360)
  return {
    caso: 'Proporcional',
    dias,
    sac,
    mejorMes: mejor,
    meses,
    pagosFueraDelSemestre,
    detalle: `${textoMejor} Ingresó el ${formatFecha(ingreso)} → ${dias} días trabajados (del ${formatFecha(ingreso)} al ${formatFecha(fin)}, ambos inclusive) → ${formatMoneda(montoMejor)} / 360 × ${dias} = ${formatMoneda(sac)}`,
  }
}
