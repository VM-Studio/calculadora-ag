import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { leerArchivo } from './index'
import type { PdfjsLib } from './pdf'
import { calcularTodos, construirRevision, decisionesIniciales, type Decisiones } from '../app/modelo'
import type { Semestre } from '../core/sac'
import type { TablaLeida } from './tipos'
import { claveNombre, nombresParecidos } from '../core/identidad'
import { analizarTabla, extraerTabla } from './tabla'

const S: Semestre = { numero: 1, anio: 2027 }
const SAMPLES = path.resolve(import.meta.dirname, '../../samples')
const cargarPdfjs = async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLib

async function leer(nombre: string) {
  const datos = new Uint8Array(fs.readFileSync(path.join(SAMPLES, nombre)))
  return leerArchivo(nombre, datos, { anio: S.anio, cargarPdfjs })
}

function calcular(tablas: TablaLeida[], dec: Decisiones = decisionesIniciales()) {
  const rev = construirRevision(tablas, S, dec)
  const res = calcularTodos(rev.trabajadores, S)
  const por = (txt: string) => res.find((r) => r.trabajador.nombre.toUpperCase().includes(txt))!
  return { rev, res, por }
}

describe('grupal-largo.xlsx (formato largo, título arriba, 2 hojas)', async () => {
  const a = await leer('grupal-largo.xlsx')
  it('detecta encabezados, columnas y descarta no remunerativos', () => {
    expect(a.error).toBeUndefined()
    expect(a.tablas).toHaveLength(1)
    const an = a.tablas[0].analisis!
    expect(an.formato).toBe('largo')
    expect(an.filaEncabezado).toBe(2)
    expect(an.encabezados[an.mapeo.monto!]).toBe('Total Remunerativo')
    expect(an.encabezados[an.mapeo.periodo!]).toBe('Quincena')
    expect(an.encabezados[an.mapeo.ingreso!]).toBe('Fecha de ingreso')
    expect(an.descartadas.join(' ')).toContain('No Remunerativo')
    expect(an.descartadas.join(' ')).toContain('Neto a cobrar')
    expect(a.avisos.join(' ')).toContain('Notas')
  })
  it('calcula los SAC esperados', () => {
    const { por } = calcular(a.tablas)
    expect(por('PEREZ').resultado.sac).toBe(465000)
    expect(por('PEREZ').resultado.mejorMes?.mes).toBe(5)
    expect(por('PEREZ').trabajador.avisos.join(' ')).toContain('fuera del 1° semestre 2027')
    expect(por('GONZALEZ').resultado.sac).toBe(410000)
    expect(por('RODRIGUEZ').resultado.sac).toBe(9166.67)
    expect(por('RODRIGUEZ').resultado.dias).toBe(11)
    expect(por('SOSA').resultado.caso).toBe('No corresponde')
    expect(por('SOSA').resultado.sac).toBe(0)
  })
  it('informa de dónde salió el mejor mes', () => {
    const { por } = calcular(a.tablas)
    const f = por('PEREZ').fuentesMejorMes.join('\n')
    expect(f).toContain('grupal-largo.xlsx (hoja "Pagos", fila')
    expect(f).toContain('1ra quincena mayo 2027')
    expect(por('PEREZ').pasos.join('\n')).toContain('$ 930.000,00 / 2 = $ 465.000,00')
  })
})

describe('grupal-ancho.xlsx (formato ancho, encabezados en fila 4, totales)', async () => {
  const a = await leer('grupal-ancho.xlsx')
  it('lee las dos hojas y detecta formato ancho', () => {
    expect(a.tablas.map((t) => t.hoja)).toEqual(['Quincenas', 'Mensuales'])
    const an = a.tablas[0].analisis!
    expect(an.formato).toBe('ancho')
    expect(an.filaEncabezado).toBe(3)
    expect(an.columnasPeriodo.filter((c) => !c.ignorada)).toHaveLength(12)
    expect(an.columnasPeriodo.every((c) => c.quincena !== null)).toBe(true)
    expect(an.descartadas.join(' ')).toContain('Total')
    expect(a.tablas[0].avisos.join(' ')).toContain('totales')
    expect(a.tablas[1].analisis!.formato).toBe('ancho')
    expect(a.tablas[1].avisos.join(' ')).toContain('totales')
  })
  it('une apellido y nombre, y calcula', () => {
    const { por, rev } = calcular(a.tablas)
    expect(rev.trabajadores).toHaveLength(4)
    expect(por('MARTINEZ LUCIA').resultado.sac).toBe(270000)
    expect(por('MARTINEZ LUCIA').resultado.dias).toBe(108)
    expect(por('FERNANDEZ').resultado.sac).toBe(500000)
    expect(por('FERNANDEZ').trabajador.avisos.join(' ')).toContain('egreso')
    expect(por('DIAZ').resultado.sac).toBe(625000)
    const lopez = por('LOPEZ')
    expect(lopez.trabajador.faltaIngreso).toBe(true)
    expect(lopez.trabajador.avisos.join(' ')).toContain('Montos en 0')
  })
})

describe('sueldos.csv', async () => {
  const a = await leer('sueldos.csv')
  it('lee separador ; y montos/fechas argentinas', () => {
    const an = a.tablas[0].analisis!
    expect(an.formato).toBe('largo')
    const { por } = calcular(a.tablas)
    const g = por('GÓMEZ')
    expect(g.trabajador.ingreso).toEqual(new Date(2027, 1, 1))
    expect(g.resultado.mejorMes?.total).toBe(740000)
    expect(g.resultado.dias).toBe(150)
    expect(g.resultado.sac).toBe(308333.33)
  })
})

describe('recibo-romero-laura.pdf (recibos individuales)', async () => {
  const a = await leer('recibo-romero-laura.pdf')
  it('lee los 3 recibos por etiqueta', () => {
    expect(a.error).toBeUndefined()
    expect(a.tablas).toHaveLength(3)
    expect(a.tablas.every((t) => t.tipo === 'recibo')).toBe(true)
    const r = a.tablas[0].registros[0]
    expect(r.nombre).toBe('ROMERO, LAURA')
    expect(r.cuil).toBe('27-36777888-2')
    expect(r.ingreso).toEqual(new Date(2027, 2, 15))
    expect(r.pagos[0]).toMatchObject({ anio: 2027, mes: 4, quincena: 2, monto: 350000 })
  })
  it('calcula proporcional', () => {
    const { por } = calcular(a.tablas)
    const r = por('ROMERO')
    expect(r.resultado.mejorMes?.total).toBe(900000)
    expect(r.resultado.sac).toBe(270000)
    expect(r.trabajador.avisos.join(' ')).toContain('1ª Q Abril')
  })
})

describe('mezcla de archivos', async () => {
  const todos = await Promise.all(['grupal-largo.xlsx', 'grupal-ancho.xlsx', 'sueldos.csv', 'recibo-romero-laura.pdf'].map(leer))
  const tablas = todos.flatMap((a) => a.tablas)
  it('unifica por CUIL/DNI, detecta pagos repetidos y posibles duplicados', () => {
    const { rev, por } = calcular(tablas)
    // Pérez aparece en el Excel (CUIL) y en el CSV (DNI) → un solo trabajador
    expect(rev.trabajadores.filter((t) => t.nombre.toUpperCase().includes('PEREZ'))).toHaveLength(1)
    const conf = rev.conflictos.find((c) => c.trabajador === 'dni:30111222')!
    expect(conf.mes).toBe(5)
    expect(conf.quincena).toBe(1)
    // No se suma dos veces: sigue dando 465.000
    expect(por('PEREZ').resultado.sac).toBe(465000)
    expect(rev.posiblesDuplicados).toHaveLength(1)
    expect(rev.trabajadores).toHaveLength(11)
  })
  it('las decisiones de la contadora se aplican', () => {
    const { rev } = calcular(tablas)
    const conf = rev.conflictos[0]
    const dup = rev.posiblesDuplicados[0]
    const dec: Decisiones = { ...decisionesIniciales(), eleccionConflicto: { [conf.id]: 'sumar' }, uniones: [[dup.a, dup.b]] }
    const r2 = calcular(tablas, dec)
    expect(r2.rev.trabajadores).toHaveLength(10)
    expect(r2.por('PEREZ').resultado.sac).toBe(690000) // 1.380.000 / 2 sumando el repetido
    // Al unir Gonzalez la 2ª Q de marzo queda repetida
    expect(r2.rev.conflictos.some((c) => c.trabajador.startsWith('dni:28999888'))).toBe(true)
  })
})

describe('casos del lector', () => {
  it('nombres: orden indistinto y parecidos', () => {
    expect(claveNombre('PEREZ JUAN')).toBe(claveNombre('Juan Pérez'))
    expect(claveNombre('Pérez,  Juan')).toBe(claveNombre('JUAN PEREZ'))
    expect(nombresParecidos('Gonzalez Jose', 'González José M.')).toBe(true)
    expect(nombresParecidos('Gonzalez Jose', 'Martinez Lucia')).toBe(false)
  })
  it('encabezados agrupados por celdas combinadas ("Enero" arriba, "1Q"/"2Q" abajo)', () => {
    const grilla = [
      [null, null, 'Enero', null, 'Febrero', null],
      ['Empleado', 'CUIL', '1Q', '2Q', '1Q', '2Q'],
      ['Ana Ruiz', '27-11222333-4', '100.000', '110.000', '120.000', '130.000'],
      ['Total', null, 100000, 110000, 120000, 130000],
    ]
    const an = analizarTabla(grilla, 2027)
    expect(an.formato).toBe('ancho')
    expect(an.columnasPeriodo.map((c) => [c.mes, c.quincena])).toEqual([[1, 1], [1, 2], [2, 1], [2, 2]])
    const { registros } = extraerTabla(grilla, an, 2027, { archivo: 'x', hoja: 'y' })
    expect(registros).toHaveLength(1)
    expect(registros[0].pagos.map((p) => p.monto)).toEqual([100000, 110000, 120000, 130000])
  })
  it('formato largo con nombre combinado verticalmente y columnas Mes + Quincena', () => {
    const grilla = [
      ['Trabajador', 'DNI', 'Mes', 'Quincena', 'Bruto', 'Total'],
      ['Luis Paz', '22333444', 'Enero', '1', '100000', '90000'],
      [null, null, 'Enero', '2', '100000', '90000'],
      ['Subtotal', null, null, null, '200000', null],
    ]
    const an = analizarTabla(grilla, 2027)
    expect(an.formato).toBe('largo')
    expect(an.encabezados[an.mapeo.monto!]).toBe('Bruto')
    const { registros } = extraerTabla(grilla, an, 2027, { archivo: 'x', hoja: 'y' })
    expect(registros).toHaveLength(1)
    expect(registros[0].pagos.map((p) => [p.mes, p.quincena, p.monto])).toEqual([[1, 1, 100000], [1, 2, 100000]])
  })
})
