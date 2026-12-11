import { Fragment, useMemo, useState } from 'react'
import { formatFecha, formatMoneda, nombreMes } from '../core/formato'
import { nombreSemestre, type Semestre } from '../core/sac'
import type { CeldaMonto, ResultadoTrabajador } from '../app/modelo'
import { textoOrigen } from '../lector/unificar'
import { exportarExcel } from '../export/excel'
import { Boton, Tarjeta } from './comunes'

type Columna = 'nombre' | 'cuil' | 'ingreso' | 'mejorMes' | 'monto' | 'caso' | 'dias' | 'sac'

const COLUMNAS: { id: Columna; titulo: string; derecha?: boolean }[] = [
  { id: 'nombre', titulo: 'Trabajador' },
  { id: 'cuil', titulo: 'CUIL' },
  { id: 'ingreso', titulo: 'Fecha de ingreso' },
  { id: 'mejorMes', titulo: 'Mejor mes' },
  { id: 'monto', titulo: 'Monto del mejor mes', derecha: true },
  { id: 'caso', titulo: 'Caso' },
  { id: 'dias', titulo: 'Días', derecha: true },
  { id: 'sac', titulo: 'SAC', derecha: true },
]

function valorOrden(r: ResultadoTrabajador, c: Columna): string | number {
  const mm = r.resultado.mejorMes
  switch (c) {
    case 'nombre': return r.trabajador.nombre
    case 'cuil': return r.trabajador.cuil
    case 'ingreso': return r.trabajador.ingreso instanceof Date ? r.trabajador.ingreso.getTime() : 0
    case 'mejorMes': return mm ? mm.anio * 100 + mm.mes : 0
    case 'monto': return mm?.total ?? 0
    case 'caso': return r.resultado.caso
    case 'dias': return r.resultado.dias
    case 'sac': return r.resultado.sac
  }
}

function textoIngreso(i: ResultadoTrabajador['trabajador']['ingreso']): string {
  if (i === 'antes-del-semestre') return 'Antes del semestre'
  return formatFecha(i)
}

const COLOR_CASO = {
  'Semestre completo': 'bg-emerald-100 text-emerald-800',
  Proporcional: 'bg-sky-100 text-sky-800',
  'No corresponde': 'bg-slate-200 text-slate-700',
}

export function Resultados(props: { resultados: ResultadoTrabajador[]; semestre: Semestre; onVolver: () => void; onNuevo: () => void }) {
  const [busqueda, setBusqueda] = useState('')
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: 'nombre', asc: true })
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set())
  const [exportando, setExportando] = useState(false)

  const total = props.resultados.reduce((s, r) => s + r.resultado.sac, 0)
  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    const f = props.resultados.filter((r) => !q || r.trabajador.nombre.toLowerCase().includes(q) || r.trabajador.cuil.includes(q))
    return [...f].sort((a, b) => {
      const va = valorOrden(a, orden.col)
      const vb = valorOrden(b, orden.col)
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es')
      return orden.asc ? cmp : -cmp
    })
  }, [props.resultados, busqueda, orden])
  const todosAbiertos = filas.length > 0 && filas.every((r) => abiertos.has(r.trabajador.clave))

  const alternar = (clave: string) => {
    const n = new Set(abiertos)
    if (n.has(clave)) n.delete(clave)
    else n.add(clave)
    setAbiertos(n)
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Resumen titulo="Total de SAC a pagar" valor={formatMoneda(total)} destacado />
        <Resumen titulo="Trabajadores" valor={String(props.resultados.length)} />
        <Resumen
          titulo="Casos"
          valor={`${props.resultados.filter((r) => r.resultado.caso === 'Semestre completo').length} completos · ${props.resultados.filter((r) => r.resultado.caso === 'Proporcional').length} proporcionales · ${props.resultados.filter((r) => r.resultado.caso === 'No corresponde').length} no corresponde`}
          chico
        />
      </div>

      <Tarjeta
        titulo={`Aguinaldos — ${nombreSemestre(props.semestre)}`}
        acciones={
          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              placeholder="Buscar por nombre o CUIL…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <Boton onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(filas.map((r) => r.trabajador.clave)))}>
              {todosAbiertos ? 'Ocultar detalles' : 'Ver el detalle de todos'}
            </Boton>
            <Boton
              disabled={exportando}
              onClick={async () => {
                setExportando(true)
                try {
                  await exportarExcel(filas, props.semestre)
                } finally {
                  setExportando(false)
                }
              }}
            >
              {exportando ? 'Generando…' : '⬇ Exportar a Excel'}
            </Boton>
            <Boton onClick={() => window.print()}>🖨 Imprimir / PDF</Boton>
          </div>
        }
      >
        <p className="no-print mb-2 text-xs text-slate-500">Hacé clic en una fila para ver el cálculo detallado y de dónde salió cada monto. Clic en un encabezado para ordenar.</p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b-2 border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="no-print w-6" />
                {COLUMNAS.map((c) => (
                  <th
                    key={c.id}
                    className={`cursor-pointer select-none px-3 py-2 hover:text-slate-800 ${c.derecha ? 'text-right' : ''}`}
                    onClick={() => setOrden({ col: c.id, asc: orden.col === c.id ? !orden.asc : true })}
                  >
                    {c.titulo} {orden.col === c.id ? (orden.asc ? '▲' : '▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((r) => {
                const abierto = abiertos.has(r.trabajador.clave)
                const mm = r.resultado.mejorMes
                return (
                  <Fragment key={r.trabajador.clave}>
                    <tr className={`cursor-pointer border-b border-slate-100 hover:bg-slate-50 ${abierto ? 'bg-slate-50' : ''}`} onClick={() => alternar(r.trabajador.clave)}>
                      <td className="no-print px-2 text-slate-400">{abierto ? '▾' : '▸'}</td>
                      <td className="px-3 py-2 font-medium">
                        {r.trabajador.nombre}
                        {r.trabajador.avisos.length > 0 && <span className="ml-1 text-amber-600" title={r.trabajador.avisos.join('\n')}>⚠</span>}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{r.trabajador.cuil || '—'}</td>
                      <td className="px-3 py-2 tabular-nums">{textoIngreso(r.trabajador.ingreso)}</td>
                      <td className="px-3 py-2">{mm ? nombreMes(mm.mes, mm.anio) : '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoneda(mm?.total ?? 0)}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLOR_CASO[r.resultado.caso]}`}>{r.resultado.caso}</span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.resultado.dias}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMoneda(r.resultado.sac)}</td>
                    </tr>
                    <tr className={abierto ? '' : 'hidden print:table-row'}>
                      <td colSpan={COLUMNAS.length + 1} className="border-b border-slate-200 bg-slate-50 px-4 py-4">
                        <Detalle r={r} />
                      </td>
                    </tr>
                  </Fragment>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td className="no-print" />
                <td className="px-3 py-3" colSpan={COLUMNAS.length - 1}>
                  TOTAL GENERAL{busqueda && filas.length !== props.resultados.length ? ` (filtrado: ${formatMoneda(filas.reduce((s, r) => s + r.resultado.sac, 0))})` : ''}
                </td>
                <td className="px-3 py-3 text-right text-base tabular-nums">{formatMoneda(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Tarjeta>

      <div className="no-print flex justify-between">
        <Boton onClick={props.onVolver}>← Volver a revisar datos</Boton>
        <Boton onClick={props.onNuevo}>Empezar un cálculo nuevo</Boton>
      </div>
    </div>
  )
}

function Resumen(props: { titulo: string; valor: string; destacado?: boolean; chico?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${props.destacado ? 'border-teal-200 bg-teal-700 text-white' : 'border-slate-200 bg-white'}`}>
      <p className={`text-xs uppercase tracking-wide ${props.destacado ? 'text-teal-100' : 'text-slate-500'}`}>{props.titulo}</p>
      <p className={`mt-1 font-bold tabular-nums ${props.chico ? 'text-sm' : 'text-2xl'}`}>{props.valor}</p>
    </div>
  )
}

function Origenes(props: { c: CeldaMonto }) {
  const { c } = props
  if (c.monto === null) return null
  if (c.editado) return <div className="text-[11px] text-violet-700">editado a mano</div>
  return (
    <div className="text-[11px] leading-tight text-slate-400">
      {c.fuentes.map((p) => (
        <div key={p.id}>{textoOrigen(p.origen)}</div>
      ))}
    </div>
  )
}

function Detalle(props: { r: ResultadoTrabajador }) {
  const { r } = props
  const mm = r.resultado.mejorMes
  const monto = (v: number | null) => (v === null ? <span className="text-slate-300">—</span> : formatMoneda(v))
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Pagos del semestre por mes</h4>
        <table className="w-full rounded-lg border border-slate-200 bg-white text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="px-3 py-2">Mes</th>
              <th className="px-3 py-2 text-right">1ª quincena</th>
              <th className="px-3 py-2 text-right">2ª quincena</th>
              {r.trabajador.meses.some((m) => m.m.monto !== null) && <th className="px-3 py-2 text-right">Mensual</th>}
              <th className="px-3 py-2 text-right">Total del mes</th>
            </tr>
          </thead>
          <tbody>
            {r.trabajador.meses.map((m) => {
              const esMejor = mm && mm.mes === m.mes && mm.anio === m.anio
              const total = m.q1.monto === null && m.q2.monto === null && m.m.monto === null ? null : (m.q1.monto ?? 0) + (m.q2.monto ?? 0) + (m.m.monto ?? 0)
              return (
                <tr key={m.mes} className={`border-b border-slate-100 align-top ${esMejor ? 'bg-teal-50 font-semibold' : ''}`}>
                  <td className="px-3 py-1.5">
                    {nombreMes(m.mes, m.anio)}
                    {esMejor && <span className="ml-2 rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">MEJOR MES</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {monto(m.q1.monto)}
                    <Origenes c={m.q1} />
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {monto(m.q2.monto)}
                    <Origenes c={m.q2} />
                  </td>
                  {r.trabajador.meses.some((x) => x.m.monto !== null) && (
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {monto(m.m.monto)}
                      <Origenes c={m.m} />
                    </td>
                  )}
                  <td className="px-3 py-1.5 text-right tabular-nums">{monto(total)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-4 text-sm">
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Cálculo paso a paso</h4>
          <ol className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
            {r.pasos.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
          <p className="mt-2 rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white">SAC a pagar: {formatMoneda(r.resultado.sac)}</p>
        </div>
        {r.fuentesMejorMes.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">De dónde salió el mejor mes</h4>
            <ul className="space-y-1 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
              {r.fuentesMejorMes.map((f, i) => (
                <li key={i}>• {f}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="text-xs text-slate-500">
          <p>
            <b>Detalle:</b> {r.resultado.detalle}
          </p>
          <p className="mt-1">Archivos: {r.trabajador.archivos.join(', ')}</p>
          {r.trabajador.nombresVistos.length > 1 && <p className="mt-1">Nombres encontrados: {r.trabajador.nombresVistos.join(' · ')}</p>}
          {r.trabajador.avisos.map((a, i) => (
            <p key={i} className="mt-1 text-amber-700">⚠ {a}</p>
          ))}
        </div>
      </div>
    </div>
  )
}
