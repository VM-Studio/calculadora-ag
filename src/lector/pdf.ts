// Extracción de textos posicionados de un PDF con pdf.js, con OCR para páginas sin texto.
import type { ItemTexto } from './pdfTexto'
import type { Progreso } from './tipos'

// Tipo mínimo de pdf.js que usamos (sirve tanto para el build normal como el "legacy" de Node).
export interface PdfjsLib {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean }): { promise: Promise<PdfDoc> }
}
interface PdfDoc {
  numPages: number
  getPage(n: number): Promise<PdfPage>
}
interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] }
  getTextContent(): Promise<{ items: unknown[] }>
  render(o: unknown): { promise: Promise<void> }
}

export type OCRDePagina = (pagina: PdfPage, onProgreso: (p: number) => void) => Promise<ItemTexto[]>

export async function itemsDePdf(
  datos: Uint8Array,
  pdfjs: PdfjsLib,
  opciones: { ocrPagina?: OCRDePagina; onProgreso?: Progreso } = {},
): Promise<{ paginas: ItemTexto[][]; paginasOCR: number[] }> {
  const doc = await pdfjs.getDocument({ data: datos, isEvalSupported: false, useSystemFonts: true }).promise
  const paginas: ItemTexto[][] = []
  const paginasOCR: number[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const vp = page.getViewport({ scale: 1 })
    const contenido = await page.getTextContent()
    const items: ItemTexto[] = []
    for (const raw of contenido.items) {
      const it = raw as { str?: string; transform?: number[]; width?: number; height?: number }
      if (!it.str || !it.transform) continue
      const alto = it.height || Math.abs(it.transform[3]) || 10
      items.push({ texto: it.str, x: it.transform[4], y: vp.height - it.transform[5] - alto, ancho: it.width ?? it.str.length * alto * 0.5, alto })
    }
    const conTexto = items.filter((i) => i.texto.trim()).length
    if (conTexto < 5 && opciones.ocrPagina) {
      paginasOCR.push(n)
      opciones.onProgreso?.({ etapa: `Reconociendo texto (OCR) página ${n} de ${doc.numPages}`, porcentaje: ((n - 1) / doc.numPages) * 100 })
      const ocr = await opciones.ocrPagina(page, (p) =>
        opciones.onProgreso?.({ etapa: `Reconociendo texto (OCR) página ${n} de ${doc.numPages}`, porcentaje: ((n - 1 + p) / doc.numPages) * 100 }),
      )
      paginas.push(ocr)
    } else {
      paginas.push(items)
      opciones.onProgreso?.({ etapa: `Leyendo página ${n} de ${doc.numPages}`, porcentaje: (n / doc.numPages) * 100 })
    }
  }
  return { paginas, paginasOCR }
}
