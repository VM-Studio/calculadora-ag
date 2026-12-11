// Piezas que sólo funcionan en el navegador: pdf.js con worker, render de páginas y OCR con tesseract.js.
import type { ItemTexto } from './pdfTexto'
import type { OCRDePagina, PdfjsLib } from './pdf'

export async function cargarPdfjsNavegador(): Promise<PdfjsLib> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs as unknown as PdfjsLib
}

type Lineas = { words: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[]

let workerOCR: Promise<import('tesseract.js').Worker> | null = null
let progresoActual: (p: number) => void = () => {}

function obtenerWorker() {
  if (!workerOCR) {
    workerOCR = import('tesseract.js').then(({ createWorker }) =>
      createWorker('spa', 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') progresoActual(m.progress)
        },
      }),
    )
  }
  return workerOCR
}

/** OCR de una imagen (canvas, blob o archivo). Devuelve palabras con posición, escaladas a `escala`. */
export async function ocrImagen(imagen: Blob | HTMLCanvasElement, onProgreso: (p: number) => void, escala = 1): Promise<ItemTexto[]> {
  const worker = await obtenerWorker()
  progresoActual = onProgreso
  const { data } = await worker.recognize(imagen, {}, { blocks: true })
  const items: ItemTexto[] = []
  for (const b of data.blocks ?? []) {
    for (const p of b.paragraphs) {
      for (const l of p.lines as unknown as Lineas) {
        for (const w of l.words) {
          if (!w.text.trim()) continue
          const { x0, y0, x1, y1 } = w.bbox
          items.push({ texto: w.text, x: x0 / escala, y: y0 / escala, ancho: (x1 - x0) / escala, alto: (y1 - y0) / escala })
        }
      }
    }
  }
  onProgreso(1)
  return items
}

export const ocrPaginaPdf: OCRDePagina = async (pagina, onProgreso) => {
  const escala = 2.5
  const vp = pagina.getViewport({ scale: escala })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(vp.width)
  canvas.height = Math.ceil(vp.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await pagina.render({ canvasContext: ctx, viewport: vp, canvas }).promise
  return ocrImagen(canvas, onProgreso, escala)
}
