/* Where does the thing under a pin live in the code? In a React dev build the answer is the component, its file
   and the line; anywhere else (a production build, a page that isn't React) it is at most a selector, or nothing.
   The lookup is react-grab's (MIT), loaded only when a note needs it and only in development. */
import type { NoteSource } from '../core/notes'

/** "/Users/me/app/src/screens/Pay.tsx?t=17" or "http://localhost:5173/src/screens/Pay.tsx" → "src/screens/Pay.tsx" */
export function tidyPath(file: string): string {
  let f = file.replace(/[?#].*$/, '').replace(/^[a-z]+:\/\/[^/]+/i, '').replace(/^\/@fs/, '')
  const at = f.lastIndexOf('/src/')
  if (at >= 0) f = f.slice(at + 1)
  return f.replace(/^\/+/, '')
}

/** A dev source map often names a file by its base name only. React's own record of where the element was created
    has the module's full URL: when the two agree on the file, take the path from there. */
function fullPath(fiber: unknown, file: string): string | undefined {
  if (file.includes('/')) return undefined
  const stack = String((fiber as { _debugStack?: { stack?: string } } | null)?._debugStack?.stack ?? '')
  for (const m of stack.matchAll(/(https?:\/\/[^\s)]+?)(?:\?[^\s):]*)?:\d+:\d+/g)) if (m[1].endsWith(`/${file}`)) return m[1]
  return undefined
}

export async function locateElement(el: Element): Promise<NoteSource | undefined> {
  if (!import.meta.env?.DEV) return undefined
  try {
    const { getElementContext } = await import('react-grab/primitives')
    const c = await getElementContext(el)
    const out: NoteSource = {}
    if (c.componentName) out.component = c.componentName
    if (c.filePath && !c.filePath.includes('node_modules')) {
      out.file = tidyPath(fullPath(c.fiber, c.filePath) ?? c.filePath)
      if (c.lineNumber != null) out.line = c.lineNumber
      if (c.columnNumber != null) out.column = c.columnNumber
    }
    if (c.selector && c.selector.length <= 400) out.selector = c.selector
    return Object.keys(out).length ? out : undefined
  } catch {
    return undefined
  }
}

/** "Pay.tsx:42", or the component's name, for a chip */
export const sourceLabel = (s?: NoteSource) => (s?.file ? `${s.file.split('/').pop()}${s.line != null ? `:${s.line}` : ''}` : s?.component)
