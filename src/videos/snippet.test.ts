import { describe, expect, it } from 'vitest'
import { videoMarkup } from './snippet.js'

const files = { video: 'reel.mp4', poster: 'reel-poster.jpg', width: 1280, height: 720 }

describe('videoMarkup', () => {
  it('background: autoplaying, muted, looping, hidden from screen readers', () => {
    const s = videoMarkup('background', files, { duration: 4 })
    expect(s.body).toBe(
      [
        '<video autoplay muted loop playsinline poster="/videos/reel-poster.jpg" width="1280" height="720" aria-hidden="true">',
        '  <source src="/videos/reel.mp4" type="video/mp4">',
        '</video>',
      ].join('\n'),
    )
    expect(s.head).toBeNull()
    expect(s.notes).toEqual([])
  })

  it('hero: announced, with a poster preload for the head', () => {
    const s = videoMarkup('hero', files, { path: '/media', duration: 12 })
    expect(s.body).not.toContain('aria-hidden')
    expect(s.body).toContain('poster="/media/reel-poster.jpg"')
    expect(s.head).toBe(
      '<link rel="preload" as="image" href="/media/reel-poster.jpg" fetchpriority="high">',
    )
    expect(s.notes[0]).toMatch(/WCAG 2.2.2/)
  })

  it('content: controls, metadata preload, a captions reminder', () => {
    const s = videoMarkup('content', files, { duration: 90 })
    expect(s.body).toBe(
      [
        '<video controls playsinline preload="metadata" poster="/videos/reel-poster.jpg" width="1280" height="720">',
        '  <source src="/videos/reel.mp4" type="video/mp4">',
        '  <!-- <track kind="captions" src="/videos/reel.vtt" srclang="en" label="English"> -->',
        '</video>',
      ].join('\n'),
    )
    expect(s.notes).toEqual(['Add captions: the commented-out <track> shows where.'])
  })

  it('JSX uses React’s names and self-closing tags', () => {
    const s = videoMarkup('hero', files, { markup: 'jsx', duration: 3 })
    expect(s.body).toBe(
      [
        '<video autoPlay muted loop playsInline poster="/videos/reel-poster.jpg" width={1280} height={720}>',
        '  <source src="/videos/reel.mp4" type="video/mp4" />',
        '</video>',
      ].join('\n'),
    )
    expect(s.head).toBe(
      '<link rel="preload" as="image" href="/videos/reel-poster.jpg" fetchPriority="high" />',
    )
    expect(s.notes[0]).toMatch(/muted/)
    const content = videoMarkup('content', files, { markup: 'jsx' })
    expect(content.body).toContain(
      '{/* <track kind="captions" src="/videos/reel.vtt" srcLang="en" label="English" /> */}',
    )
  })

  it('escapes attribute values', () => {
    const s = videoMarkup('background', { ...files, video: 'a"b.mp4' }, { path: '/v&w/' })
    expect(s.body).toContain('src="/v&amp;w/a&quot;b.mp4"')
  })
})
