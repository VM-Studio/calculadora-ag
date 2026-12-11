import { useEffect, useState, type ReactNode } from 'react'
import { formatFecha, formatNumero } from '../core/formato'
import { parseFecha, parseMonto } from '../core/parse'

export function Boton(props: {
  children: ReactNode
  onClick?: () => void
  variante?: 'primario' | 'secundario' | 'peligro' | 'link'
  disabled?: boolean
  title?: string
  className?: string
}) {
  const v = props.variante ?? 'secundario'
  const estilos = {
    primario: 'bg-teal-700 text-white hover:bg-teal-800 shadow-sm disabled:bg-slate-300',
    secundario: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:text-slate-400',
    peligro: 'bg-white text-red-700 border border-red-300 hover:bg-red-50',
    link: 'text-teal-700 hover:underline px-0 py-0',
  }[v]
  return (
    <button
      type="button"
      title={props.title}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed ${estilos} ${props.className ?? ''}`}
    >
      {props.children}
    </button>
  )
}

export function Tarjeta(props: { titulo?: ReactNode; children: ReactNode; className?: string; acciones?: ReactNode }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${props.className ?? ''}`}>
      {(props.titulo || props.acciones) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {props.titulo && <h2 className="text-base font-semibold text-slate-800">{props.titulo}</h2>}
          {props.acciones}
        </div>
      )}
      {props.children}
    </section>
  )
}

export function Aviso(props: { tipo?: 'info' | 'alerta' | 'error' | 'ok'; children: ReactNode }) {
  const t = props.tipo ?? 'alerta'
  const estilos = {
    info: 'bg-sky-50 border-sky-200 text-sky-900',
    alerta: 'bg-amber-50 border-amber-200 text-amber-900',
    error: 'bg-red-50 border-red-200 text-red-900',
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  }[t]
  return <div className={`rounded-lg border px-3 py-2 text-sm ${estilos}`}>{props.children}</div>
}

/** Campo de monto: muestra 1.234,56 y acepta cualquier formato argentino. */
export function MontoInput(props: { valor: number | null; onCambio: (v: number | null) => void; className?: string; resaltado?: boolean; title?: string }) {
  const [texto, setTexto] = useState(props.valor === null ? '' : formatNumero(props.valor))
  const [enfocado, setEnfocado] = useState(false)
  useEffect(() => {
    if (!enfocado) setTexto(props.valor === null ? '' : formatNumero(props.valor))
  }, [props.valor, enfocado])
  const invalido = texto.trim() !== '' && parseMonto(texto) === null
  return (
    <input
      type="text"
      inputMode="decimal"
      title={props.title}
      value={texto}
      onFocus={() => setEnfocado(true)}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        setEnfocado(false)
        const v = texto.trim() === '' ? null : parseMonto(texto)
        if (texto.trim() !== '' && v === null) return
        if (v !== props.valor) props.onCambio(v)
      }}
      className={`w-28 rounded border px-2 py-1 text-right text-sm tabular-nums outline-none focus:ring-2 focus:ring-teal-500 ${
        invalido ? 'border-red-400 bg-red-50' : props.resaltado ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'
      } ${props.className ?? ''}`}
      placeholder="—"
    />
  )
}

/** Campo de fecha DD/MM/AAAA. */
export function FechaInput(props: { valor: Date | null; onCambio: (d: Date | null) => void; error?: boolean; disabled?: boolean }) {
  const [texto, setTexto] = useState(formatFecha(props.valor))
  const [enfocado, setEnfocado] = useState(false)
  useEffect(() => {
    if (!enfocado) setTexto(formatFecha(props.valor))
  }, [props.valor, enfocado])
  const invalido = texto.trim() !== '' && parseFecha(texto) === null
  return (
    <input
      type="text"
      disabled={props.disabled}
      placeholder="DD/MM/AAAA"
      value={texto}
      onFocus={() => setEnfocado(true)}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        setEnfocado(false)
        const d = parseFecha(texto)
        if (texto.trim() === '') props.onCambio(null)
        else if (d) props.onCambio(d)
      }}
      className={`w-28 rounded border px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-400 ${
        invalido || props.error ? 'border-red-500 bg-red-50' : 'border-slate-200'
      }`}
    />
  )
}

export function Pasos(props: { actual: number }) {
  const pasos = ['Cargar archivos', 'Revisar datos', 'Resultados']
  return (
    <ol className="flex items-center gap-2 text-sm">
      {pasos.map((p, i) => (
        <li key={p} className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
              i === props.actual ? 'bg-teal-700 text-white' : i < props.actual ? 'bg-teal-100 text-teal-800' : 'bg-slate-200 text-slate-500'
            }`}
          >
            {i + 1}
          </span>
          <span className={i === props.actual ? 'font-semibold text-slate-900' : 'text-slate-500'}>{p}</span>
          {i < pasos.length - 1 && <span className="mx-1 text-slate-300">›</span>}
        </li>
      ))}
    </ol>
  )
}
