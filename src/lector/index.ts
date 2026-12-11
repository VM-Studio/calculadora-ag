// Punto de entrada del lector: decide cómo leer cada archivo según su tipo.
import { analizarTabla, extraerTabla } from './tabla'
import { leerCSV, leerPlanilla } from './planilla'
import { agruparFilas, procesarPaginas, type ItemTexto } from './pdfTexto'
import { itemsDePdf, type OCRDePagina, type PdfjsLib } from './pdf'
import type { ArchivoLeido, Grilla, Progreso, TablaLeida } from './tipos'

export interface OpcionesLectura {
  anio: number
  cargarPdfjs?: () => Promise<PdfjsLib>
  ocrPagina?: OCRDePagina
  ocrImagen?: (imagen: Blob, onProgreso: (p: number) => void) => Promise<ItemTexto[]>
  onProgreso?: Progreso
}

export const EXTENSIONES_ACEPTADAS = ['.xlsx', '.xlsm', '.xls', '.ods', '.csv', '.txt', '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff']

export function extension(nombre: string): string {
  const i = nombre.lastIndexOf('.')
  return i >= 0 ? nombre.slice(i).toLowerCase() : ''
}

export function procesarGrilla(grilla: Grilla, archivo: string, hoja: string, anio: number): TablaLeida {
  const analisis = analizarTabla(grilla, anio)
  const { registros, avisos } = extraerTabla(grilla, analisis, anio, { archivo, hoja })
  return { id: `${archivo}#${hoja}`, archivo, hoja, tipo: 'tabla', grilla, analisis, registros, avisos }
}

export async function leerArchivo(nombre: string, datos: ArrayBuffer | Uint8Array, op: OpcionesLectura): Promise<ArchivoLeido> {
  const ext = extension(nombre)
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos)
  const res: ArchivoLeido = { nombre, tablas: [], avisos: [] }
  try {
    if (ext === '.csv' || ext === '.txt') {
      for (const h of leerCSV(bytes)) res.tablas.push(procesarGrilla(h.grilla, nombre, h.nombre, op.anio))
    } else if (['.xlsx', '.xlsm', '.xls', '.ods'].includes(ext)) {
      const hojas = leerPlanilla(bytes)
      for (const h of hojas) {
        if (h.grilla.length === 0) continue
        const t = procesarGrilla(h.grilla, nombre, h.nombre, op.anio)
        // Hojas sin tabla de pagos (carátulas, notas) se informan pero no son error.
        if (t.analisis?.formato === 'desconocido') {
          if (hojas.length > 1) res.avisos.push(`La hoja "${h.nombre}" no tiene una tabla de pagos reconocible; se ignoró.`)
          else res.tablas.push(t)
          continue
        }
        res.tablas.push(t)
      }
    } else if (ext === '.pdf') {
      if (!op.cargarPdfjs) throw new Error('Lector de PDF no disponible')
      const pdfjs = await op.cargarPdfjs()
      const { paginas, paginasOCR } = await itemsDePdf(bytes, pdfjs, { ocrPagina: op.ocrPagina, onProgreso: op.onProgreso })
      if (paginasOCR.length) res.avisos.push(`Páginas leídas con OCR (escaneadas): ${paginasOCR.join(', ')}. Revisá los datos con atención.`)
      res.tablas.push(...procesarPaginas(paginas.map(agruparFilas), nombre, op.anio))
    } else if (['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff'].includes(ext)) {
      if (!op.ocrImagen) throw new Error('OCR no disponible')
      op.onProgreso?.({ etapa: 'Reconociendo texto (OCR)', porcentaje: 0 })
      const items = await op.ocrImagen(new Blob([bytes as BlobPart]), (p) => op.onProgreso?.({ etapa: 'Reconociendo texto (OCR)', porcentaje: p * 100 }))
      res.avisos.push('Imagen leída con OCR: revisá los datos con atención.')
      res.tablas.push(...procesarPaginas([agruparFilas(items)], nombre, op.anio))
    } else {
      res.error = `Formato no soportado (${ext || 'sin extensión'}).`
    }
  } catch (e) {
    res.error = `No se pudo leer el archivo: ${e instanceof Error ? e.message : String(e)}`
  }
  if (!res.error && res.tablas.every((t) => t.registros.length === 0)) {
    res.avisos.push('No se encontraron trabajadores ni pagos en este archivo.')
  }
  return res
}
