export type Celda = string | number | Date | null
export type Grilla = Celda[][]

export interface Origen {
  archivo: string
  hoja: string
  /** Fila (1 = primera fila de la hoja) o página del PDF */
  fila?: number
  pagina?: number
}

export interface PagoLeido {
  anio: number
  mes: number
  quincena: 1 | 2 | null
  monto: number
  quincenaInferida?: boolean
  anioSupuesto?: boolean
  textoPeriodo: string
  origen: Origen
}

export interface Registro {
  nombre: string
  cuil: string
  ingreso: Date | null
  egreso: Date | null
  pagos: PagoLeido[]
  origen: Origen
}

export type CampoMapeo = 'nombre' | 'nombre2' | 'cuil' | 'ingreso' | 'egreso' | 'periodo' | 'quincena' | 'monto'

export const ETIQUETA_CAMPO: Record<CampoMapeo, string> = {
  nombre: 'Nombre / Apellido y nombre',
  nombre2: 'Nombre (si viene separado del apellido)',
  cuil: 'CUIL / DNI / Legajo',
  ingreso: 'Fecha de ingreso',
  egreso: 'Fecha de egreso / baja',
  periodo: 'Período / Quincena / Fecha',
  quincena: 'N° de quincena (columna aparte)',
  monto: 'Monto',
}

export type Mapeo = Record<CampoMapeo, number | null>

export interface ColumnaPeriodo {
  col: number
  etiqueta: string
  anio: number
  mes: number
  quincena: 1 | 2 | null
  ignorada?: string
}

export type Formato = 'largo' | 'ancho' | 'desconocido'

export interface AnalisisTabla {
  filaEncabezado: number
  encabezados: string[]
  formato: Formato
  mapeo: Mapeo
  confianza: Partial<Record<CampoMapeo, 'alta' | 'baja'>>
  columnasPeriodo: ColumnaPeriodo[]
  /** Columnas descartadas a propósito (no remunerativos, montos alternativos, etc.) */
  descartadas: string[]
}

export interface TablaLeida {
  id: string
  archivo: string
  hoja: string
  tipo: 'tabla' | 'recibo'
  grilla: Grilla
  analisis: AnalisisTabla | null
  /** Para recibos: qué etiqueta se usó para cada dato */
  camposRecibo?: Record<string, string>
  registros: Registro[]
  avisos: string[]
}

export interface ArchivoLeido {
  nombre: string
  tablas: TablaLeida[]
  avisos: string[]
  error?: string
}

export type Progreso = (info: { etapa: string; porcentaje: number }) => void
