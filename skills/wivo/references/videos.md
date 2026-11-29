# Videos

## Contents

- The three uses
- Choosing the use
- Sound
- Long videos and loops
- What happens to every video
- Posters
- Markup
- Pausing autoplaying video
- Captions
- Names and the manifest
- What wivo can't read

## The three uses (`--use`)

|                           | `background` (default)                                  | `hero`                                                 | `content`                                 |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------- |
| For                       | Decorative video that loops behind text or in a section | The large video at the top of a page                   | Video people choose to watch              |
| Size                      | Up to 720p                                              | Up to 1080p                                            | Up to 1080p                               |
| Frame rate                | Up to 30                                                | Up to 30                                               | Up to 60                                  |
| Quality (CRF at Balanced) | 28                                                      | 26                                                     | 25                                        |
| Bitrate cap               | 3 Mbit/s                                                | 6 Mbit/s                                               | 8 Mbit/s                                  |
| Sound                     | Removed                                                 | Removed, unless `--sound keep`                         | Kept as AAC, unless `--sound remove`      |
| Keyframes                 | Every 4 s                                               | Every 4 s                                              | Every 2 s (quick seeking)                 |
| Poster                    | First frame                                             | First frame                                            | 10% in, at most 5 s                       |
| Markup                    | `autoplay muted loop playsinline`, `aria-hidden`        | The same, without `aria-hidden`, plus a poster preload | `controls preload="metadata" playsinline` |

- **`--quality lower|higher`** moves the CRF by +3 or −3: roughly 0.7× or 1.4× the size.
- **Sizes fit by orientation:** landscape up to 1280 × 720 (or 1920 × 1080), portrait up to 720 × 1280, square up to 720 × 720. Videos are never enlarged.
- **Frame rates above the cap are divided evenly:** 60 becomes 30, 59.94 becomes 29.97, 50 becomes 25, 120 becomes 30.

## Choosing the use

- **`background`:** the video is decoration. Text or other content sits on top of it, or it fills a section as texture. Nobody needs to watch it from the start or hear it. This is the smallest file, and right for most autoplaying loops.
- **`hero`:** the video is the main visual at the top of a page and carries detail worth showing at 1080p. It still autoplays muted and loops, with no controls.
- **`content`:** someone presses play on purpose: product demos, talks, interviews, tutorials, case studies. It has sound and controls. 60 fps is kept for screen recordings and demos, where 30 fps looks choppy.

If the user says "background video" or "hero video" loosely, check how the page uses it. An autoplaying banner video with text on top is usually `background`. A video with a play button is `content`.

## Sound

- **`background`** always removes sound: browsers only autoplay muted video, so its sound would never play.
- **`hero`** removes sound unless you pass `--sound keep`, e.g. for a hero with an unmute button.
- **`content`** keeps sound unless you pass `--sound remove`:
  - stereo at 128 kbit/s, or mono at 64 kbit/s
  - surround sound is mixed down to stereo
- **Sound in a codec wivo can't read** (e.g. DTS) is left out, with a warning. The video is still made.

## Long videos and loops

- **Loops longer than about 60 s** get a warning. Long loops are heavy to load, and their start and end are easy to notice. If the user wants a shorter loop, it has to be cut before wivo: wivo can't trim yet.
- **Speed:** about 3 s per second of video at 720p, and 5–6 s at 1080p, on a recent laptop. HDR and 4K sources are slower still: decoding 4K HEVC is slow in WebAssembly.
  - Before a long job, tell the user roughly how long it will take.
  - Use a long timeout, or run it in the background.
  - wivo prints its progress to stderr (every 25% without a terminal).
- **Several videos** in one command are encoded one after another, each with every core.

## What happens to every video

- **Format:** H.264 High profile at the level that fits its size and frame rate, 8-bit 4:2:0. It plays in every browser and on every phone from the last decade.
- **Fast start:** an MP4 with its index first, so playback starts before the whole file has loaded.
- **Colour:** converted to and tagged BT.709. HDR (HLG and PQ, as phones record by default) is tone-mapped to standard range, with a warning noting it.
- **Rotation** from phones is applied to the pixels.
- **Frame rate:** variable frame rates become constant.
- **Metadata is removed,** including location.
- **Reproducible:** the same video and settings give the same bytes, on any computer.

## Posters

Every video gets a poster: a progressive JPEG at quality 80, the size of the video, named `<name>-poster.jpg`.

- It's taken from the encoded output, so it matches the first frame and nothing jumps when playback starts.
- The poster is what people see while the video loads. It's also what they see if autoplay doesn't happen, such as iOS Low Power Mode or reduced data.
- It's often the page's Largest Contentful Paint. That's why a hero gets a poster preload.

## Markup

The JSON result's `markup` has three parts:

- **`body`:** the `<video>` element. `width` and `height` reserve the space. Keep them, and size it with CSS (e.g. `width: 100%; height: auto`, or `object-fit: cover` for a background).
- **`head`:** hero only. A `<link rel="preload" as="image">` for the poster, for the page's `<head>`. See [frameworks.md](frameworks.md) for where the head is in each framework.
- **`notes`:** things to act on: pausing, captions, and React's `muted` quirk.

**JSX** (`--markup jsx`):

- It uses `autoPlay`, `playsInline` and self-closing `<source />`.
- React has long set `muted` as a property only, so server-rendered HTML can lack the attribute, and iOS then won't autoplay.
- Check the rendered HTML. If `muted` is missing, a common fix is setting it in an effect (`ref.current.muted = true`, then `play()`), or rendering the video only on the client.

## Pausing autoplaying video

WCAG 2.2.2 asks for a way to pause anything that moves for more than 5 seconds. People who set "reduce motion" shouldn't get autoplay at all. If the project has no pattern for this yet, this small one works anywhere. Adapt the class names and styling to the project:

```html
<div class="video-loop">
  <!-- the <video> from wivo's markup -->
  <button type="button" class="video-loop-toggle">Pause video</button>
</div>
<script>
  for (const box of document.querySelectorAll('.video-loop')) {
    const video = box.querySelector('video')
    const button = box.querySelector('.video-loop-toggle')
    const show = () => (button.textContent = video.paused ? 'Play video' : 'Pause video')
    button.addEventListener('click', () => (video.paused ? video.play() : video.pause()))
    video.addEventListener('play', show)
    video.addEventListener('pause', show)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) video.pause()
    show()
  }
</script>
```

In a component framework, write the same logic in the component: a ref to the video, a button, and the reduced-motion check on mount.

## Captions

Content videos with speech need captions, for deaf and hard-of-hearing viewers, and anyone watching muted. The markup has a commented-out `<track kind="captions">`.

- wivo doesn't make captions.
- If the user has a `.vtt` file, put it next to the video and uncomment the `<track>`.
- If not, tell them it's still needed.

## Names and the manifest

- **Names** come from the source: `IMG_4821 (Final).MOV` becomes `img-4821-final.mp4` and `img-4821-final-poster.jpg`. Rename the original first for a meaningful name.
- **Re-running** replaces files of the same name.
- **Originals are never replaced.**
- **`manifest.json`** in the output folder lists each video with its source, output, poster and markup. It's shared with images when they go to the same folder.

## What wivo can't read

| Source                     | What to do                            |
| -------------------------- | ------------------------------------- |
| AV1 video                  | Export as H.264 or HEVC first         |
| ProRes RAW, Blackmagic RAW | Export as ProRes, H.264 or HEVC first |
| Files over 4.5 GB          | Trim, or export a smaller copy first  |
| Animated GIF               | Not supported yet as a video source   |

wivo reads MP4, MOV, M4V, WebM, MKV, AVI, MTS and M2TS. The video can be H.264, HEVC (including iPhone and Pixel HDR), VP8, VP9, ProRes, DNxHD, MPEG-4, MPEG-2 or Motion JPEG.
