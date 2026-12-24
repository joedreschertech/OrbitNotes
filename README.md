# OrbitNotes

Write class notes, draw a diagram, and work through the numbers on the same page.

**[Open in your browser](https://orbitnotes.vercel.app)** · [All downloads and checksums](https://github.com/joedreschertech/OrbitNotes/releases/latest)

The original JoeNotes web address remains available for existing local browser workspaces. Sign in with the same account to sync your notes on the new address.

## Installation

### macOS (recommended: DMG)

Choose the right installer for your Mac. To check, open **Apple menu → About This Mac**:
a Chip labeled M1, M2, M3, M4, or newer means Apple silicon; an Intel Processor means Intel.

| Mac | Installer |
| --- | --- |
| Apple silicon (ARM64) | **[Download for Mac — Apple silicon (.dmg)](https://github.com/joedreschertech/OrbitNotes/releases/latest/download/OrbitNotes-Mac-arm64.dmg)** |
| Intel (x64) | **[Download for Mac — Intel (.dmg)](https://github.com/joedreschertech/OrbitNotes/releases/latest/download/OrbitNotes-Mac-x64.dmg)** |

1. Open the downloaded **.dmg** file.
2. Drag **OrbitNotes** onto the **Applications** shortcut in the disk image.
3. Eject the disk image, then open OrbitNotes from Applications.
4. Choose local writing or create an account to sync between devices.

### Windows, Linux, and the web

| Platform | Download | Install |
| --- | --- | --- |
| Windows x64 | [Windows ZIP](https://github.com/joedreschertech/OrbitNotes/releases/latest/download/OrbitNotes-Windows-x64.zip) | Extract the entire folder, then open OrbitNotes.exe. |
| Linux x64 | [Linux archive](https://github.com/joedreschertech/OrbitNotes/releases/latest/download/OrbitNotes-Linux-x64.tar.gz) | Extract and run OrbitNotes from its folder. |
| Chromebook or other devices | [Open in your browser](https://orbitnotes.vercel.app) | Use a current browser; choose Install app if available. |

Desktop downloads are preview builds. Mac apps are ad hoc signed and not Apple-notarized, and Windows apps are not publisher-signed. If your operating system blocks the app, use the browser version. Mac Apple silicon and the Intel build under Rosetta passed spreadsheet tests; Linux passed native edit and persistence tests. The Windows package was verified but not run on Windows.

The original Mac ZIP files remain available as [legacy downloads](https://github.com/joedreschertech/OrbitNotes/releases/latest) for compatibility.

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
command builds drag-to-Applications DMGs and ZIPs for Apple silicon and Intel Macs, a Windows x64 ZIP, and a Linux x64 tarball. It checks the Mac signatures and architectures after extraction and verifies each mounted disk image, checks archive contents, and writes `SHA256SUMS.txt`. The DMGs provide drag-to-Applications installation, and the ZIPs and tarball are portable packages. No app is installed or uploaded. Windows
and Linux archives are cross-built; test them natively before claiming support
on a particular OS version.

To check a download, compare its SHA-256 to the matching entry in the published
`SHA256SUMS.txt`. On macOS use `shasum -a 256 filename`, on Linux
`sha256sum filename`, or in PowerShell `Get-FileHash filename -Algorithm SHA256`.
