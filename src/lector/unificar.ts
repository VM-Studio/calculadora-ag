// Unificación de trabajadores entre archivos y filas, detección de duplicados y de pagos repetidos.
import { claveId, claveNombre, formatCuil, nombresParecidos, soloDigitos } from '../core/identidad'
import { formatFecha, nombreMes } from '../core/formato'
import { estaEnSemestre, nombreSemestre, type Semestre } from '../core/sac'
import type { Origen, PagoLeido, Registro } from './tipos'

export interface PagoTrab extends PagoLeido {
  id: string
}

export interface TrabajadorUnificado {
  clave: string
  nombre: string
  cuil: string
  ingreso: Date | null
  egreso: Date | null
  pagos: PagoTrab[]
  pagosFuera: PagoTrab[]
  archivos: string[]
  nombresVistos: string[]
  avisos: string[]
}

export interface ConflictoPago {
  /** trabajador|anio-mes-q */
  id: string
  trabajador: string
  anio: number
  mes: number
  quincena: 1 | 2 | null
  pagos: PagoTrab[]
}

export interface PosibleDuplicado {
  id: string
  a: string
  b: string
}

export interface ResultadoUnificacion {
  trabajadores: TrabajadorUnificado[]
  conflictos: ConflictoPago[]
  posiblesDuplicados: PosibleDuplicado[]
  avisos: string[]
}

export function textoOrigen(o: Origen): string {
  const donde = o.pagina ? `página ${o.pagina}` : `hoja "${o.hoja}"${o.fila ? `, fila ${o.fila}` : ''}`
  return `${o.archivo} (${donde})`
}

export function clavePagoSlot(p: { anio: number; mes: number; quincena: 1 | 2 | null }): string {
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${p.quincena ? 'q' + p.quincena : 'm'}`
}

export function nombreSlot(p: { anio: number; mes: number; quincena: 1 | 2 | null }): string {
  return `${p.quincena ? (p.quincena === 1 ? '1ª quincena' : '2ª quincena') + ' de ' : ''}${nombreMes(p.mes, p.anio)}`
}

class UnionFind {
  padre: number[]
  constructor(n: number) {
    this.padre = Array.from({ length: n }, (_, i) => i)
  }
  raiz(i: number): number {
    while (this.padre[i] !== i) {
      this.padre[i] = this.padre[this.padre[i]]
      i = this.padre[i]
    }
    return i
  }
  unir(a: number, b: number) {
    const ra = this.raiz(a)
    const rb = this.raiz(b)
    if (ra !== rb) this.padre[Math.max(ra, rb)] = Math.min(ra, rb)
  }
}

function claveDeGrupo(regs: Registro[]): string {
  for (const r of regs) {
    const id = claveId(r.cuil)
    if (id) return id
  }
  for (const r of regs) if (r.nombre) return 'nom:' + claveNombre(r.nombre)
  return 'sin-id'
}

/**
 * @param uniones pares de claves de trabajador que la contadora decidió unir.
 */
export function unificar(registros: Registro[], semestre: Semestre, uniones: [string, string][] = []): ResultadoUnificacion {
  const avisos: string[] = []
  const uf = new UnionFind(registros.length)
  const ids = registros.map((r) => claveId(r.cuil))
  const nombres = registros.map((r) => (r.nombre ? claveNombre(r.nombre) : ''))

  // 1) Por CUIL/DNI
  const porId = new Map<string, number>()
  ids.forEach((id, i) => {
    if (!id) return
    if (porId.has(id)) uf.unir(porId.get(id)!, i)
    else porId.set(id, i)
  })

  // 2) Por nombre normalizado, sin unir personas con distinto CUIL
  const porNombre = new Map<string, number[]>()
  nombres.forEach((n, i) => {
    if (!n) return
    const l = porNombre.get(n) ?? []
    l.push(i)
    porNombre.set(n, l)
  })
  for (const [n, indices] of porNombre) {
    const distintosIds = new Set(indices.map((i) => ids[i]).filter(Boolean))
    if (distintosIds.size > 1) {
      avisos.push(`Hay ${distintosIds.size} trabajadores llamados "${registros[indices[0]].nombre}" con distinto CUIL/DNI: se dejaron separados.`)
      continue
    }
    for (const i of indices.slice(1)) uf.unir(indices[0], i)
    void n
  }

  // 3) Agrupar y calcular claves de grupo
  let grupos = new Map<number, number[]>()
  registros.forEach((_, i) => {
    const r = uf.raiz(i)
    grupos.set(r, [...(grupos.get(r) ?? []), i])
  })

  // 4) Uniones manuales
  if (uniones.length) {
    const raizPorClave = new Map<string, number>()
    for (const [raiz, idx] of grupos) raizPorClave.set(claveDeGrupo(idx.map((i) => registros[i])), raiz)
    for (const [a, b] of uniones) {
      const ra = raizPorClave.get(a)
      const rb = raizPorClave.get(b)
      if (ra !== undefined && rb !== undefined) uf.unir(ra, rb)
    }
    grupos = new Map()
    registros.forEach((_, i) => {
      const r = uf.raiz(i)
      grupos.set(r, [...(grupos.get(r) ?? []), i])
    })
  }

  const trabajadores: TrabajadorUnificado[] = []
  const conflictos: ConflictoPago[] = []
  const usadas = new Set<string>()
  let contadorPago = 0

  for (const indices of grupos.values()) {
    const regs = indices.map((i) => registros[i])
    let clave = claveDeGrupo(regs)
    while (usadas.has(clave)) clave += '+'
    usadas.add(clave)
    const avisosT: string[] = []
    const nombresVistos = [...new Set(regs.map((r) => r.nombre).filter(Boolean))]
    const nombre = nombresVistos.sort((a, b) => b.length - a.length)[0] ?? '(sin nombre)'
    const cuilRaw = regs.map((r) => r.cuil).find((c) => soloDigitos(c).length === 11) ?? regs.map((r) => r.cuil).find(Boolean) ?? ''

    const ingresos = [...new Map(regs.filter((r) => r.ingreso).map((r) => [r.ingreso!.getTime(), r.ingreso!])).values()].sort((a, b) => a.getTime() - b.getTime())
    if (ingresos.length > 1) avisosT.push(`Fechas de ingreso distintas en los archivos (${ingresos.map(formatFecha).join(', ')}): se tomó la más antigua. Revisala.`)
    const egresos = regs.map((r) => r.egreso).filter((e): e is Date => !!e)
    const egreso = egresos.sort((a, b) => b.getTime() - a.getTime())[0] ?? null

    const pagos: PagoTrab[] = []
    const pagosFuera: PagoTrab[] = []
    for (const r of regs) {
      for (const p of r.pagos) {
        const pt: PagoTrab = { ...p, id: `p${contadorPago++}` }
        if (estaEnSemestre(p.anio, p.mes, semestre)) pagos.push(pt)
        else pagosFuera.push(pt)
      }
    }
    if (pagosFuera.length) {
      avisosT.push(
        `${pagosFuera.length} pago(s) fuera del ${nombreSemestre(semestre)} se ignoraron: ${pagosFuera.map((p) => nombreSlot(p)).join(', ')}.`,
      )
    }
    // Pagos repetidos: misma quincena (o mismo mes mensual) más de una vez.
    const porSlot = new Map<string, PagoTrab[]>()
    for (const p of pagos) {
      const k = clavePagoSlot(p)
      porSlot.set(k, [...(porSlot.get(k) ?? []), p])
    }
    for (const [k, lista] of porSlot) {
      if (lista.length > 1) {
        const p = lista[0]
        conflictos.push({ id: `${clave}|${k}`, trabajador: clave, anio: p.anio, mes: p.mes, quincena: p.quincena, pagos: lista })
      }
    }
    const meses = new Set(pagos.map((p) => `${p.anio}-${p.mes}`))
    for (const m of meses) {
      const [a, mm] = m.split('-').map(Number)
      const delMes = pagos.filter((p) => p.anio === a && p.mes === mm)
      if (delMes.some((p) => p.quincena === null) && delMes.some((p) => p.quincena !== null)) {
        avisosT.push(`${nombreMes(mm, a)} tiene pagos por quincena y también un pago mensual: se suman todos. Revisá que no esté duplicado.`)
      }
    }
    if (pagos.some((p) => p.anioSupuesto)) avisosT.push(`Algún período no traía año: se asumió ${semestre.anio}.`)

    trabajadores.push({
      clave,
      nombre,
      cuil: cuilRaw ? formatCuil(cuilRaw) : '',
      ingreso: ingresos[0] ?? null,
      egreso,
      pagos,
      pagosFuera,
      archivos: [...new Set(regs.map((r) => r.origen.archivo))],
      nombresVistos,
      avisos: avisosT,
    })
  }

  // 5) Posibles duplicados: nombres parecidos (no iguales), si al menos uno no tiene CUIL/DNI.
  const posiblesDuplicados: PosibleDuplicado[] = []
  for (let i = 0; i < trabajadores.length; i++) {
    for (let j = i + 1; j < trabajadores.length; j++) {
      const a = trabajadores[i]
      const b = trabajadores[j]
      const idA = claveId(a.cuil)
      const idB = claveId(b.cuil)
      if (idA && idB) continue
      if (nombresParecidos(a.nombre, b.nombre)) posiblesDuplicados.push({ id: `${a.clave}~${b.clave}`, a: a.clave, b: b.clave })
    }
  }

  trabajadores.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  return { trabajadores, conflictos, posiblesDuplicados, avisos }
}
