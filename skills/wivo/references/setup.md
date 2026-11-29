# Setting up wivo

wivo needs **Node.js 22 or later**, and nothing else. Its image and video encoders are WebAssembly, installed with it, so there's no ffmpeg, libvips or ImageMagick to install on any operating system.

## When `wivo check` fails

Read its output first: it names what failed.

| Output                                              | Cause                  | What to do                                                                                                 |
| --------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npx: command not found`, `node: command not found` | Node isn't installed   | Install Node (below)                                                                                       |
| `wivo needs Node 22 or later`                       | Node is too old        | Install a current Node (below)                                                                             |
| `FAIL Node: … wivo needs 22 or later`               | Node is too old        | Install a current Node (below)                                                                             |
| `ENOTFOUND`, `ETIMEDOUT`, `EAI_AGAIN` from npm      | No network, or a proxy | See "Network" below                                                                                        |
| `FAIL Images` or `FAIL Videos` with an error        | Something unexpected   | Show the user the whole output, and suggest reporting it at https://github.com/matterandmotion/wivo/issues |

## Installing Node

Installing software changes the user's computer and may need their password. Show them the commands, and ask them to run them, or ask before running them yourself. Check the current version with `node --version`.

**macOS:**

- With Homebrew: `brew install node`
- Without it: the installer from https://nodejs.org/en/download

**Windows:**

- `winget install OpenJS.NodeJS.LTS` in PowerShell or Terminal, or the installer from https://nodejs.org/en/download.
- Open a new terminal afterwards, so the new PATH applies.

**Linux:**

- Distribution packages are often older than Node 22.
- Use the commands for the user's distribution at https://nodejs.org/en/download (NodeSource), or a version manager:
  - nvm: `nvm install --lts`
  - fnm: `fnm install --lts`

If the project pins a Node version (`.nvmrc`, `.node-version`, `engines` in `package.json`, `volta`) and it's older than 22, don't change it without asking. A version manager can run wivo on a newer Node beside it, e.g. `nvm exec 22 npx @matterandmotion/wivo@0.1.0 check`.

## Network

The first `npx @matterandmotion/wivo@0.1.0` downloads wivo and its engines (about 35 MB) from the npm registry. Later runs use npm's cache.

- **Behind a proxy:** npm reads `HTTPS_PROXY` and `npm config get proxy`. Ask the user for their proxy settings rather than guessing.
- **Offline:** if it was run once before on this machine, `npx --offline @matterandmotion/wivo@0.1.0 …` uses the cache.

## Adding wivo to a project

Teams that optimize media often can pin wivo in the project:

```sh
npm install --save-dev @matterandmotion/wivo@0.1.0
```

(or `pnpm add -D`, `yarn add -D`). `npx @matterandmotion/wivo@0.1.0` then uses the project's copy, with no download. Keep the version the same as in SKILL.md, so the files match these instructions.

## Speed and memory

- wivo uses every CPU core. A laptop on battery or a small CI runner is slower.
- A video's memory use peaks at about 1 GB for 4K HDR sources.
- Videos are read from disk as they're encoded, so even a multi-gigabyte file isn't loaded into memory. Inputs up to 4.5 GB are accepted.
