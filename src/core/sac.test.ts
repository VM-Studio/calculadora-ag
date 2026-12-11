import { describe, expect, it } from 'vitest'
import { agruparPorMes, calcularSAC, diasTrabajados, mejorMes, redondear2, type PagoSAC, type Semestre } from './sac'
import { formatFecha, formatMoneda } from './formato'
import { parseFecha, parseMonto, parsePeriodo } from './parse'

const S1_2027: Semestre = { numero: 1, anio: 2027 }
const f = (d: number, m: number, a: number) => new Date(a, m - 1, d)
const q = (mes: number, quincena: 1 | 2 | null, monto: number, anio = 2027): PagoSAC => ({ anio, mes, quincena, monto })

describe('calcularSAC – casos obligatorios', () => {
  it('Ingreso 10/03/2025, mejor mes mayo = 450.000 + 480.000 = 930.000 → 465.000,00', () => {
    const pagos = [q(1, 1, 400000), q(1, 2, 400000), q(4, 1, 450000), q(4, 2, 400000), q(5, 1, 450000), q(5, 2, 480000)]
    const r = calcularSAC({ pagos, ingreso: f(10, 3, 2025), semestre: S1_2027 })
    expect(r.mejorMes?.mes).toBe(5)
    expect(r.mejorMes?.total).toBe(930000)
    expect(r.caso).toBe('Semestre completo')
    expect(r.sac).toBe(465000)
    expect(formatMoneda(r.sac)).toBe('$ 465.000,00')
    expect(r.detalle).toContain('Mayo 2027 = $ 930.000,00 (Q1 $ 450.000,00 + Q2 $ 480.000,00)')
    expect(r.detalle).toContain('$ 930.000,00 / 2 = $ 465.000,00')
  })

  it('Ingreso 01/01/2027, mejor mes 820.000 → 410.000,00', () => {
    const r = calcularSAC({ pagos: [q(2, 1, 400000), q(2, 2, 420000), q(3, 1, 400000)], ingreso: f(1, 1, 2027), semestre: S1_2027 })
    expect(r.caso).toBe('Semestre completo')
    expect(r.sac).toBe(410000)
  })

  it('Ingreso 15/03/2027, mejor mes 900.000 → 108 días → 270.000,00', () => {
    const r = calcularSAC({ pagos: [q(3, 2, 300000), q(4, 1, 400000), q(5, 1, 450000), q(5, 2, 450000)], ingreso: f(15, 3, 2027), semestre: S1_2027 })
    expect(diasTrabajados(f(15, 3, 2027), S1_2027)).toBe(108)
    expect(r.dias).toBe(108)
    expect(r.caso).toBe('Proporcional')
    expect(r.sac).toBe(270000)
    expect(r.detalle).toContain('/ 360 × 108 = $ 270.000,00')
  })

  it('Ingreso 20/06/2027, una sola quincena de 300.000 → 11 días → 9.166,67', () => {
    const r = calcularSAC({ pagos: [q(6, 2, 300000)], ingreso: f(20, 6, 2027), semestre: S1_2027 })
    expect(r.dias).toBe(11)
    expect(r.sac).toBe(9166.67)
    expect(formatMoneda(r.sac)).toBe('$ 9.166,67')
  })

  it('Ingreso 05/07/2027 en el 1° semestre 2027 → 0, No corresponde', () => {
    const r = calcularSAC({ pagos: [q(6, 2, 300000)], ingreso: f(5, 7, 2027), semestre: S1_2027 })
    expect(r.sac).toBe(0)
    expect(r.caso).toBe('No corresponde')
    expect(r.dias).toBe(0)
  })

  it('Un mes con una sola quincena puede ser el mejor mes', () => {
    const pagos = [q(1, 1, 300000), q(1, 2, 300000), q(2, 1, 700000)]
    const meses = agruparPorMes(pagos)
    const mejor = mejorMes(meses)
    expect(mejor?.mes).toBe(2)
    expect(mejor?.q2).toBeNull()
    expect(mejor?.total).toBe(700000)
    const r = calcularSAC({ pagos, ingreso: 'antes-del-semestre', semestre: S1_2027 })
    expect(r.sac).toBe(350000)
  })
})

describe('calcularSAC – otros', () => {
  it('2° semestre usa 1/7 a 31/12', () => {
    const S2: Semestre = { numero: 2, anio: 2027 }
    expect(diasTrabajados(f(1, 7, 2027), S2)).toBe(184)
    expect(diasTrabajados(f(1, 12, 2027), S2)).toBe(31)
    const r = calcularSAC({ pagos: [q(12, 1, 360000)], ingreso: f(1, 12, 2027), semestre: S2 })
    expect(r.sac).toBe(31000)
    expect(calcularSAC({ pagos: [], ingreso: f(1, 1, 2028), semestre: S2 }).caso).toBe('No corresponde')
  })

  it('ignora pagos fuera del semestre y los cuenta', () => {
    const r = calcularSAC({ pagos: [q(12, 2, 999999, 2026), q(7, 1, 999999), q(3, 1, 100000)], ingreso: 'antes-del-semestre', semestre: S1_2027 })
    expect(r.pagosFueraDelSemestre).toBe(2)
    expect(r.sac).toBe(50000)
  })

  it('ingreso el 30/06 → 1 día; sin pagos → 0', () => {
    expect(diasTrabajados(f(30, 6, 2027), S1_2027)).toBe(1)
    expect(calcularSAC({ pagos: [], ingreso: 'antes-del-semestre', semestre: S1_2027 }).sac).toBe(0)
  })

  it('redondea sólo al final', () => {
    expect(redondear2(1.005)).toBe(1.01)
    expect(redondear2(9166.666666)).toBe(9166.67)
    // Suma de quincenas con centavos: 604.563,285 debe redondear a ,29 aunque la suma binaria dé ,2849999…
    const meses = agruparPorMes([q(5, 1, 604563.28), q(5, 2, 604563.29)])
    expect(meses[0].total).toBe(1209126.57)
    expect(calcularSAC({ pagos: [q(5, 1, 604563.28), q(5, 2, 604563.29)], ingreso: 'antes-del-semestre', semestre: S1_2027 }).sac).toBe(604563.29)
    // 100.000 / 360 × 7 = 1944.444… → 1944.44
    expect(calcularSAC({ pagos: [q(6, 1, 100000)], ingreso: f(24, 6, 2027), semestre: S1_2027 }).sac).toBe(1944.44)
  })
})

describe('parseMonto', () => {
  it.each([
    ['$ 1.234.567,89', 1234567.89],
    ['1234567,89', 1234567.89],
    ['1.234.567', 1234567],
    ['$1.234', 1234],
    ['450.000,00', 450000],
    ['-1.500,50', -1500.5],
    ['(1.500,50)', -1500.5],
    ['1234.56', 1234.56],
    ['1,234,567.89', 1234567.89],
    ['  930000 ', 930000],
    ['$ 0,00', 0],
  ])('%s → %d', (txt, esperado) => {
    expect(parseMonto(txt)).toBe(esperado)
  })
  it('números nativos de Excel', () => {
    expect(parseMonto(1234567.89)).toBe(1234567.89)
    expect(parseMonto(450000)).toBe(450000)
  })
  it('textos no numéricos → null', () => {
    expect(parseMonto('Total')).toBeNull()
    expect(parseMonto('')).toBeNull()
    expect(parseMonto(null)).toBeNull()
  })
})

describe('parseFecha', () => {
  it.each(['15/03/2027', '15-03-27', '2027-03-15', '15.03.2027', '15/3/2027', '2027-03-15T00:00:00'])('%s', (txt) => {
    expect(formatFecha(parseFecha(txt))).toBe('15/03/2027')
  })
  it('serial de Excel', () => {
    // 46461 = 15/03/2027 en Excel
    expect(formatFecha(parseFecha(46461))).toBe('15/03/2027')
    expect(formatFecha(parseFecha(46388))).toBe('01/01/2027')
  })
  it('fechas inválidas', () => {
    expect(parseFecha('31/02/2027')).toBeNull()
    expect(parseFecha('hola')).toBeNull()
    expect(parseFecha(12)).toBeNull()
  })
})

describe('parsePeriodo', () => {
  it.each([
    ['1ra quincena enero 2027', 2027, 1, 1],
    ['2da quincena de enero 2027', 2027, 1, 2],
    ['1Q 01/2027', 2027, 1, 1],
    ['2Q 03/2027', 2027, 3, 2],
    ['01/01/2027 - 15/01/2027', 2027, 1, 1],
    ['16/01/2027 - 31/01/2027', 2027, 1, 2],
    ['Ene-27', 2027, 1, null],
    ['Quincena 1 Enero', 2027, 1, 1],
    ['Ene 1ra', 2027, 1, 1],
    ['1Q Ene', 2027, 1, 1],
    ['Mayo 2° quincena', 2027, 5, 2],
    ['Enero', 2027, 1, null],
    ['01/2027', 2027, 1, null],
    ['2027-06', 2027, 6, null],
    ['Segunda quincena de junio de 2027', 2027, 6, 2],
    ['Q2 Feb 2027', 2027, 2, 2],
  ])('%s', (txt, anio, mes, quincena) => {
    const p = parsePeriodo(txt, 2027)
    expect(p).not.toBeNull()
    expect([p!.anio, p!.mes, p!.quincena]).toEqual([anio, mes, quincena])
  })
  it('fecha concreta → mes de esa fecha', () => {
    expect(parsePeriodo('15/05/2027')).toMatchObject({ anio: 2027, mes: 5, quincena: 1 })
    expect(parsePeriodo('31/05/2027')).toMatchObject({ anio: 2027, mes: 5, quincena: 2 })
    expect(parsePeriodo(46461)).toMatchObject({ anio: 2027, mes: 3 })
  })
  it('textos que no son períodos', () => {
    expect(parsePeriodo('Fecha de ingreso', 2027)).toBeNull()
    expect(parsePeriodo('Total', 2027)).toBeNull()
    expect(parsePeriodo('Nombre', 2027)).toBeNull()
  })
})
