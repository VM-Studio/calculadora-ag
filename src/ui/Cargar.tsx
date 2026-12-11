import { useRef, useState } from 'react'
import type { Semestre } from '../core/sac'
import { EXTENSIONES_ACEPTADAS } from '../lector'
import type { ArchivoLeido } from '../lector/tipos'
import { Aviso, Boton, Tarjeta } from './comunes'

export interface EstadoCarga {
  nombre: string
  etapa: string
  porcentaje: number
}

export function Cargar(props: {
  semestre: Semestre
  onSemestre: (s: Semestre) => void
  archivos: ArchivoLeido[]
  cargando: EstadoCarga[]
  onArchivos: (files: File[]) => void
  onQuitar: (nombre: string) => void
  onContinuar: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const anios = Array.from({ length: 12 }, (_, i) => 2020 + i)
  const totalTrab = props.archivos.reduce((s, a) => s + a.tablas.reduce((x, t) => x + t.registros.length, 0), 0)

  return (
    <div className="space-y-6">
      <Tarjeta titulo="1. Elegí el semestre">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Semestre</span>
            <select
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
              value={props.semestre.numero}
              onChange={(e) => props.onSemestre({ ...props.semestre, numero: Number(e.target.value) as 1 | 2 })}
            >
              <option value={1}>1° semestre (1/1 al 30/6)</option>
              <option value={2}>2° semestre (1/7 al 31/12)</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Año</span>
            <select
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
              value={props.semestre.anio}
              onChange={(e) => props.onSemestre({ ...props.semestre, anio: Number(e.target.value) })}
            >
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <p className="pb-2 text-sm text-slate-500">Sólo se toman los pagos de este semestre. Los demás se ignoran y se avisa.</p>
        </div>
      </Tarjeta>

      <Tarjeta titulo="2. Subí los archivos de lo pagado en el semestre">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setArrastrando(true)
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => {
            e.preventDefault()
            setArrastrando(false)
            props.onArchivos([...e.dataTransfer.files])
          }}
          onClick={() => input.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            arrastrando ? 'border-teal-500 bg-teal-50' : 'border-slate-300 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/50'
          }`}
        >
          <div className="mb-2 text-4xl">📂</div>
          <p className="font-medium text-slate-700">Arrastrá los archivos acá o hacé clic para elegirlos</p>
          <p className="mt-1 text-sm text-slate-500">Excel (.xlsx, .xls), .ods, .csv, PDF (recibos o planillas) e imágenes (.jpg, .png). Podés subir varios a la vez.</p>
          <input
            ref={input}
            type="file"
            multiple
            accept={EXTENSIONES_ACEPTADAS.join(',')}
            className="hidden"
            onChange={(e) => {
              props.onArchivos([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">🔒 Los archivos se procesan en tu computadora. No se suben a ningún servidor.</p>

        {(props.archivos.length > 0 || props.cargando.length > 0) && (
          <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {props.cargando.map((c) => (
              <li key={c.nombre} className="px-4 py-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{c.nombre}</span>
                  <span className="text-slate-500">{c.etapa}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded bg-slate-100">
                  <div className="h-full bg-teal-600 transition-all" style={{ width: `${Math.max(3, c.porcentaje)}%` }} />
                </div>
              </li>
            ))}
            {props.archivos.map((a) => {
              const n = a.tablas.reduce((x, t) => x + t.registros.length, 0)
              const pagos = a.tablas.reduce((x, t) => x + t.registros.reduce((y, r) => y + r.pagos.length, 0), 0)
              return (
                <li key={a.nombre} className="px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="font-medium">{a.nombre}</span>
                      {a.error ? (
                        <span className="ml-2 text-red-700">✗ {a.error}</span>
                      ) : (
                        <span className="ml-2 text-slate-500">
                          ✓ {a.tablas.length} {a.tablas.length === 1 ? 'tabla/recibo' : 'tablas/recibos'} · {n} {n === 1 ? 'registro' : 'registros'} · {pagos} pagos
                        </span>
                      )}
                      {a.avisos.map((av, i) => (
                        <p key={i} className="mt-1 text-xs text-amber-700">
                          ⚠ {av}
                        </p>
                      ))}
                    </div>
                    <Boton variante="link" onClick={() => props.onQuitar(a.nombre)}>
                      Quitar
                    </Boton>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Tarjeta>

      {props.archivos.length > 0 && totalTrab === 0 && props.cargando.length === 0 && (
        <Aviso tipo="error">No se encontraron trabajadores en los archivos cargados. Revisá que tengan una columna de nombre o CUIL y los montos.</Aviso>
      )}

      <div className="flex justify-end">
        <Boton variante="primario" disabled={totalTrab === 0 || props.cargando.length > 0} onClick={props.onContinuar}>
          Continuar a revisar datos →
        </Boton>
      </div>
    </div>
  )
}
