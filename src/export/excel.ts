// Exportación a Excel con ExcelJS: hoja Resumen + hoja Detalle por trabajador.
import { formatFecha, nombreMes } from '../core/formato'
import { nombreSemestre, type Semestre } from '../core/sac'
import type { ResultadoTrabajador } from '../app/modelo'

const MONEDA = '"$" #,##0.00;-"$" #,##0.00'

function fechaExcel(d: Date | 'antes-del-semestre' | null): Date | string {
  if (!d) return ''
  if (d === 'antes-del-semestre') return 'Antes del semestre'
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
}

export async function exportarExcel(resultados: ResultadoTrabajador[], s: Semestre): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Calculadora de Aguinaldos'

  const res = wb.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 3 }] })
  res.addRow([`Aguinaldos (SAC) — ${nombreSemestre(s)}`]).font = { bold: true, size: 14 }
  res.addRow([`Generado el ${formatFecha(new Date())}`])
  const enc = res.addRow(['Trabajador', 'CUIL', 'Fecha de ingreso', 'Mejor mes', 'Monto del mejor mes', 'Caso', 'Días', 'SAC'])
  enc.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  enc.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }))
  for (const r of resultados) {
    const mm = r.resultado.mejorMes
    res.addRow([
      r.trabajador.nombre,
      r.trabajador.cuil,
      fechaExcel(r.trabajador.ingreso),
      mm ? nombreMes(mm.mes, mm.anio) : '—',
      mm?.total ?? 0,
      r.resultado.caso,
      r.resultado.dias,
      r.resultado.sac,
    ])
  }
  const total = res.addRow(['TOTAL A PAGAR', '', '', '', '', '', '', resultados.reduce((x, r) => x + r.resultado.sac, 0)])
  total.font = { bold: true }
  res.getColumn(1).width = 34
  res.getColumn(2).width = 16
  res.getColumn(3).width = 18
  res.getColumn(3).numFmt = 'dd/mm/yyyy'
  res.getColumn(4).width = 16
  res.getColumn(5).width = 20
  res.getColumn(5).numFmt = MONEDA
  res.getColumn(6).width = 18
  res.getColumn(7).width = 8
  res.getColumn(8).width = 18
  res.getColumn(8).numFmt = MONEDA

  const det = wb.addWorksheet('Detalle')
  det.getColumn(1).width = 24
  for (const c of [2, 3, 4, 5]) {
    det.getColumn(c).width = 18
    det.getColumn(c).numFmt = MONEDA
  }
  det.getColumn(6).width = 14
  for (const r of resultados) {
    const t = r.trabajador
    const titulo = det.addRow([`${t.nombre}${t.cuil ? ` — CUIL ${t.cuil}` : ''}`])
    titulo.font = { bold: true, size: 12 }
    det.addRow([
      `Ingreso: ${t.ingreso === 'antes-del-semestre' ? 'antes del semestre' : formatFecha(t.ingreso as Date)} · Caso: ${r.resultado.caso} · Días: ${r.resultado.dias}`,
    ])
    const h = det.addRow(['Mes', '1ª quincena', '2ª quincena', 'Mensual', 'Total del mes', ''])
    h.font = { bold: true }
    h.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }))
    for (const m of t.meses) {
      const total = (m.q1.monto ?? 0) + (m.q2.monto ?? 0) + (m.m.monto ?? 0)
      const esMejor = r.resultado.mejorMes?.mes === m.mes && r.resultado.mejorMes?.anio === m.anio
      const fila = det.addRow([nombreMes(m.mes, m.anio), m.q1.monto ?? '', m.q2.monto ?? '', m.m.monto ?? '', total, esMejor ? '← MEJOR MES' : ''])
      if (esMejor) {
        fila.font = { bold: true }
        fila.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFBF1' } }))
      }
    }
    const sac = det.addRow(['SAC', '', '', '', r.resultado.sac])
    sac.font = { bold: true }
    det.addRow(['Cálculo paso a paso:']).font = { italic: true }
    for (const p of r.pasos) det.addRow([p])
    if (r.fuentesMejorMes.length) {
      det.addRow(['De dónde salió el mejor mes:']).font = { italic: true }
      for (const f of r.fuentesMejorMes) det.addRow([f])
    }
    if (t.avisos.length) {
      det.addRow(['Avisos:']).font = { italic: true }
      for (const a of t.avisos) det.addRow([a])
    }
    det.addRow([`Archivos: ${t.archivos.join(', ')}`])
    det.addRow([])
  }

  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `aguinaldos-${s.numero}-semestre-${s.anio}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
