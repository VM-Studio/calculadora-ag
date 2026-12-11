// Normalización de nombres e identificadores para unificar trabajadores.
import { normalizarTexto } from './parse'

/** Nombre normalizado: sin acentos, en mayúsculas, sin puntuación ni espacios dobles. */
export function normalizarNombre(nombre: string): string {
  return normalizarTexto(nombre)
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

/** Clave independiente del orden: "PEREZ JUAN" = "JUAN PEREZ". */
export function claveNombre(nombre: string): string {
  return normalizarNombre(nombre).split(' ').filter(Boolean).sort().join(' ')
}

export function soloDigitos(s: unknown): string {
  return String(s ?? '').replace(/\D/g, '')
}

/**
 * Clave de identificación numérica. Un CUIL/CUIT (11 dígitos) contiene el DNI en el medio,
 * así que CUIL y DNI del mismo trabajador dan la misma clave. Números de hasta 6 dígitos se
 * tratan como legajo (clave aparte).
 */
export function claveId(valor: unknown): string | null {
  const d = soloDigitos(valor)
  if (!d) return null
  if (d.length === 11) return 'dni:' + String(Number(d.slice(2, 10)))
  if (d.length >= 7 && d.length <= 8) return 'dni:' + String(Number(d))
  if (d.length <= 6) return 'leg:' + String(Number(d))
  return 'id:' + d
}

export function formatCuil(valor: string): string {
  const d = soloDigitos(valor)
  if (d.length === 11) return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`
  return valor.trim()
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/**
 * Dos nombres "se parecen" si no son iguales pero: los tokens significativos de uno están todos en
 * el otro (p. ej. "GONZALEZ JOSE" y "GONZALEZ JOSE M"), o difieren en muy pocas letras.
 */
export function nombresParecidos(a: string, b: string): boolean {
  const ka = claveNombre(a)
  const kb = claveNombre(b)
  if (!ka || !kb || ka === kb) return false
  const ta = ka.split(' ').filter((t) => t.length > 1)
  const tb = kb.split(' ').filter((t) => t.length > 1)
  if (ta.length >= 2 && tb.length >= 2) {
    const [chico, grande] = ta.length <= tb.length ? [ta, tb] : [tb, ta]
    if (chico.every((t) => grande.includes(t))) return true
  }
  const dist = levenshtein(ka, kb)
  return dist <= Math.max(1, Math.floor(Math.min(ka.length, kb.length) / 8))
}
