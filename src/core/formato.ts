// Formatos argentinos: montos "$ 1.234.567,89" y fechas DD/MM/AAAA.

export const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

/** Formatea con separador de miles "." y decimal "," sin depender del ICU del entorno. */
export function formatNumero(n: number, decimales = 2): string {
  const negativo = n < 0
  const fijo = Math.abs(n).toFixed(decimales)
  const [entero, dec] = fijo.split('.')
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return (negativo ? '-' : '') + conMiles + (dec ? ',' + dec : '')
}

export function formatMoneda(n: number): string {
  const s = formatNumero(n, 2)
  return s.startsWith('-') ? '-$ ' + s.slice(1) : '$ ' + s
}

export function formatFecha(d: Date | null | undefined): string {
  if (!d) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

export function nombreMes(mes: number, anio?: number): string {
  return MESES[mes - 1] + (anio ? ' ' + anio : '')
}
