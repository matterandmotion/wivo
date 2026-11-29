import { normalisePath, type Markup } from '../images/snippet.js'
import type { Use } from './plan.js'

export interface VideoFiles {
  /** File names, e.g. `hero-reel.mp4` and `hero-reel-poster.jpg`. */
  video: string
  poster: string
  width: number
  height: number
}

export interface VideoSnippet {
  /** The `<video>` element. */
  body: string
  /** Hero only: a `<link rel="preload">` for the page's `<head>`, since the poster is often the LCP element. */
  head: string | null
  /** Short notes to show with the markup. */
  notes: string[]
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** HTML attribute names to React's. */
const JSX_NAMES: Record<string, string> = {
  autoplay: 'autoPlay',
  playsinline: 'playsInline',
  fetchpriority: 'fetchPriority',
  srclang: 'srcLang',
}

type Attr = [name: string, value: string | number | true]

function tag(markup: Markup, name: string, attrs: Attr[], close = false): string {
  const parts = attrs.map(([key, value]) => {
    const prop = markup === 'jsx' ? (JSX_NAMES[key] ?? key) : key
    if (value === true) return prop
    if (markup === 'jsx' && typeof value === 'number') return `${prop}={${value}}`
    return `${prop}="${escape(String(value))}"`
  })
  const end = close ? (markup === 'jsx' ? ' />' : '>') : '>'
  return `<${name}${parts.length ? ' ' : ''}${parts.join(' ')}${end}`
}

/**
 * `<video>` markup for one optimized video:
 * - Background: `autoplay muted loop playsinline`, hidden from screen readers (decorative).
 * - Hero: the same, announced, plus a poster preload for the `<head>`.
 * - Content: `controls`, `preload="metadata"`, and a captions reminder.
 * `width` and `height` reserve the space, so the page doesn't shift as the video loads.
 */
export function videoMarkup(
  use: Use,
  files: VideoFiles,
  options: {
    path?: string
    markup?: Markup
    /** Seconds, for the note about pausing long autoplaying video. */
    duration?: number
  } = {},
): VideoSnippet {
  const { path = '/videos/', markup = 'html', duration = 0 } = options
  const base = normalisePath(path)
  const poster = `${base}${files.poster}`
  const size: Attr[] = [
    ['width', files.width],
    ['height', files.height],
  ]
  const autoplaying = use !== 'content'
  const attrs: Attr[] = autoplaying
    ? [
        ['autoplay', true],
        ['muted', true],
        ['loop', true],
        ['playsinline', true],
        ['poster', poster],
        ...size,
        ...(use === 'background' ? [['aria-hidden', 'true'] as Attr] : []),
      ]
    : [
        ['controls', true],
        ['playsinline', true],
        ['preload', 'metadata'],
        ['poster', poster],
        ...size,
      ]
  const source = tag(
    markup,
    'source',
    [
      ['src', `${base}${files.video}`],
      ['type', 'video/mp4'],
    ],
    true,
  )
  const lines = [tag(markup, 'video', attrs), `  ${source}`]
  if (use === 'content') {
    const track = tag(
      markup,
      'track',
      [
        ['kind', 'captions'],
        ['src', `${base}${files.video.replace(/\.mp4$/, '')}.vtt`],
        ['srclang', 'en'],
        ['label', 'English'],
      ],
      true,
    )
    lines.push(markup === 'jsx' ? `  {/* ${track} */}` : `  <!-- ${track} -->`)
  }
  lines.push('</video>')

  const head =
    use === 'hero'
      ? tag(
          markup,
          'link',
          [
            ['rel', 'preload'],
            ['as', 'image'],
            ['href', poster],
            ['fetchpriority', 'high'],
          ],
          true,
        )
      : null

  const notes: string[] = []
  if (autoplaying && duration > 5)
    notes.push(
      'Autoplaying video that runs longer than 5 seconds needs a way to pause it (WCAG 2.2.2). Respect prefers-reduced-motion.',
    )
  if (autoplaying && markup === 'jsx')
    notes.push(
      'React sets `muted` as a property only, so server-rendered HTML may lack the attribute and iOS then won’t autoplay. Check the rendered HTML.',
    )
  if (use === 'content') notes.push('Add captions: the commented-out <track> shows where.')
  return { body: lines.join('\n'), head, notes }
}
