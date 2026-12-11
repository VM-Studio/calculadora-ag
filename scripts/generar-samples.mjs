// Genera los archivos de ejemplo en /samples: node scripts/generar-samples.mjs
import * as XLSX from 'xlsx'
import PDFDocument from 'pdfkit'
import fs from 'node:fs'
import path from 'node:path'

XLSX.set_fs(fs)
const DIR = path.resolve(import.meta.dirname, '..', 'samples')
fs.mkdirSync(DIR, { recursive: true })

const serial = (d, m, a) => (Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000
const FECHA = Symbol('fecha')
const fecha = (d, m, a) => ({ [FECHA]: true, v: serial(d, m, a) })

/** aoa con celdas de fecha reales (número + formato dd/mm/yyyy) y montos con formato. */
function hoja(aoa, { merges = [], formatoMonto = [] } = {}) {
  const limpio = aoa.map((f) => f.map((c) => (c && c[FECHA] ? c.v : c)))
  const ws = XLSX.utils.aoa_to_sheet(limpio)
  aoa.forEach((f, r) =>
    f.forEach((c, col) => {
      const ref = XLSX.utils.encode_cell({ r, c: col })
      if (c && c[FECHA]) ws[ref] = { t: 'n', v: c.v, z: 'dd/mm/yyyy' }
      else if (typeof c === 'number' && formatoMonto.includes(col)) ws[ref].z = '#,##0.00'
    }),
  )
  ws['!merges'] = merges
  return ws
}

// ---------- 1) Excel grupal formato LARGO ----------
{
  const enc = ['Apellido y Nombre', 'CUIL', 'Fecha de ingreso', 'Quincena', 'Total Remunerativo', 'No Remunerativo', 'Neto a cobrar']
  const filas = []
  const add = (nombre, cuil, ingreso, periodo, rem) => filas.push([nombre, cuil, ingreso, periodo, rem, 25000, Math.round(rem * 0.83 + 25000)])
  const textos = (m, q) => {
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio']
    const mm = String(m).padStart(2, '0')
    // Variedad de formatos de período
    if (m === 1) return `${q === 1 ? '1ra' : '2da'} quincena ${meses[m - 1]} 2027`
    if (m === 2) return `${q}Q ${mm}/2027`
    if (m === 3) return q === 1 ? `01/${mm}/2027 - 15/${mm}/2027` : `16/${mm}/2027 - 31/${mm}/2027`
    return `${q === 1 ? '1ra' : '2da'} quincena ${meses[m - 1]} 2027`
  }
  // Pérez: ingresó 10/03/2025 → semestre completo; mejor mes mayo 450.000 + 480.000
  add('PEREZ, JUAN', '20-30111222-3', fecha(10, 3, 2025), '2da quincena diciembre 2026', 380000) // fuera del semestre
  for (let m = 1; m <= 6; m++) for (const q of [1, 2]) {
    const monto = m === 5 ? (q === 1 ? 450000 : 480000) : m === 4 && q === 1 ? 450000 : 400000
    add('PEREZ, JUAN', '20-30111222-3', fecha(10, 3, 2025), textos(m, q), monto)
  }
  // González: ingresó 01/01/2027; mejor mes marzo 820.000
  for (let m = 1; m <= 6; m++) for (const q of [1, 2]) {
    add('GONZALEZ, JOSE', '20-28999888-1', fecha(1, 1, 2027), textos(m, q), m === 3 ? (q === 1 ? 400000 : 420000) : 400000)
  }
  // Rodríguez: ingresó 20/06/2027, una sola quincena
  add('RODRIGUEZ, ANA', '27-35123456-8', fecha(20, 6, 2027), textos(6, 2), 300000)
  // Sosa: ingresa 05/07/2027 → no corresponde (su único pago es de julio)
  add('SOSA, PEDRO', '20-40111333-5', fecha(5, 7, 2027), '1ra quincena julio 2027', 200000)

  const aoa = [['LIQUIDACIÓN DE HABERES - EMPRESA EJEMPLO S.A.'], [], enc, ...filas]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, hoja(aoa, { merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }], formatoMonto: [4, 5, 6] }), 'Pagos')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Notas'], ['Planilla de ejemplo generada para la Calculadora de Aguinaldos.']]), 'Notas')
  XLSX.writeFile(wb, path.join(DIR, 'grupal-largo.xlsx'))
}

// ---------- 2) Excel grupal formato ANCHO (encabezados en fila 4, fila de totales) ----------
{
  const encQ = ['1Q Ene', '2Q Ene', 'Feb 1ra', 'Feb 2da', 'Quincena 1 Marzo', 'Quincena 2 Marzo', '1Q Abr', '2Q Abr', '1Q May', '2Q May', '1Q Jun', '2Q Jun']
  const enc = ['Legajo', 'Apellido', 'Nombre', 'CUIL', 'Fecha alta', 'Fecha egreso', ...encQ, 'Total']
  const conTotal = (f) => [...f, f.slice(6).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0)]
  const filas = [
    // Martínez: alta 15/03/2027 (texto); mejor mes mayo 900.000 → proporcional 108 días
    conTotal([101, 'MARTINEZ', 'LUCIA', '27-33444555-6', '15/03/2027', null, null, null, null, null, null, 300000, 400000, 400000, 450000, 450000, 420000, 420000]),
    // Fernández: con fecha de egreso → aviso; mejor mes 1.000.000
    conTotal([102, 'FERNANDEZ', 'CARLOS', '20-25666777-0', fecha(1, 6, 2020), fecha(31, 5, 2027), 480000, 480000, 490000, 490000, 500000, 500000, 500000, 500000, 480000, 480000, null, null]),
    // López: sin CUIL ni fecha de alta → hay que completarla en la revisión
    conTotal([103, 'LOPEZ', 'MARIA', null, null, null, 300000, 300000, 300000, 300000, 300000, 300000, 310000, 310000, 300000, 300000, 300000, 0]),
  ]
  const totales = ['TOTALES', null, null, null, null, null]
  for (let c = 6; c < enc.length; c++) totales.push(filas.reduce((s, f) => s + (typeof f[c] === 'number' ? f[c] : 0), 0))
  const aoa = [['PLANILLA DE SUELDOS POR QUINCENA'], ['Empresa Ejemplo S.A. - 1° semestre 2027'], [], enc, ...filas, [], totales]
  const ws1 = hoja(aoa, { merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } }], formatoMonto: Array.from({ length: 13 }, (_, i) => i + 6) })

  // Segunda hoja: montos mensuales, encabezados en fila 2
  const aoa2 = [
    ['Personal mensualizado'],
    ['Apellido y nombre', 'DNI', 'Ingreso', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio'],
    ['DIAZ ROBERTO', 31222333, fecha(3, 8, 2018), 1100000, 1100000, 1100000, 1100000, 1100000, 1250000],
    ['Subtotal', null, null, 1100000, 1100000, 1100000, 1100000, 1100000, 1250000],
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws1, 'Quincenas')
  XLSX.utils.book_append_sheet(wb, hoja(aoa2, { formatoMonto: [3, 4, 5, 6, 7, 8] }), 'Mensuales')
  XLSX.writeFile(wb, path.join(DIR, 'grupal-ancho.xlsx'))
}

// ---------- 3) CSV (separador ;, montos y fechas en formato argentino) ----------
{
  const filas = [['Empleado', 'DNI', 'Ingreso', 'Período', 'Importe']]
  const meses = ['febrero', 'marzo', 'abril', 'mayo', 'junio']
  // Gómez: ingresó 01/02/2027, mejor mes junio 740.000 → 150 días
  meses.forEach((m, i) => {
    filas.push(['Gómez, Sofía', '38.555.666', '01-02-27', `1ra quincena ${m} 2027`, i === 4 ? '$ 360.000,00' : '$ 350.000,00'])
    filas.push(['Gómez, Sofía', '38.555.666', '01-02-27', `2da quincena ${m} 2027`, i === 4 ? '$ 380.000,00' : '$ 350.000,00'])
  })
  // Pago repetido: Pérez (mismo DNI que el CUIL del Excel largo), 1ra quincena de mayo ya está en grupal-largo.xlsx
  filas.push(['Perez Juan', '30111222', '10/03/2025', '1Q 05/2027', '450.000'])
  // Posible duplicado: sin DNI y nombre parecido a "GONZALEZ, JOSE"
  filas.push(['González José M.', '', '01/01/2027', '2da quincena marzo 2027', '420000'])
  const csv = filas.map((f) => f.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';')).join('\r\n')
  fs.writeFileSync(path.join(DIR, 'sueldos.csv'), csv, 'utf8')
}

// ---------- 4) PDF de recibos individuales (3 páginas, una por quincena) ----------
await new Promise((resolve) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: false, info: { Title: 'Recibos de haberes - Romero Laura' } })
  const out = fs.createWriteStream(path.join(DIR, 'recibo-romero-laura.pdf'))
  doc.pipe(out)
  const money = (n) => '$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const recibos = [
    { periodo: '2da quincena abril 2027', pago: '30/04/2027', rem: 350000 },
    { periodo: '1ra quincena mayo 2027', pago: '15/05/2027', rem: 400000 },
    { periodo: '2da quincena mayo 2027', pago: '31/05/2027', rem: 500000 },
  ]
  for (const r of recibos) {
    doc.addPage()
    doc.font('Helvetica-Bold').fontSize(16).text('RECIBO DE HABERES', 40, 40)
    doc.font('Helvetica').fontSize(10)
    doc.text('Empleador: EMPRESA EJEMPLO S.A.', 40, 70)
    doc.text('CUIT: 30-71234567-8', 360, 70)
    doc.text('Domicilio: Av. Siempreviva 742, CABA', 40, 85)
    doc.moveTo(40, 105).lineTo(555, 105).stroke()
    doc.font('Helvetica-Bold').text('Apellido y Nombre:', 40, 120)
    doc.font('Helvetica').text('ROMERO, LAURA', 160, 120)
    doc.font('Helvetica-Bold').text('CUIL:', 360, 120)
    doc.font('Helvetica').text('27-36777888-2', 400, 120)
    doc.font('Helvetica-Bold').text('Fecha de ingreso:', 40, 140)
    doc.font('Helvetica').text('15/03/2027', 160, 140)
    doc.font('Helvetica-Bold').text('Categoría:', 360, 140)
    doc.font('Helvetica').text('Operaria', 430, 140)
    doc.font('Helvetica-Bold').text('Período:', 40, 160)
    doc.font('Helvetica').text(r.periodo, 160, 160)
    doc.font('Helvetica-Bold').text('Fecha de pago:', 360, 160)
    doc.font('Helvetica').text(r.pago, 450, 160)
    doc.moveTo(40, 180).lineTo(555, 180).stroke()
    const cols = [40, 230, 300, 390, 480]
    doc.font('Helvetica-Bold')
    ;['Concepto', 'Unidades', 'Remunerativo', 'No remunerativo', 'Descuentos'].forEach((t, i) => doc.text(t, cols[i], 190))
    doc.font('Helvetica')
    const basico = r.rem - 50000
    const conceptos = [
      ['Sueldo básico', '15', money(basico), '', ''],
      ['Presentismo', '', money(50000), '', ''],
      ['Suma no remunerativa', '', '', money(25000), ''],
      ['Jubilación 11%', '', '', '', money(r.rem * 0.11)],
      ['Obra social 3%', '', '', '', money(r.rem * 0.03)],
      ['Ley 19032 3%', '', '', '', money(r.rem * 0.03)],
    ]
    conceptos.forEach((f, j) => f.forEach((t, i) => t && doc.text(t, cols[i], 210 + j * 16)))
    doc.moveTo(40, 320).lineTo(555, 320).stroke()
    doc.font('Helvetica-Bold')
    doc.text('Total remunerativo:', 40, 330)
    doc.text(money(r.rem), 200, 330)
    doc.text('Total no remunerativo:', 40, 348)
    doc.text(money(25000), 200, 348)
    doc.text('Total descuentos:', 40, 366)
    doc.text(money(r.rem * 0.17), 200, 366)
    doc.text('Neto a cobrar:', 40, 390)
    doc.text(money(r.rem * 0.83 + 25000), 200, 390)
    doc.font('Helvetica').fontSize(9).text('Recibí conforme el importe neto de la presente liquidación.', 40, 440)
    doc.text('Firma del empleado: ____________________', 330, 480)
  }
  doc.end()
  out.on('finish', resolve)
})

console.log('Archivos generados en', DIR, fs.readdirSync(DIR))
