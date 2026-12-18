# wivo

Website image and video optimization. A command-line tool with fixed presets, so every image and video in a site is made the same way: by a person, or by a coding agent following its skill.

- **Images** become responsive sets (AVIF with a JPEG fallback, or WebP and PNG for graphics) with `<picture>` markup, or a single high-quality master.
- **Videos** become small H.264 MP4s that play everywhere, with a poster image and `<video>` markup.

It needs only Node 22 or later. The encoders are WebAssembly, installed with the package, so there's no ffmpeg or libvips to install, on any operating system. They're the same engines and settings as [Image Optimizer](https://image-optimizer.matterandmotion.studio) and [Video Optimizer](https://video-optimizer.matterandmotion.studio), so the files are the same too.

## The agent skill

The [wivo skill](skills/wivo/SKILL.md) tells a coding agent how to use wivo in a website project:

- check that it runs
- look at the framework and the files
- choose the role or use for each file
- run wivo, put the markup in, and report what it made

Agents then make every image and video the same way, instead of writing their own ffmpeg or sharp commands. It's an [Agent Skill](https://agentskills.io), so it works in Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI and other agents.

**Claude Code:**

```
/plugin install wivo --marketplace matterandmotion/wivo
```

On Claude Code before 2.1.275, add the marketplace first:

```
/plugin marketplace add matterandmotion/wivo
/plugin install wivo@wivo
```

**For a whole team:** add this to a project's `.claude/settings.json`. Claude Code then offers the skill to everyone who opens the project:

```json
{
  "extraKnownMarketplaces": {
    "wivo": { "source": { "source": "github", "repo": "matterandmotion/wivo" } }
  },
  "enabledPlugins": { "wivo@wivo": true }
}
```

**Other agents**, with the [skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add matterandmotion/wivo          # into this project
npx skills add matterandmotion/wivo -g       # for every project
```

Or copy `skills/wivo/` into the project's `.claude/skills/` or `.agents/skills/` folder.

The skill runs a fixed version of wivo (`npx @matterandmotion/wivo@0.2.0`), so every agent and every computer makes the same files. A new wivo version comes with a matching update of the skill.

## Using it

```sh
npx @matterandmotion/wivo@0.2.0 check
npx @matterandmotion/wivo@0.2.0 images media/team.jpg --out public/images --role hero
npx @matterandmotion/wivo@0.2.0 videos media/reel.mov --out public/videos --use background
```

| Command                                         | What it does                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `wivo check`                                    | Checks that wivo works here: Node, and a test encode with each engine  |
| `wivo info <files or folders>`                  | Size, kind (photo or graphic), duration, frame rate, codec, HDR, sound |
| `wivo images <files or folders> --out <folder>` | Optimizes images                                                       |
| `wivo videos <files or folders> --out <folder>` | Optimizes videos                                                       |

Folders are searched for images or videos, including subfolders, skipping the output folder.

**Options for both:**

- `--out <folder>`: where the files go, e.g. `public/images`.
- `--path <url path>`: the folder's URL path in the markup. By default it's worked out from a `public/` or `static/` folder: `public/images` gives `/images/`.
- `--markup html|jsx`: HTML also suits Astro, Svelte and Vue templates. JSX uses React's names (`srcSet`, `autoPlay`).
- `--dry-run`: shows what would be made, without making it.
- `--json`: prints the results as JSON, for scripts and agents.

**Outputs:**

- They're named after the source: `IMG 4821 (Final).JPG` becomes `img-4821-final-800w.avif` and so on.
- Files with the same names are replaced, so running again updates them.
- Originals are never changed: wivo refuses to write over a source file.
- Each output folder gets a `manifest.json` listing every file with its size and markup. A `manifest.json` wivo didn't write, such as a web app manifest, is left alone.
- The exit code is 0 when everything worked, 1 when a file failed (the rest are still made), and 2 for a mistake in the command.

## Images

`--mode responsive` (the default) makes several widths in modern formats, plus `<picture>` markup. Each image has a role, which sets its widths and the `sizes` attribute:

| Role      | Widths (px)                | `sizes`                                                     |
| --------- | -------------------------- | ----------------------------------------------------------- |
| `hero`    | 640, 960, 1280, 1920, 2560 | `100vw`                                                     |
| `content` | 400, 800, 1200, 1600       | `(min-width: 800px) 800px, 100vw`                           |
| `card`    | 400, 800                   | `(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw` |
| `graphic` | 800, 1600                  | `(min-width: 800px) 800px, 100vw`                           |

- **`--role auto`** (the default) makes graphics (logos, screenshots, flat illustrations) Graphic and photos Content. JPEGs are always photos.
- **Images are never enlarged.** Widths larger than the original are dropped. If the original falls between two widths, its own width is added, unless it's within 15% of the largest one kept.
- **Tall hero photos stop at 2560 px high.** A page has to fit a tall photo within the screen, so its widths stop where the height reaches 2560 px, and that width is added. Content and card photos keep every width.
- **Photos** become AVIF with a JPEG fallback, or a WebP fallback if they're transparent. **Graphics** become lossless WebP with a PNG fallback.
- **`--quality lower|balanced|higher`** sets AVIF 45, 58 or 70, and JPEG and WebP 70, 80 or 88.
- **Markup:** hero images load eagerly with `fetchpriority="high"`. The rest are lazy-loaded with `sizes="auto, …"`. The `sizes` values are starting points: adjust them to the layout.
- **`--placeholder`** adds the image's average colour as an inline `background-color`, shown until it loads. Off by default, because a strict Content Security Policy blocks inline styles.

`--mode master` makes one file per image, up to `--master-size` (1920, 2560 or 3840; default 2560): JPEG at quality 90 for photos, PNG for graphics and transparent images. The size limits a photo's longest side, so a tall photo isn't needlessly large, and a graphic's width, so tall screenshots stay readable. Use it for a CMS, or a framework that makes its own sizes (`next/image`, `astro:assets`, Nuxt Image).

Every image:

- EXIF orientation is applied, so the pixels are the right way up.
- Colour profiles (Display P3, Adobe RGB, CMYK, …) are converted to sRGB.
- Metadata is removed: EXIF, GPS location, camera details.
- Resizing uses Lanczos-3.

Reads JPEG, PNG, WebP, AVIF, GIF (first frame) and TIFF. HEIC photos from iPhones need exporting as JPEG first.

## Videos

Each video has a use, which sets everything about it:

|                         | `background` (default)                           | `hero`                                           | `content`                                 |
| ----------------------- | ------------------------------------------------ | ------------------------------------------------ | ----------------------------------------- |
| For                     | Decorative video that loops behind text          | The large video at the top of a page             | Video people choose to watch              |
| Size                    | Up to 720p                                       | Up to 1080p                                      | Up to 1080p                               |
| Frame rate              | Up to 30                                         | Up to 30                                         | Up to 60                                  |
| Quality (CRF, Balanced) | 28                                               | 26                                               | 25                                        |
| Sound                   | Removed                                          | Removed, unless `--sound keep`                   | Kept (AAC), unless `--sound remove`       |
| Keyframes               | Every 4 s                                        | Every 4 s                                        | Every 2 s                                 |
| Poster                  | First frame                                      | First frame                                      | 10% in, at most 5 s                       |
| Markup                  | `autoplay muted loop playsinline`, `aria-hidden` | The same, plus a poster preload for the `<head>` | `controls preload="metadata" playsinline` |

- **`--quality lower|balanced|higher`** moves the CRF by +3, 0 or −3: roughly 0.7×, 1× and 1.4× the size.
- **Never enlarged.** Videos fit the use's size by orientation (landscape, portrait or square) with even sides. Faster frame rates are divided down evenly: 60 becomes 30, 59.94 becomes 29.97, 50 becomes 25.
- **The poster** is a progressive JPEG (quality 80) of a frame of the output, so nothing jumps when playback starts.
- **Markup:** `width` and `height` reserve the space. For autoplaying video longer than 5 seconds, wivo reminds you that it needs a way to pause (WCAG 2.2.2).

Every video:

- H.264 High profile at the right level, 8-bit 4:2:0, BT.709, in an MP4 with the index first (fast start).
- HDR (HLG and PQ, as phones record) is tone-mapped to standard range.
- Rotation is applied. Variable frame rates become constant.
- Metadata is removed, including location. Encodes are reproducible: the same video and settings give the same bytes.
- A bitrate cap stops grainy footage ballooning.

Reads MP4, MOV, M4V, WebM, MKV, AVI, MTS and M2TS, in H.264, HEVC, VP8, VP9, ProRes, DNxHD, MPEG-4, MPEG-2 or Motion JPEG, up to 4.5 GB. Not AV1.

## Speed

WebAssembly is slower than native code, and video most of all. On an 8-core laptop:

- **Images:** a 1920 px photo as a responsive set takes about 16 s, nearly all of it AVIF. Several images are made at once, so a batch of six took 75 s.
- **Videos:** about 3 s per second of video at 720p, and 5–6 s at 1080p. A 2-minute 1080p video takes around 10 minutes. 4K and HDR sources are slower again.

## How it works

- **Images:** [wasm-vips](https://github.com/kleisauke/wasm-vips) (libvips) decodes, converts colour, resizes and encodes JPEG (mozjpeg), WebP and PNG. [jSquash](https://github.com/jamsinclair/jSquash) encodes AVIF, in worker threads so several encode at once.
- **Videos:** [ffmpeg-lite](https://github.com/matterandmotion/ffmpeg-lite), FFmpeg 5.1 and x264 compiled to WebAssembly. It reads the video from disk in slices, so even a large file is never loaded into memory. Thread counts are fixed, so the output is byte-identical to Video Optimizer's in the browser.
- The planning code (sizes, frame rates, quality, colour, markup) is shared with the two web tools.

## Development

Requires Node 22+, pnpm, and `ffmpeg` on your PATH (the tests make their test videos with it).

```sh
pnpm install
pnpm check          # type check
pnpm test           # unit tests, and the engines end to end
pnpm build          # dist/
pnpm test:smoke     # the built CLI as its own process (after pnpm build); needs only Node
```

The skill's test cases are in `skills/wivo/evals/`: realistic requests in small Astro, Next.js and plain HTML projects, with the checks a good result passes. With Claude Code they run with `claude plugin eval skills/wivo --scaffold --allow-tools Write,Edit,Bash` (real model runs). The test media is made with the native `ffmpeg`.

Pull requests go to `staging`. `staging` is merged into `main`.

To release a version:

1. In one pull request, set the new version in `package.json`, in the plugin's `version` in `.claude-plugin/marketplace.json`, and in every pinned `@matterandmotion/wivo@…` (this README, `SKILL.md`, `references/setup.md`).
2. Merge `staging` into `main`.
3. Straight after, run **Actions → Publish → Run workflow** on `main`. It runs the checks and tests, publishes the package to npm with trusted publishing, and creates the GitHub release with the package and its SHA-256.

## Third-party software

wivo installs these as separate npm packages:

- [@matterandmotion/ffmpeg-lite](https://github.com/matterandmotion/ffmpeg-lite): **GPL-2.0-or-later**. FFmpeg (built with `--enable-gpl`) and x264, with zimg and zlib. The complete source of each version is attached to its release. wivo talks to it only through FFmpeg's command-line arguments.
- [wasm-vips](https://github.com/kleisauke/wasm-vips): MIT. Contains libvips (LGPL-2.1-or-later) and the libraries listed in its `versions.json`, under their own licences.
- [@jsquash/avif](https://github.com/jamsinclair/jSquash): Apache-2.0. Contains libavif (BSD-2-Clause) and libaom (BSD-2-Clause, with the AOMedia patent licence).

## License

MIT. See [LICENSE](LICENSE).
