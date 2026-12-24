# OrbitNotes

Write class notes, draw a diagram, and work through the numbers on the same page.

**[Open in your browser](https://joenotes.vercel.app)** · [All downloads and checksums](https://github.com/shmoogus34/OrbitNotes/releases/latest)

| Computer | Download | Open |
| --- | --- | --- |
| Mac with Apple silicon | [Mac ZIP](https://github.com/shmoogus34/OrbitNotes/releases/latest/download/OrbitNotes-Mac-arm64.zip) | Unzip and drag OrbitNotes into Applications |
| Mac with Intel | [Intel ZIP](https://github.com/shmoogus34/OrbitNotes/releases/latest/download/OrbitNotes-Mac-x64.zip) | Unzip and drag OrbitNotes into Applications |
| Windows x64 | [Windows ZIP](https://github.com/shmoogus34/OrbitNotes/releases/latest/download/OrbitNotes-Windows-x64.zip) | Extract the whole folder, then open OrbitNotes.exe |
| Linux x64 | [Linux archive](https://github.com/shmoogus34/OrbitNotes/releases/latest/download/OrbitNotes-Linux-x64.tar.gz) | Extract and run OrbitNotes from its folder |
| Chromebook or other computer | [Browser app](https://joenotes.vercel.app) | Use a current browser. For installation, use the browser’s Install app menu if available. |

Desktop packages are preview builds. Mac builds are ad hoc signed and have no Apple notarization. Windows builds have no publisher signature. If your operating system blocks a download, use the browser app. Apple silicon is the desktop test platform.

## Start writing

- Choose **Use on this device** in the browser, or launch the desktop app to work locally. Desktop account controls are in workspace settings.
- To sync between devices, create a unique username and password, then sign in with the same credentials on each device. There is currently no email-based password recovery; keep your password safe.
- Type `/table`, `/frac`, or `/sheet` in a note. Open a sheet from its preview and return through the note name above it. The browser downloads the spreadsheet engine on demand. Desktop builds include it.
- Create a notebook to draw, highlight, and organize handwriting. Drag items in the sidebar to reorder them.
- Back up important work before switching accounts or devices. The browser’s local workspace is separate from signed-in notes. Export a backup to transfer local work.

## Privacy and limits

Cloud sync stores a compressed copy of your workspace and recovery revisions in Supabase. The database checks account ownership. This is not end-to-end encryption. Browser backups and desktop files stay on disk. On desktop, signing out leaves a local copy accessible. Use separate OS profiles on shared computers.

AI is optional. Configure your own provider credentials on desktop. Web AI is restricted to explicitly authorized accounts; a new account does not grant access to the site owner’s AI credentials. Requests may send prompts, note context, selected handwriting and workspace metadata to Groq or NVIDIA. Do not include personal data in public issues.

## Build from source

Use Node 24 and npm. Run `npm ci --ignore-scripts`, then `npm run dev`. Local writing works without server credentials. For cloud accounts see [database setup](supabase/README.md).

- `npm test -- --maxWorkers=2` runs unit tests with coverage.
- `node --test desktop/*.test.cjs scripts/build-portable.test.mjs` checks desktop services and packaging.
- `npx playwright test tests/access.spec.ts tests/sheet-note.spec.ts` runs browser smoke tests with Chrome installed.
- `npm run build` builds the browser application. Serve with COOP same-origin and COEP require-corp for spreadsheets.
- `npm run build:mac` on macOS requires the Swift toolchain. Set MAC_ARCH=x64 for Intel.
- After the web build, run `node scripts/build-portable.mjs` on macOS with zip and tar for Windows and Linux.

## License

Original OrbitNotes code and documentation are available under the [MIT License](LICENSE). Bundled third-party components remain under their respective licenses, including [the LibreOffice/ZetaOffice spreadsheet engine and PDF.js](public/joecells/THIRD-PARTY-NOTICES.txt), [KaTeX font terms](public/fonts/FONT-LICENSE.txt), and the runtime and dependency notices included in the application. The MIT license does not replace those licenses.

The release retains legacy JoeNotes storage identifiers for compatibility.

## Build a desktop release

On macOS with the Swift toolchain, Node 24, and the dependencies installed, run
`node scripts/package-release.mjs /path/to/new-empty-output-directory`. The
command builds Apple silicon and Intel Mac ZIPs, a Windows x64 ZIP, and a Linux
x64 tarball. It checks the Mac signatures and architectures after extraction,
checks archive contents, and writes `SHA256SUMS.txt`. The ZIPs and tarball are
portable packages, not installers. No app is installed or uploaded. Windows
and Linux archives are cross-built; test them natively before claiming support
on a particular OS version.

To check a download, compare its SHA-256 to the matching entry in the published
`SHA256SUMS.txt`. On macOS use `shasum -a 256 filename`, on Linux
`sha256sum filename`, or in PowerShell `Get-FileHash filename -Algorithm SHA256`.
