# Frameworks

Follow what the project already does. If it already uses an image component, keep using it with a master. If it writes `<img>` and `<picture>` by hand, use responsive sets. The table is for when there's no precedent yet.

| Project                                                              | Images     | Output folder                      | Markup                              |
| -------------------------------------------------------------------- | ---------- | ---------------------------------- | ----------------------------------- |
| Plain HTML, Hugo, Eleventy                                           | responsive | the served images folder           | `html`                              |
| Astro, plain templates                                               | responsive | `public/images`                    | `html`                              |
| Astro with `astro:assets`                                            | master     | `src/assets/…`                     | the `<Image>`/`<Picture>` component |
| Next.js with `next/image`                                            | master     | `public/images`                    | the `<Image>` component             |
| Next.js, static export (`images.unoptimized`)                        | responsive | `public/images`                    | `jsx`                               |
| Nuxt with `@nuxt/image`                                              | master     | `public/images`                    | `<NuxtImg>`/`<NuxtPicture>`         |
| Nuxt or Vue, plain templates                                         | responsive | `public/images`                    | `html`                              |
| SvelteKit                                                            | responsive | `static/images`                    | `html`                              |
| SvelteKit with `@sveltejs/enhanced-img`                              | master     | `src/lib/assets`                   | `<enhanced:img>`                    |
| React with Vite                                                      | responsive | `public/images`                    | `jsx`                               |
| Gatsby with `gatsby-plugin-image`                                    | master     | `src/images`                       | `<StaticImage>`/`<GatsbyImage>`     |
| CMS-backed (Payload, Wagtail, WordPress, Strapi, Sanity, Webflow, …) | master     | a folder for uploading, not served | none: uploaded to the CMS           |

Videos are the same everywhere: `public/videos` (or `static/videos`), with wivo's `<video>` markup (`--markup jsx` in React). No framework re-encodes video.

## Contents

- Plain HTML, Hugo, Eleventy
- Astro
- Next.js
- Nuxt and Vue
- SvelteKit
- React with Vite
- Gatsby
- CMS-backed sites
- Putting the poster preload in the head

## Plain HTML, Hugo, Eleventy

- **Output folder:**
  - Plain HTML: the folder the HTML files use, e.g. `images/` next to `index.html`.
  - Hugo: `static/images`, served at `/images/`.
  - Eleventy: the folder passthrough-copied to the site, e.g. `src/images`.
- **`--path`:** pass the URL the markup should use when it can't be worked out from a `public/` or `static/` folder. A relative path works too: `--path images/` for pages at the site root.
- **Image processing already in place:** if the project uses Hugo's image processing (`assets/` with `.Resize`) or `@11ty/eleventy-img`, it makes its own sizes. Use a master into the folder it reads from.

## Astro

**Plain templates:** responsive sets into `public/images`. Paste wivo's HTML markup into `.astro` files as it is. Astro keeps `srcset`, `sizes` and `fetchpriority`.

**With `astro:assets`** (`import { Image, Picture } from 'astro:assets'`):

- Make a master into `src/assets/` (or wherever the project's imported images live).
- Use the component, with `alt` and `sizes` as wivo suggests for the role:

```astro
---
import { Picture } from 'astro:assets'
import team from '../assets/team.jpg'
---
<Picture src={team} formats={['avif']} widths={[400, 800, 1200, 1600]} sizes="(min-width: 800px) 800px, 100vw" alt="The team at the London office" />
```

Astro reads the width and height from the import. For a hero, add `loading="eager"` and `fetchpriority="high"`.

## Next.js

**With `next/image`** (the default):

- Make a master into `public/images`.
- Use `<Image>` with the width and height from wivo's JSON, and the `sizes` for the role:

```tsx
import Image from 'next/image'

;<Image
  src="/images/team.jpg"
  width={2560}
  height={1707}
  sizes="(min-width: 800px) 800px, 100vw"
  alt="The team at the London office"
/>
```

- **Hero:** mark it as high priority, with the prop the project's Next.js version uses. That's `priority` in Next.js 15 and earlier. Check the installed version's types under `node_modules/next` if unsure.
- **Static imports:** if the project imports images instead (`import team from './team.jpg'`), make the master where the imports point. Next.js then reads the size itself.

**Static export, or `images: { unoptimized: true }`:** Next.js doesn't resize, so use responsive sets with `--markup jsx`. Paste the `<picture>` into the component.

**Videos:**

- Use wivo's JSX markup, in a client component if it needs a ref, e.g. for a pause button.
- For a hero, render the poster preload `<link>` in the page. React 19 and later move a rendered `<link>` into the `<head>`.

## Nuxt and Vue

- **With `@nuxt/image`:** make a master into `public/images`, and use `<NuxtImg>` or `<NuxtPicture>` with `width`, `height`, `sizes` and `alt`. For a hero, add `preload` and `fetchpriority="high"`.
- **Plain templates:** paste wivo's HTML markup into `.vue` templates. Vue keeps the attribute names.
- **Poster preload:** `useHead({ link: [{ rel: 'preload', as: 'image', href: '/videos/reel-poster.jpg', fetchpriority: 'high' }] })`.

## SvelteKit

- **Plain:** files in `static/` are served from the site root, so `static/images` gives `/images/`. Paste wivo's HTML markup into `.svelte` files.
- **With `@sveltejs/enhanced-img`:** make a master into `src/lib/assets`, and use `<enhanced:img src="$lib/assets/team.jpg" sizes="…" alt="…" />`.
- **Poster preload:** put it in `<svelte:head>`.

## React with Vite

- Files in `public/` are served from the root: use responsive sets into `public/images`, with `--markup jsx`.
- For a hero video's poster preload, render the `<link>` in the component with React 19 or later, or add it to `index.html`.

## Gatsby

With `gatsby-plugin-image`, make a master into `src/images`, and use `<StaticImage src="../images/team.jpg" alt="…" />` or `GatsbyImage` with the project's GraphQL queries. Gatsby makes the sizes.

## CMS-backed sites

When images and videos are uploaded through a CMS (Payload, Wagtail, WordPress, Strapi, Sanity, Contentful, Webflow, Framer), the CMS stores them and makes its own sizes:

- **Images:** make masters (`--mode master`). The usual widths are 2560, or 3840 for full-width heroes.
- **Videos:** make the MP4 and poster with the use they'll be shown as, and upload both.
- **Output:** put the files in a folder for uploading that isn't served or committed, unless the project keeps such files (e.g. `media/upload/`). Tell the user to upload them.
- **Markup:** don't add any for CMS content. The site's templates render it.
- **Site-wide media:** media built into the site's own templates (a logo, a fixed hero) follows the framework above instead.

## Putting the poster preload in the head

A hero video's `markup.head` is `<link rel="preload" as="image" href="…-poster.jpg" fetchpriority="high">`. It belongs in the `<head>` of the page that shows the video, not every page:

| Framework                       | Where                                                         |
| ------------------------------- | ------------------------------------------------------------- |
| Plain HTML, Hugo, Eleventy      | The page's `<head>`, or the layout's head block for that page |
| Astro                           | The page's `<head>`, through the layout's head slot or a prop |
| Next.js (App Router), React 19+ | Render the `<link>` in the page; React moves it into the head |
| Nuxt                            | `useHead({ link: [...] })` in the page                        |
| SvelteKit                       | `<svelte:head>` in the page                                   |
