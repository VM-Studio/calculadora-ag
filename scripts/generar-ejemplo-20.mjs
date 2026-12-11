// Genera un libro de sueldos ficticio de 20 personas (1° semestre 2027), como lo armaría un estudio contable.
// Uso: node scripts/generar-ejemplo-20.mjs [ruta-salida.xlsx]
import ExcelJS from 'exceljs'
import path from 'node:path'
import os from 'node:os'

const salida = process.argv[2] ?? path.join(os.homedir(), 'Downloads', 'Libro de sueldos - 1er semestre 2027 (ficticio).xlsx')

// Pseudoaleatorio con semilla para que el archivo sea siempre igual.
let semilla = 20270101
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648)
const redondear = (n) => Math.round(n * 100) / 100

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio']
const d = (dia, mes, anio) => new Date(Date.UTC(anio, mes - 1, dia))

// [apellido y nombre, CUIL, ingreso, egreso, categoría, básico quincenal]
const personas = [
  ['ACOSTA, MARTÍN EZEQUIEL', '20-31456789-3', d(12, 4, 2016), null, 'Oficial', 520000],
  ['BENÍTEZ, CAROLINA', '27-35678123-4', d(3, 9, 2019), null, 'Administrativa A', 470000],
  ['CABRERA, LUCAS DANIEL', '20-38901234-5', d(1, 2, 2021), null, 'Medio oficial', 410000],
  ['DOMÍNGUEZ, PAULA ANDREA', '27-33219876-0', d(15, 6, 2012), null, 'Encargada', 640000],
  ['ESCOBAR, RAMÓN', '20-26789012-7', d(20, 11, 2009), null, 'Oficial especializado', 590000],
  ['FERREYRA, NATALIA SOLEDAD', '27-37345678-9', d(1, 3, 2023), null, 'Administrativa B', 430000],
  ['GIMÉNEZ, JORGE ALBERTO', '20-29876543-1', d(7, 7, 2014), d(31, 5, 2027), 'Chofer', 500000],
  ['HERRERA, VALENTINA', '27-41234567-2', d(1, 1, 2027), null, 'Ayudante', 360000],
  ['IBARRA, SEBASTIÁN', '20-40123987-6', d(15, 2, 2027), null, 'Medio oficial', 400000],
  ['JUÁREZ, MARÍA BELÉN', '27-36543210-8', d(10, 10, 2020), null, 'Administrativa A', 465000],
  ['LEDESMA, FACUNDO', '20-39012345-0', d(3, 3, 2027), null, 'Ayudante', 355000],
  ['MOLINA, GRACIELA', '27-24567890-3', d(1, 8, 2005), null, 'Jefa de sección', 780000],
  ['NÚÑEZ, DIEGO HERNÁN', '20-34567891-2', d(18, 1, 2018), null, 'Oficial', 515000],
  ['OJEDA, ROMINA', '27-38765432-1', d(20, 4, 2027), null, 'Administrativa B', 425000],
  ['PERALTA, GUSTAVO', '20-27654321-9', d(2, 5, 2011), null, 'Oficial especializado', 600000],
  ['QUIROGA, AGUSTINA', '27-42345678-5', d(10, 6, 2027), null, 'Ayudante', 350000],
  ['RÍOS, MAXIMILIANO', '20-35432109-4', d(25, 9, 2017), null, 'Medio oficial', 420000],
  ['SUÁREZ, LORENA BEATRIZ', '27-30987654-6', d(1, 12, 2013), null, 'Encargada', 650000],
  ['TOLEDO, EMILIANO', '20-37890123-8', d(14, 2, 2022), null, 'Oficial', 505000],
  ['VEGA, SILVINA', '27-32109876-7', d(6, 6, 2015), null, 'Administrativa A', 480000],
]

const wb = new ExcelJS.Workbook()
wb.creator = 'Estudio Contable (ficticio)'
const ws = wb.addWorksheet('Liquidaciones', { views: [{ state: 'frozen', ySplit: 6 }] })

const columnas = [
  ['Legajo', 8], ['Apellido y Nombre', 30], ['CUIL', 16], ['Fecha de Ingreso', 14], ['Fecha de Egreso', 14], ['Categoría', 20],
  ['Período', 26], ['Sueldo Básico', 15], ['Presentismo', 14], ['Antigüedad', 13], ['Horas Extras', 14],
  ['Total Remunerativo', 18], ['No Remunerativo', 16], ['Jubilación 11%', 15], ['Obra Social 3%', 14], ['Ley 19032 3%', 14],
  ['Sindicato 2%', 13], ['Total Descuentos', 16], ['Neto a Cobrar', 16],
]
columnas.forEach(([, ancho], i) => (ws.getColumn(i + 1).width = ancho))

ws.mergeCells(1, 1, 1, columnas.length)
ws.getCell('A1').value = 'METALÚRGICA DEL SUR S.R.L. (FICTICIA) — LIBRO DE SUELDOS Y JORNALES'
ws.getCell('A1').font = { bold: true, size: 14 }
ws.mergeCells(2, 1, 2, columnas.length)
ws.getCell('A2').value = 'CUIT 30-71999888-5 · Av. Industrial 1234, Avellaneda, Buenos Aires · CCT 260/75'
ws.mergeCells(3, 1, 3, columnas.length)
ws.getCell('A3').value = 'Período: 1° semestre 2027 (liquidación quincenal) · Montos en pesos'
ws.getCell('A3').font = { italic: true }

const enc = ws.getRow(6)
columnas.forEach(([t], i) => (enc.getCell(i + 1).value = t))
enc.font = { bold: true, color: { argb: 'FFFFFFFF' } }
enc.alignment = { wrapText: true, vertical: 'middle' }
enc.height = 32
enc.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } }))

const MONEDA = '"$" #,##0.00'
let fila = 7
const control = new Map()

for (let mes = 1; mes <= 6; mes++) {
  const subt = Array(columnas.length).fill(0)
  for (const q of [1, 2]) {
    const inicioQ = d(q === 1 ? 1 : 16, mes, 2027)
    const finQ = q === 1 ? d(15, mes, 2027) : d(new Date(Date.UTC(2027, mes, 0)).getUTCDate(), mes, 2027)
    personas.forEach(([nombre, cuil, ingreso, egreso, cat, basicoBase], i) => {
      if (ingreso > finQ) return
      if (egreso && egreso < inicioQ) return
      // Aumento paritario de 8% desde abril
      let basico = basicoBase * (mes >= 4 ? 1.08 : 1)
      // Quincena de ingreso: proporcional a los días trabajados
      if (ingreso > inicioQ) {
        const dias = (finQ - ingreso) / 86400000 + 1
        const diasQ = (finQ - inicioQ) / 86400000 + 1
        basico = (basico * dias) / diasQ
      }
      basico = redondear(basico)
      const presentismo = azar() < 0.12 ? 0 : redondear(basico * 0.0833)
      const anios = Math.max(0, 2027 - ingreso.getUTCFullYear() - 1)
      const antig = redondear(basico * 0.01 * anios)
      const extras = azar() < 0.35 ? redondear(basico * (0.04 + azar() * 0.12)) : 0
      const rem = redondear(basico + presentismo + antig + extras)
      const noRem = 30000
      const jub = redondear(rem * 0.11), os = redondear(rem * 0.03), ley = redondear(rem * 0.03), sind = redondear(rem * 0.02)
      const desc = redondear(jub + os + ley + sind)
      const neto = redondear(rem + noRem - desc)
      const periodo = `${q}° Quincena ${MESES[mes - 1]} 2027`
      const valores = [100 + i + 1, nombre, cuil, ingreso, egreso, cat, periodo, basico, presentismo, antig, extras, rem, noRem, jub, os, ley, sind, desc, neto]
      const r = ws.getRow(fila++)
      valores.forEach((v, c) => (r.getCell(c + 1).value = v))
      for (let c = 8; c <= 19; c++) {
        r.getCell(c).numFmt = MONEDA
        subt[c - 1] += valores[c - 1]
      }
      r.getCell(4).numFmt = 'dd/mm/yyyy'
      r.getCell(5).numFmt = 'dd/mm/yyyy'
      const k = `${nombre}|${mes}`
      control.set(k, (control.get(k) ?? 0) + rem)
    })
  }
  const r = ws.getRow(fila++)
  r.getCell(1).value = `Subtotal ${MESES[mes - 1]} 2027`
  for (let c = 8; c <= 19; c++) {
    r.getCell(c).value = redondear(subt[c - 1])
    r.getCell(c).numFmt = MONEDA
  }
  r.font = { bold: true }
  r.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } }))
  fila++ // fila vacía entre meses
}

// Hoja de resumen (no es una tabla de pagos: la calculadora debe ignorarla)
const res = wb.addWorksheet('Resumen')
res.getColumn(1).width = 22
res.getColumn(2).width = 22
res.addRow(['Resumen de cargas sociales — 1° semestre 2027']).font = { bold: true }
res.addRow([])
res.addRow(['Mes', 'Masa salarial remunerativa']).font = { bold: true }
for (let mes = 1; mes <= 6; mes++) {
  let total = 0
  for (const [k, v] of control) if (k.endsWith(`|${mes}`)) total += v
  const r = res.addRow([`${MESES[mes - 1]} 2027`, redondear(total)])
  r.getCell(2).numFmt = MONEDA
}

await wb.xlsx.writeFile(salida)

// Control: SAC esperado por persona según la regla (para comparar con la app)
const finSem = d(30, 6, 2027)
let totalSAC = 0
console.log('Archivo:', salida)
for (const [nombre, , ingreso] of personas) {
  let mejor = 0, mejorMes = 0
  for (let mes = 1; mes <= 6; mes++) {
    const v = redondear(control.get(`${nombre}|${mes}`) ?? 0)
    if (v > mejor) { mejor = v; mejorMes = mes }
  }
  let sac, caso, dias = 181
  if (ingreso <= d(1, 1, 2027)) { sac = mejor / 2; caso = 'completo' }
  else { dias = (finSem - ingreso) / 86400000 + 1; sac = (mejor * dias) / 360; caso = 'proporcional' }
  sac = Number(Math.round(Number(Number(sac.toPrecision(12)) + "e2")) + "e-2")
  totalSAC += sac
  console.log(`${nombre.padEnd(28)} ${MESES[mejorMes - 1].padEnd(8)} ${mejor.toFixed(2).padStart(13)}  ${caso.padEnd(12)} ${String(dias).padStart(3)}  ${sac.toFixed(2).padStart(12)}`)
}
console.log('TOTAL SAC', totalSAC.toFixed(2))
