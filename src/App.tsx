import { useMemo, useRef, useState } from 'react'
import type { Semestre } from './core/sac'
import { nombreSemestre } from './core/sac'
import { leerArchivo } from './lector'
import { extraerTabla } from './lector/tabla'
import type { ArchivoLeido, CampoMapeo, TablaLeida } from './lector/tipos'
import { cargarPdfjsNavegador, ocrImagen, ocrPaginaPdf } from './lector/navegador'
import { calcularTodos, construirRevision, decisionesIniciales, type Decisiones, type ResultadoTrabajador } from './app/modelo'
import { Cargar, type EstadoCarga } from './ui/Cargar'
import { Revisar } from './ui/Revisar'
import { Resultados } from './ui/Resultados'
import { Pasos } from './ui/comunes'

type Paso = 0 | 1 | 2

export default function App() {
  const [paso, setPaso] = useState<Paso>(0)
  const [semestre, setSemestre] = useState<Semestre>({ numero: 1, anio: 2027 })
  const [archivos, setArchivos] = useState<ArchivoLeido[]>([])
  const [cargando, setCargando] = useState<EstadoCarga[]>([])
  const [decisiones, setDecisiones] = useState<Decisiones>(decisionesIniciales())
  const [resultados, setResultados] = useState<ResultadoTrabajador[]>([])
  // Guardamos los archivos originales para releerlos si cambia el año del semestre.
  const originales = useRef(new Map<string, File>())

  const tablas: TablaLeida[] = useMemo(() => archivos.flatMap((a) => a.tablas), [archivos])
  const revision = useMemo(() => construirRevision(tablas, semestre, decisiones), [tablas, semestre, decisiones])

  async function procesar(files: File[], anio: number): Promise<ArchivoLeido[]> {
    const leidos: ArchivoLeido[] = []
    for (const f of files) {
      const actualizar = (etapa: string, porcentaje: number) =>
        setCargando((c) => [...c.filter((x) => x.nombre !== f.name), { nombre: f.name, etapa, porcentaje }])
      actualizar('Leyendo…', 5)
      const datos = await f.arrayBuffer()
      const r = await leerArchivo(f.name, datos, {
        anio,
        cargarPdfjs: cargarPdfjsNavegador,
        ocrPagina: ocrPaginaPdf,
        ocrImagen: (img, p) => ocrImagen(img, p),
        onProgreso: ({ etapa, porcentaje }) => actualizar(etapa, porcentaje),
      })
      leidos.push(r)
      setCargando((c) => c.filter((x) => x.nombre !== f.name))
    }
    return leidos
  }

  async function agregarArchivos(files: File[]) {
    const nuevos = files.filter((f) => !archivos.some((a) => a.nombre === f.name))
    const repetidos = files.length - nuevos.length
    for (const f of nuevos) originales.current.set(f.name, f)
    const leidos = await procesar(nuevos, semestre.anio)
    setArchivos((prev) => [...prev, ...leidos])
    if (repetidos) {
      setArchivos((prev) =>
        prev.map((a, i) => (i === 0 ? { ...a, avisos: [...a.avisos.filter((x) => !x.startsWith('Se omitieron')), `Se omitieron ${repetidos} archivo(s) ya cargados con el mismo nombre.`] } : a)),
      )
    }
  }

  async function cambiarSemestre(s: Semestre) {
    const cambioAnio = s.anio !== semestre.anio
    setSemestre(s)
    if (cambioAnio && archivos.length) {
      const files = archivos.map((a) => originales.current.get(a.nombre)).filter((f): f is File => !!f)
      setArchivos([])
      setArchivos(await procesar(files, s.anio))
    }
  }

  function cambiarMapeo(tablaId: string, campo: CampoMapeo, col: number | null) {
    setArchivos((prev) =>
      prev.map((a) => ({
        ...a,
        tablas: a.tablas.map((t) => {
          if (t.id !== tablaId || !t.analisis) return t
          const mapeo = { ...t.analisis.mapeo, [campo]: col }
          let formato = t.analisis.formato
          if (formato === 'desconocido' && mapeo.monto !== null && mapeo.periodo !== null && (mapeo.nombre !== null || mapeo.cuil !== null)) formato = 'largo'
          const analisis = { ...t.analisis, mapeo, formato, confianza: { ...t.analisis.confianza, [campo]: 'alta' as const } }
          const { registros, avisos } = extraerTabla(t.grilla, analisis, semestre.anio, { archivo: t.archivo, hoja: t.hoja })
          return { ...t, analisis, registros, avisos }
        }),
      })),
    )
  }

  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Calculadora de Aguinaldos (SAC)</h1>
            <p className="text-sm text-slate-500">{nombreSemestre(semestre)} · mejor mes / 2, o proporcional por días</p>
          </div>
          <Pasos actual={paso} />
        </div>
      </header>
      <div className="print-only mb-4">
        <h1 className="text-lg font-bold">Aguinaldos (SAC) — {nombreSemestre(semestre)}</h1>
      </div>
      <main className="mx-auto max-w-7xl px-6 py-6">
        {paso === 0 && (
          <Cargar
            semestre={semestre}
            onSemestre={cambiarSemestre}
            archivos={archivos}
            cargando={cargando}
            onArchivos={agregarArchivos}
            onQuitar={(n) => {
              originales.current.delete(n)
              setArchivos((p) => p.filter((a) => a.nombre !== n))
            }}
            onContinuar={() => setPaso(1)}
          />
        )}
        {paso === 1 && (
          <Revisar
            semestre={semestre}
            tablas={tablas}
            estado={revision}
            decisiones={decisiones}
            onDecisiones={setDecisiones}
            onCambiarMapeo={cambiarMapeo}
            onVolver={() => setPaso(0)}
            onCalcular={() => {
              setResultados(calcularTodos(revision.trabajadores, semestre))
              setPaso(2)
              window.scrollTo(0, 0)
            }}
          />
        )}
        {paso === 2 && (
          <Resultados
            resultados={resultados}
            semestre={semestre}
            onVolver={() => setPaso(1)}
            onNuevo={() => {
              setArchivos([])
              originales.current.clear()
              setDecisiones(decisionesIniciales())
              setResultados([])
              setPaso(0)
            }}
          />
        )}
      </main>
    </div>
  )
}
