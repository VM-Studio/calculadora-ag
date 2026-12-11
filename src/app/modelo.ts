// Modelo de la app: une lo leído con las decisiones de la contadora y produce lo que se revisa y calcula.
import { endOfMonth } from 'date-fns'
import { formatFecha, formatMoneda, nombreMes } from '../core/formato'
import {
  calcularSAC, finSemestre, inicioSemestre, mesesDelSemestre, nombreSemestre,
  type Ingreso, type PagoSAC, type ResultadoSAC, type Semestre,
} from '../core/sac'
import type { Registro, TablaLeida } from '../lector/tipos'
import { clavePagoSlot, nombreSlot, textoOrigen, unificar, type ConflictoPago, type PagoTrab, type PosibleDuplicado, type ResultadoUnificacion } from '../lector/unificar'

export type Slot = 'q1' | 'q2' | 'm'

export interface Edicion {
  nombre?: string
  cuil?: string
  ingreso?: Ingreso | null
  /** clave "2027-05-q1" → monto (null = vaciado) */
  montos?: Record<string, number | null>
}

export interface Decisiones {
  uniones: [string, string][]
  noDuplicados: string[]
  /** id de conflicto → id de pago elegido, o "sumar" */
  eleccionConflicto: Record<string, string>
  ediciones: Record<string, Edicion>
}

export const decisionesIniciales = (): Decisiones => ({ uniones: [], noDuplicados: [], eleccionConflicto: {}, ediciones: {} })

export interface CeldaMonto {
  monto: number | null
  fuentes: PagoTrab[]
  editado: boolean
  conflicto?: ConflictoPago
}

export interface MesRevision {
  anio: number
  mes: number
  q1: CeldaMonto
  q2: CeldaMonto
  m: CeldaMonto
  /** Si el mes se paga en forma mensual (sin quincenas) */
  esMensual: boolean
}

export interface TrabajadorRevision {
  clave: string
  nombre: string
  cuil: string
  ingreso: Ingreso | null
  egreso: Date | null
  meses: MesRevision[]
  archivos: string[]
  nombresVistos: string[]
  avisos: string[]
  faltaIngreso: boolean
}

export interface EstadoRevision {
  trabajadores: TrabajadorRevision[]
  conflictos: ConflictoPago[]
  posiblesDuplicados: PosibleDuplicado[]
  avisosGenerales: string[]
  unificacion: ResultadoUnificacion
}

export function claveSlot(anio: number, mes: number, slot: Slot): string {
  return `${anio}-${String(mes).padStart(2, '0')}-${slot}`
}

export function construirRevision(tablas: TablaLeida[], semestre: Semestre, dec: Decisiones): EstadoRevision {
  const registros: Registro[] = tablas.flatMap((t) => t.registros)
  const u = unificar(registros, semestre, dec.uniones)
  const conflictosPorId = new Map(u.conflictos.map((c) => [c.id, c]))
  const trabajadores: TrabajadorRevision[] = u.trabajadores.map((t) => {
    const ed = dec.ediciones[t.clave] ?? {}
    const porSlot = new Map<string, PagoTrab[]>()
    for (const p of t.pagos) porSlot.set(clavePagoSlot(p), [...(porSlot.get(clavePagoSlot(p)) ?? []), p])

    const celda = (anio: number, mes: number, slot: Slot): CeldaMonto => {
      const k = claveSlot(anio, mes, slot)
      const fuentes = porSlot.get(k) ?? []
      const conflicto = conflictosPorId.get(`${t.clave}|${k}`)
      let monto: number | null = null
      let usadas = fuentes
      if (conflicto) {
        const eleccion = dec.eleccionConflicto[conflicto.id] ?? conflicto.pagos[0].id
        if (eleccion === 'sumar') monto = fuentes.reduce((s, p) => s + p.monto, 0)
        else {
          const elegido = fuentes.find((p) => p.id === eleccion) ?? fuentes[0]
          monto = elegido.monto
          usadas = [elegido]
        }
      } else if (fuentes.length) monto = fuentes.reduce((s, p) => s + p.monto, 0)
      if (ed.montos && k in ed.montos) return { monto: ed.montos[k], fuentes: usadas, editado: true, conflicto }
      return { monto, fuentes: usadas, editado: false, conflicto }
    }

    const meses: MesRevision[] = mesesDelSemestre(semestre).map((mes) => {
      const anio = semestre.anio
      const q1 = celda(anio, mes, 'q1')
      const q2 = celda(anio, mes, 'q2')
      const m = celda(anio, mes, 'm')
      return { anio, mes, q1, q2, m, esMensual: m.monto !== null && q1.monto === null && q2.monto === null }
    })

    const ingreso: Ingreso | null = ed.ingreso !== undefined ? ed.ingreso : t.ingreso
    const tr: TrabajadorRevision = {
      clave: t.clave,
      nombre: ed.nombre ?? t.nombre,
      cuil: ed.cuil ?? t.cuil,
      ingreso,
      egreso: t.egreso,
      meses,
      archivos: t.archivos,
      nombresVistos: t.nombresVistos,
      avisos: [...t.avisos],
      faltaIngreso: ingreso === null,
    }
    tr.avisos.push(...avisosDeMontos(tr, semestre))
    if (t.egreso) {
      tr.avisos.push(`Tiene fecha de egreso ${formatFecha(t.egreso)}. La regla de cálculo aplicada no contempla el egreso: el cálculo no cambia.`)
    }
    return tr
  })

  const avisosGenerales = [...u.avisos]
  const posibles = u.posiblesDuplicados.filter((d) => !dec.noDuplicados.includes(d.id))
  return { trabajadores, conflictos: u.conflictos, posiblesDuplicados: posibles, avisosGenerales, unificacion: u }
}

function avisosDeMontos(t: TrabajadorRevision, s: Semestre): string[] {
  const avisos: string[] = []
  const desde = t.ingreso instanceof Date ? t.ingreso : inicioSemestre(s)
  const hasta = t.egreso && t.egreso < finSemestre(s) ? t.egreso : finSemestre(s)
  const esMensualizado = t.meses.some((m) => m.esMensual)
  const faltantes: string[] = []
  for (const m of t.meses) {
    const inicioMes = new Date(m.anio, m.mes - 1, 1)
    const mitad = new Date(m.anio, m.mes - 1, 15)
    if (endOfMonth(inicioMes) < desde || inicioMes > hasta) continue
    if (esMensualizado) {
      if (m.m.monto === null && m.q1.monto === null && m.q2.monto === null) faltantes.push(nombreMes(m.mes))
      continue
    }
    if (m.m.monto !== null) continue
    if (m.q1.monto === null && desde <= mitad) faltantes.push(`1ª Q ${nombreMes(m.mes)}`)
    if (m.q2.monto === null && hasta > mitad) faltantes.push(`2ª Q ${nombreMes(m.mes)}`)
  }
  if (faltantes.length) avisos.push(`Faltan pagos de: ${faltantes.join(', ')}.`)
  const raros: string[] = []
  for (const m of t.meses) {
    for (const [slot, c] of [['q1', m.q1], ['q2', m.q2], ['m', m.m]] as const) {
      if (c.monto !== null && c.monto <= 0) raros.push(`${nombreSlot({ anio: m.anio, mes: m.mes, quincena: slot === 'm' ? null : slot === 'q1' ? 1 : 2 })} (${formatMoneda(c.monto)})`)
    }
  }
  if (raros.length) avisos.push(`Montos en 0 o negativos: ${raros.join(', ')}.`)
  return avisos
}

export function pagosParaSAC(t: TrabajadorRevision): PagoSAC[] {
  const pagos: PagoSAC[] = []
  for (const m of t.meses) {
    if (m.q1.monto !== null) pagos.push({ anio: m.anio, mes: m.mes, quincena: 1, monto: m.q1.monto })
    if (m.q2.monto !== null) pagos.push({ anio: m.anio, mes: m.mes, quincena: 2, monto: m.q2.monto })
    if (m.m.monto !== null) pagos.push({ anio: m.anio, mes: m.mes, quincena: null, monto: m.m.monto })
  }
  return pagos
}

export interface ResultadoTrabajador {
  trabajador: TrabajadorRevision
  resultado: ResultadoSAC
  /** Explicación paso a paso */
  pasos: string[]
  /** De dónde salió cada monto del mejor mes */
  fuentesMejorMes: string[]
}

function fuenteCelda(c: CeldaMonto, nombre: string): string | null {
  if (c.monto === null) return null
  if (c.editado) return `${nombre}: ${formatMoneda(c.monto)} — cargado/corregido a mano en la revisión`
  if (c.fuentes.length === 0) return null
  const textos = c.fuentes.map((p) => `${textoOrigen(p.origen)}${p.textoPeriodo ? `, período "${p.textoPeriodo}"` : ''}`)
  const extra = c.conflicto ? ' (pago repetido: se eligió este)' : ''
  return `${nombre}: ${formatMoneda(c.monto)} — ${textos.join(' + ')}${extra}`
}

export function calcularTodos(trabajadores: TrabajadorRevision[], s: Semestre): ResultadoTrabajador[] {
  return trabajadores.map((t) => {
    const resultado = calcularSAC({ pagos: pagosParaSAC(t), ingreso: t.ingreso ?? 'antes-del-semestre', semestre: s })
    const mm = resultado.mejorMes
    const mesRev = mm ? t.meses.find((m) => m.anio === mm.anio && m.mes === mm.mes) : undefined
    const fuentesMejorMes = mesRev
      ? [fuenteCelda(mesRev.q1, '1ª quincena'), fuenteCelda(mesRev.q2, '2ª quincena'), fuenteCelda(mesRev.m, 'Pago mensual')].filter((x): x is string => !!x)
      : []
    const pasos: string[] = []
    const ranking = [...resultado.meses].sort((a, b) => b.total - a.total)
    pasos.push(
      `1) Total de cada mes (suma de sus quincenas): ${resultado.meses.map((m) => `${nombreMes(m.mes)} ${formatMoneda(m.total)}`).join(' · ') || 'sin pagos en el semestre'}.`,
    )
    if (mm) {
      const partes = [mm.q1 !== null ? `1ª Q ${formatMoneda(mm.q1)}` : null, mm.q2 !== null ? `2ª Q ${formatMoneda(mm.q2)}` : null, mm.mensual !== null ? `mensual ${formatMoneda(mm.mensual)}` : null].filter(Boolean)
      const segundo = ranking[1]
      pasos.push(
        `2) Mejor mes: ${nombreMes(mm.mes, mm.anio)} = ${partes.join(' + ')} = ${formatMoneda(mm.total)}${segundo ? ` (el siguiente es ${nombreMes(segundo.mes)} con ${formatMoneda(segundo.total)})` : ''}.`,
      )
    } else pasos.push('2) No hay pagos en el semestre: el mejor mes vale $ 0,00.')
    const inicio = inicioSemestre(s)
    const fin = finSemestre(s)
    const ing = t.ingreso ?? 'antes-del-semestre'
    const textoIngreso = ing === 'antes-del-semestre' ? 'trabaja desde antes del semestre' : `ingresó el ${formatFecha(ing)}`
    const montoMejor = mm?.total ?? 0
    if (resultado.caso === 'Semestre completo') {
      pasos.push(`3) Caso: ${textoIngreso}, el ${nombreSemestre(s)} empieza el ${formatFecha(inicio)} → trabajó todo el semestre.`)
      pasos.push(`4) SAC = mejor mes / 2 = ${formatMoneda(montoMejor)} / 2 = ${formatMoneda(resultado.sac)}.`)
    } else if (resultado.caso === 'Proporcional') {
      pasos.push(`3) Caso: ${textoIngreso}, después del inicio del semestre (${formatFecha(inicio)}) → proporcional.`)
      pasos.push(`4) Días trabajados: del ${formatFecha(ing as Date)} al ${formatFecha(fin)}, contando ambos días = ${resultado.dias} días.`)
      pasos.push(`5) SAC = mejor mes / 360 × días = ${formatMoneda(montoMejor)} / 360 × ${resultado.dias} = ${formatMoneda(resultado.sac)} (redondeado a 2 decimales sólo al final).`)
    } else {
      pasos.push(`3) Caso: ${textoIngreso}, después del fin del semestre (${formatFecha(fin)}) → No corresponde. SAC = $ 0,00.`)
    }
    return { trabajador: t, resultado, pasos, fuentesMejorMes }
  })
}
