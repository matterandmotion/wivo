# Images

## Contents

- Responsive sets
- Masters
- Choosing the role
- Markup
- What happens to every image
- Names, re-runs and the manifest
- What wivo can't read

## Responsive sets (`--mode responsive`, the default)

Each image becomes several widths in modern formats, and `<picture>` markup that lets the browser pick. The role sets the widths and the `sizes` value:

| Role      | Widths (px)                | `sizes`                                                     |
| --------- | -------------------------- | ----------------------------------------------------------- |
| `hero`    | 640, 960, 1280, 1920, 2560 | `100vw`                                                     |
| `content` | 400, 800, 1200, 1600       | `(min-width: 800px) 800px, 100vw`                           |
| `card`    | 400, 800                   | `(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw` |
| `graphic` | 800, 1600                  | `(min-width: 800px) 800px, 100vw`                           |

- **Never enlarged:** widths larger than the original are dropped. If the original falls between two widths, its own width is added, unless it's within 15% of the largest one kept. A 1000 px photo as `content` gives 400, 800 and 1000.
- **Tall hero photos stop at 2560 px high.** A page has to fit a tall photo within the screen, so it's rarely shown as wide as a landscape one. Its widths stop where the height reaches 2560 px, and that width is added: a 4000 × 6000 photo gets 640, 960, 1280 and 1706. `content` and `card` photos keep every width, because the column or grid sets their width.
- **Photos** become AVIF with a JPEG fallback, or a WebP fallback when they're transparent.
- **Graphics** become lossless WebP with a PNG fallback, so edges and text stay sharp.
- **Quality:**

  | `--quality`          | AVIF | JPEG and WebP |
  | -------------------- | ---- | ------------- |
  | `lower`              | 45   | 70            |
  | `balanced` (default) | 58   | 80            |
  | `higher`             | 70   | 88            |

## Masters (`--mode master`)

One file per image, no larger than `--master-size` (1920, 2560 or 3840; default 2560):

- **Photos:** JPEG at quality 90, or PNG when they're transparent. That's high on purpose, because the image component or CMS re-encodes its own sizes from it. The limit applies to the longest side, so a phone's 3024 × 4032 portrait becomes 1920 × 2560, not 2560 × 3413: a tall photo is rarely shown taller than the screen.
- **Graphics:** PNG. The limit applies to the width, so tall screenshots and infographics stay readable.

Use a master when something else makes the sizes:

- `next/image`
- `astro:assets`
- `@nuxt/image`
- `@sveltejs/enhanced-img`
- `gatsby-plugin-image`
- a CMS media library

Making a responsive set for them would only stack a second set of sizes on top.

`--master-size 3840` suits full-width heroes on large screens; 1920 suits content images.

## Choosing the role

Look at where the image is used, not just what's in it:

- **`hero`:** the first large image on a page, above the fold, often full width or a large banner. Usually one per page. It loads eagerly with `fetchpriority="high"`, because it's often the Largest Contentful Paint.
- **`content`:** images inside the page's body or an article column, shown at up to about 800 px.
- **`card`:** small images repeated in grids and lists: blog cards, team members, product tiles.
- **`graphic`:** logos, screenshots, diagrams, charts, illustrations with flat colour. `--role auto` detects these, except in JPEG files, which are always treated as photos. A screenshot saved as JPEG needs `--role graphic` if you want it lossless.
- **Two roles:** if the same image is used in two places (a card and an article hero), it needs two sets. Outputs are named after the source and width, so a second run into the same folder replaces files of the same name. Give each role its own `--out` folder (e.g. `public/images/cards`), or copy the original under a second name.

A role given on the command line applies to every file in that command. With a mix (photos and logos), either run one command per role, or use `--role auto`, which gives photos `content`.

## Markup

The JSON result's `markup` is ready to paste:

- **Hero images** load eagerly with `fetchpriority="high"`. Everything else is lazy, with `sizes="auto, …"`, so supporting browsers use the real layout width.
- **`width` and `height`** are the largest fallback's, so the browser can reserve the space. Keep them, even if CSS sets the displayed size.
- **`sizes`:** wivo's values assume the role's typical layout. If you can see the real layout (a 3-column grid at 1200 px, a 720 px article column), adjust them: `sizes` should describe how wide the image is displayed.
- **`alt`:** wivo leaves it empty.
  - Describe what the image shows and why it's there, in a short sentence, without "image of".
  - Decorative images keep `alt=""`.
  - Ask the user when the purpose isn't clear.
- **`--markup jsx`:** gives React's names (`srcSet`, `fetchPriority`) and self-closing tags. HTML markup works as it is in Astro, Svelte and Vue templates.
- **`--placeholder`:** adds the image's average colour as an inline `background-color`, shown until it loads. Leave it off when the site has a strict Content Security Policy, which blocks inline styles.

## What happens to every image

- EXIF orientation is applied, so the pixels are the right way up.
- Colour profiles (Display P3, Adobe RGB, CMYK) are converted to sRGB.
- Metadata is removed: EXIF, GPS location, camera details.
- Resizing uses Lanczos-3.

## Names, re-runs and the manifest

- **Names** come from the source: `IMG 4821 (Final).JPG` becomes `img-4821-final-800w.avif`, and `img-4821-final.jpg` as a master. Rename the original first if you want a meaningful name, e.g. `team-london-office.jpg`.
- **Re-running** replaces files of the same name. Outputs are reproducible: the same original and settings give the same bytes.
- **Originals are never replaced:** wivo stops if an output would overwrite a source file.
- **`manifest.json`** in each output folder lists every image with its role, mode, outputs, sizes and markup. It records what was made from what. A `manifest.json` wivo didn't write (e.g. a web app manifest) is left alone. In that case, use a separate output folder.

## What wivo can't read

| File                      | What to do                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| HEIC/HEIF photos (iPhone) | Export as JPEG first: Photos > File > Export, or set the iPhone camera to "Most Compatible"  |
| SVG                       | Leave it as it is: it's already vector                                                       |
| RAW camera files, PSD     | Export as JPEG, PNG or TIFF first                                                            |
| Animated GIF              | wivo makes a still from its first frame. Turning a GIF into a video loop isn't supported yet |
