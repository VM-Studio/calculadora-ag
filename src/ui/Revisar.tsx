import { useMemo, useState } from 'react'
import { formatFecha, formatMoneda, MESES_CORTOS, nombreMes } from '../core/formato'
import { nombreSemestre, type Semestre } from '../core/sac'
import type { CeldaMonto, Decisiones, Edicion, EstadoRevision, Slot, TrabajadorRevision } from '../app/modelo'
import { claveSlot } from '../app/modelo'
import { nombreSlot, textoOrigen } from '../lector/unificar'
import { ETIQUETA_CAMPO, type CampoMapeo, type TablaLeida } from '../lector/tipos'
import { Aviso, Boton, FechaInput, MontoInput, Tarjeta } from './comunes'

const CAMPOS_LARGO: CampoMapeo[] = ['nombre', 'nombre2', 'cuil', 'ingreso', 'egreso', 'periodo', 'quincena', 'monto']
const CAMPOS_ANCHO: CampoMapeo[] = ['nombre', 'nombre2', 'cuil', 'ingreso', 'egreso']
const POR_PAGINA = 25

function fuentesTitulo(c: CeldaMonto): string {
  if (c.editado) return 'Editado a mano'
  return c.fuentes.map((p) => `${textoOrigen(p.origen)} — "${p.textoPeriodo}"`).join('\n')
}

export function Revisar(props: {
  semestre: Semestre
  tablas: TablaLeida[]
  estado: EstadoRevision
  decisiones: Decisiones
  onDecisiones: (d: Decisiones) => void
  onCambiarMapeo: (tablaId: string, campo: CampoMapeo, col: number | null) => void
  onVolver: () => void
  onCalcular: () => void
}) {
  const { estado, decisiones } = props
  const [busqueda, setBusqueda] = useState('')
  const [soloProblemas, setSoloProblemas] = useState(false)
  const [pagina, setPagina] = useState(0)
  const porClave = useMemo(() => new Map(estado.trabajadores.map((t) => [t.clave, t])), [estado.trabajadores])

  const editar = (clave: string, cambio: (e: Edicion) => Edicion) => {
    const actual = decisiones.ediciones[clave] ?? {}
    props.onDecisiones({ ...decisiones, ediciones: { ...decisiones.ediciones, [clave]: cambio(actual) } })
  }
  const editarMonto = (clave: string, k: string, v: number | null) =>
    editar(clave, (e) => ({ ...e, montos: { ...(e.montos ?? {}), [k]: v } }))

  const faltanIngreso = estado.trabajadores.filter((t) => t.faltaIngreso)
  const conAvisos = estado.trabajadores.filter((t) => t.avisos.length > 0)
  const conflictosConTrab = estado.conflictos.filter((c) => porClave.has(c.trabajador))

  const filtrados = estado.trabajadores.filter((t) => {
    if (soloProblemas && !t.faltaIngreso && t.avisos.length === 0) return false
    if (!busqueda.trim()) return true
    const q = busqueda.toLowerCase()
    return t.nombre.toLowerCase().includes(q) || t.cuil.includes(q)
  })
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const pag = Math.min(pagina, paginas - 1)
  const visibles = filtrados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA)
  const meses = estado.trabajadores[0]?.meses ?? []

  return (
    <div className="space-y-6">
      {/* Columnas detectadas */}
      <Tarjeta titulo="Qué dato se tomó de cada columna">
        <div className="space-y-4">
          {props.tablas.map((t) => (
            <TablaMapeo key={t.id} tabla={t} onCambiar={(campo, col) => props.onCambiarMapeo(t.id, campo, col)} />
          ))}
        </div>
      </Tarjeta>

      {/* Pagos repetidos */}
      {conflictosConTrab.length > 0 && (
        <Tarjeta titulo={`Pagos repetidos (${conflictosConTrab.length})`}>
          <p className="mb-3 text-sm text-slate-600">
            La misma quincena del mismo trabajador aparece más de una vez. No se suman: elegí cuál vale (por defecto, la primera).
          </p>
          <div className="space-y-3">
            {conflictosConTrab.map((c) => {
              const t = porClave.get(c.trabajador)!
              const elegido = decisiones.eleccionConflicto[c.id] ?? c.pagos[0].id
              return (
                <div key={c.id} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-sm">
                  <p className="font-medium">
                    {t.nombre} — {nombreSlot(c)}
                  </p>
                  <div className="mt-2 space-y-1">
                    {c.pagos.map((p) => (
                      <label key={p.id} className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={elegido === p.id}
                          onChange={() => props.onDecisiones({ ...decisiones, eleccionConflicto: { ...decisiones.eleccionConflicto, [c.id]: p.id } })}
                        />
                        <span className="tabular-nums font-medium">{formatMoneda(p.monto)}</span>
                        <span className="text-slate-500">de {textoOrigen(p.origen)}</span>
                      </label>
                    ))}
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        checked={elegido === 'sumar'}
                        onChange={() => props.onDecisiones({ ...decisiones, eleccionConflicto: { ...decisiones.eleccionConflicto, [c.id]: 'sumar' } })}
                      />
                      <span>Son pagos distintos: sumarlos ({formatMoneda(c.pagos.reduce((s, p) => s + p.monto, 0))})</span>
                    </label>
                  </div>
                </div>
              )
            })}
          </div>
        </Tarjeta>
      )}

      {/* Posibles duplicados */}
      {estado.posiblesDuplicados.length > 0 && (
        <Tarjeta titulo={`Posibles duplicados (${estado.posiblesDuplicados.length})`}>
          <p className="mb-3 text-sm text-slate-600">Estos nombres se parecen pero no son iguales. Decidí si son la misma persona.</p>
          <div className="space-y-2">
            {estado.posiblesDuplicados.map((d) => {
              const a = porClave.get(d.a)
              const b = porClave.get(d.b)
              if (!a || !b) return null
              return (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                  <div>
                    <b>{a.nombre}</b> <span className="text-slate-500">({a.cuil || 'sin CUIL'} · {a.archivos.join(', ')})</span>
                    <span className="mx-2 text-slate-400">≈</span>
                    <b>{b.nombre}</b> <span className="text-slate-500">({b.cuil || 'sin CUIL'} · {b.archivos.join(', ')})</span>
                  </div>
                  <div className="flex gap-2">
                    <Boton onClick={() => props.onDecisiones({ ...decisiones, uniones: [...decisiones.uniones, [d.a, d.b]] })}>Es la misma persona: unir</Boton>
                    <Boton onClick={() => props.onDecisiones({ ...decisiones, noDuplicados: [...decisiones.noDuplicados, d.id] })}>Son personas distintas</Boton>
                  </div>
                </div>
              )
            })}
          </div>
        </Tarjeta>
      )}

      {/* Advertencias */}
      {(conAvisos.length > 0 || estado.avisosGenerales.length > 0 || props.tablas.some((t) => t.avisos.length)) && (
        <Tarjeta titulo="Advertencias">
          <ul className="space-y-1 text-sm">
            {estado.avisosGenerales.map((a, i) => (
              <li key={'g' + i} className="text-amber-800">⚠ {a}</li>
            ))}
            {props.tablas.flatMap((t) =>
              t.avisos.map((a, i) => (
                <li key={t.id + i} className="text-slate-600">
                  ⚠ <span className="text-slate-500">{t.archivo} ({t.hoja}):</span> {a}
                </li>
              )),
            )}
            {conAvisos.flatMap((t) =>
              t.avisos.map((a, i) => (
                <li key={t.clave + i} className="text-amber-800">
                  ⚠ <b>{t.nombre}:</b> {a}
                </li>
              )),
            )}
          </ul>
        </Tarjeta>
      )}

      {/* Tabla editable */}
      <Tarjeta
        titulo={`Trabajadores (${estado.trabajadores.length}) — ${nombreSemestre(props.semestre)}`}
        acciones={
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <input
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              placeholder="Buscar por nombre o CUIL…"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value)
                setPagina(0)
              }}
            />
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={soloProblemas} onChange={(e) => setSoloProblemas(e.target.checked)} /> Sólo con avisos
            </label>
          </div>
        }
      >
        {faltanIngreso.length > 0 && (
          <div className="mb-3">
            <Aviso tipo="error">
              Falta la fecha de ingreso de {faltanIngreso.length} trabajador(es) (en rojo). Completala o marcá "trabaja desde antes del semestre".{' '}
              <button
                className="ml-1 underline"
                onClick={() => {
                  const ed = { ...decisiones.ediciones }
                  for (const t of faltanIngreso) ed[t.clave] = { ...(ed[t.clave] ?? {}), ingreso: 'antes-del-semestre' }
                  props.onDecisiones({ ...decisiones, ediciones: ed })
                }}
              >
                Marcar a todos esos como "trabaja desde antes del semestre"
              </button>
            </Aviso>
          </div>
        )}
        <p className="mb-2 text-xs text-slate-500">
          Podés corregir cualquier dato. Los montos editados se ven en violeta. Pasá el mouse sobre un monto para ver de qué archivo salió.
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="sticky left-0 bg-white px-2 py-2">Trabajador</th>
                <th className="px-2 py-2">CUIL</th>
                <th className="px-2 py-2">Fecha de ingreso</th>
                {meses.map((m) => (
                  <th key={m.mes} className="px-2 py-2 text-center">
                    {MESES_CORTOS[m.mes - 1]} <span className="font-normal normal-case">(1ª Q / 2ª Q)</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((t) => (
                <FilaTrabajador
                  key={t.clave}
                  t={t}
                  semestre={props.semestre}
                  onEditar={(c) => editar(t.clave, c)}
                  onMonto={(k, v) => editarMonto(t.clave, k, v)}
                />
              ))}
            </tbody>
          </table>
        </div>
        {paginas > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 text-sm">
            <Boton disabled={pag === 0} onClick={() => setPagina(pag - 1)}>
              ← Anterior
            </Boton>
            <span>
              Página {pag + 1} de {paginas}
            </span>
            <Boton disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>
              Siguiente →
            </Boton>
          </div>
        )}
      </Tarjeta>

      <div className="flex items-center justify-between">
        <Boton onClick={props.onVolver}>← Volver a cargar archivos</Boton>
        <div className="flex items-center gap-3">
          {faltanIngreso.length > 0 && <span className="text-sm text-red-700">Completá las fechas de ingreso para poder calcular.</span>}
          <Boton variante="primario" disabled={faltanIngreso.length > 0 || estado.trabajadores.length === 0} onClick={props.onCalcular}>
            Calcular aguinaldos →
          </Boton>
        </div>
      </div>
    </div>
  )
}

function TablaMapeo(props: { tabla: TablaLeida; onCambiar: (campo: CampoMapeo, col: number | null) => void }) {
  const t = props.tabla
  if (t.tipo === 'recibo') {
    return (
      <div className="rounded-lg border border-slate-200 p-3 text-sm">
        <p className="font-medium">
          📄 {t.archivo} — {t.hoja} <span className="font-normal text-slate-500">(recibo individual, datos buscados por etiqueta)</span>
        </p>
        <p className="mt-1 text-slate-600">
          {Object.entries(t.camposRecibo ?? {}).map(([k, v]) => (
            <span key={k} className="mr-4">
              {k}: <span className="text-slate-900">"{v}"</span>
            </span>
          ))}
        </p>
        {t.registros[0] && (
          <p className="mt-1 text-slate-500">
            → {t.registros[0].nombre || '(sin nombre)'} · {t.registros[0].cuil || 'sin CUIL'} · ingreso {formatFecha(t.registros[0].ingreso) || '—'} ·{' '}
            {t.registros[0].pagos.map((p) => `${nombreSlot(p)}: ${formatMoneda(p.monto)}`).join(', ') || 'sin pago'}
          </p>
        )}
      </div>
    )
  }
  const an = t.analisis
  if (!an) return null
  const campos = an.formato === 'ancho' ? CAMPOS_ANCHO : CAMPOS_LARGO
  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <p className="font-medium">
        📊 {t.archivo} — hoja "{t.hoja}"{' '}
        <span className="font-normal text-slate-500">
          {an.formato === 'largo' && `(formato largo: una fila por pago · encabezados en la fila ${an.filaEncabezado + 1} · ${t.registros.length} filas leídas)`}
          {an.formato === 'ancho' && `(formato ancho: una fila por trabajador con columnas por período · encabezados en la fila ${an.filaEncabezado + 1} · ${t.registros.length} trabajadores)`}
          {an.formato === 'desconocido' && '(no se reconoció la tabla: elegí las columnas)'}
        </span>
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {campos.map((campo) => {
          const baja = an.confianza[campo] === 'baja'
          return (
            <label key={campo} className="text-xs">
              <span className={`mb-0.5 block ${baja ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                {ETIQUETA_CAMPO[campo]} {baja && '⚠ revisar'}
              </span>
              <select
                className={`w-full rounded border px-2 py-1 text-sm ${baja ? 'border-amber-400 bg-amber-50' : 'border-slate-200'}`}
                value={an.mapeo[campo] ?? ''}
                onChange={(e) => props.onCambiar(campo, e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">— ninguna —</option>
                {an.encabezados.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
      {an.formato === 'ancho' && (
        <p className="mt-2 text-xs text-slate-600">
          Columnas de montos por período:{' '}
          {an.columnasPeriodo
            .filter((c) => !c.ignorada)
            .map((c) => `"${c.etiqueta}" → ${nombreSlot(c)}`)
            .join(' · ')}
        </p>
      )}
      {an.descartadas.length > 0 && <p className="mt-1 text-xs text-slate-500">Columnas descartadas: {an.descartadas.join(' · ')}</p>}
    </div>
  )
}

function FilaTrabajador(props: {
  t: TrabajadorRevision
  semestre: Semestre
  onEditar: (c: (e: Edicion) => Edicion) => void
  onMonto: (k: string, v: number | null) => void
}) {
  const { t } = props
  const antes = t.ingreso === 'antes-del-semestre'
  const celda = (anio: number, mes: number, slot: Slot, c: CeldaMonto) => (
    <MontoInput
      valor={c.monto}
      resaltado={c.editado}
      title={fuentesTitulo(c) || `${nombreMes(mes, anio)}: sin dato`}
      onCambio={(v) => props.onMonto(claveSlot(anio, mes, slot), v)}
    />
  )
  return (
    <tr className={`border-b border-slate-100 align-top ${t.faltaIngreso ? 'bg-red-50/60' : ''}`}>
      <td className="sticky left-0 bg-white px-2 py-2">
        <input
          className="w-52 rounded border border-transparent px-1 py-1 font-medium hover:border-slate-200 focus:border-slate-300"
          value={t.nombre}
          onChange={(e) => props.onEditar((ed) => ({ ...ed, nombre: e.target.value }))}
        />
        {t.avisos.length > 0 && (
          <div className="px-1 text-xs text-amber-700" title={t.avisos.join('\n')}>
            ⚠ {t.avisos.length} aviso{t.avisos.length > 1 ? 's' : ''}
          </div>
        )}
      </td>
      <td className="px-2 py-2">
        <input
          className="w-32 rounded border border-transparent px-1 py-1 hover:border-slate-200 focus:border-slate-300"
          value={t.cuil}
          placeholder="—"
          onChange={(e) => props.onEditar((ed) => ({ ...ed, cuil: e.target.value }))}
        />
      </td>
      <td className="px-2 py-2">
        <FechaInput
          valor={t.ingreso instanceof Date ? t.ingreso : null}
          error={t.faltaIngreso}
          disabled={antes}
          onCambio={(d) => props.onEditar((ed) => ({ ...ed, ingreso: d }))}
        />
        <label className="mt-1 flex items-center gap-1 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={antes}
            onChange={(e) => props.onEditar((ed) => ({ ...ed, ingreso: e.target.checked ? 'antes-del-semestre' : null }))}
          />
          trabaja desde antes del semestre
        </label>
      </td>
      {t.meses.map((m) => (
        <td key={m.mes} className="px-1 py-2">
          {m.esMensual ? (
            <div className="flex flex-col items-center gap-0.5">
              {celda(m.anio, m.mes, 'm', m.m)}
              <span className="text-[10px] text-slate-400">mensual</span>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {celda(m.anio, m.mes, 'q1', m.q1)}
              {celda(m.anio, m.mes, 'q2', m.q2)}
              {m.m.monto !== null && <span className="text-[10px] text-slate-400">+ mensual {formatMoneda(m.m.monto)}</span>}
            </div>
          )}
        </td>
      ))}
    </tr>
  )
}
