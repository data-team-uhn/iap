# LibreOffice document conversion in IAP

LibreOffice runs inside the **Python parsing service** (daemon or CLI).
`libreoffice_convert.py` shells out to headless `soffice` before Docling starts. **This**
**module is expected to mostly be run from Docker in deployments, but we provide non-Docker**
**installation instructions below for posterity.**

## Conversions (saved beside the source immediately)

| Incoming | LibreOffice writes               | Docling input    |
| -------- | -------------------------------- | ---------------- |
| `.doc`   | `{stem}.docx`, then `{stem}.pdf` | `{stem}.docx`    |
| `.docx`  | `{stem}.pdf`                     | original `.docx` |
| `.pdf`   | (none)                           | original `.pdf`  |

### Installation

1. If interested in using CLI install LibreOffice from https://www.libreoffice.org/download/ or:

   ```
   # Debian / Ubuntu
   sudo apt update
   sudo apt install libreoffice
   ```

   A distribution package is usually a release or two behind.

   The Docling image does not use Debian's package. It installs the Writer packages of
   The Document Foundation's own `.deb` build, at the version `LIBREOFFICE_VERSION` pins in the
   [Dockerfile](Dockerfile), and no JRE: headless conversion does not need one. Dependabot
   cannot see that version, so
   [update-build-tools.yml](../../../.github/workflows/update-build-tools.yml) opens a pull
   request for each new LibreOffice release.

2. Ensure `soffice` is on the system PATH (or set `IAP_LIBREOFFICE_SOFFICE`). Common locations:
   - Windows: `C:/Program Files/LibreOffice/program/soffice.exe`
   - Windows: `C:/Program Files (x86)/LibreOffice/program/soffice.exe`
   - Linux: `/usr/bin/soffice`
   - Linux: `/usr/lib/libreoffice/program/soffice`
   - Linux, The Document Foundation build: `/opt/libreoffice<version>/program/soffice`
   - macOS: `/Applications/LibreOffice.app/Contents/MacOS/soffice`

   `soffice` must be on the PATH inside the Docling container (the Dockerfile links it into
   `/usr/local/bin`) or on the host when using the CLI. Override the executable with:

   ```
   IAP_LIBREOFFICE_SOFFICE=/usr/bin/soffice
   ```

   On Windows (CLI / local daemon):

   ```
   set IAP_LIBREOFFICE_SOFFICE=C:\Program Files\LibreOffice\program\soffice.exe
   ```

3. Test:

   Windows:

   ```
   "C:\Program Files\LibreOffice\program\soffice.exe" --version
   "C:\Program Files\LibreOffice\program\soffice.exe" ^
     --headless ^
     --convert-to docx ^
     --outdir C:\output ^
     C:\input\test.doc
   ```

   Linux:

   ```
   soffice --version
   soffice --headless \
     --convert-to docx \
     --outdir output \
     input.doc
   ```

### Configuration (env)

| Variable                                       | Default        | Purpose                            |
| ---------------------------------------------- | -------------- | ---------------------------------- |
| `IAP_LIBREOFFICE_SOFFICE`                      | `soffice`      | LibreOffice executable             |
| `IAP_SHARED_DOCS`                              | `/shared-docs` | Shared staging + parse output root |

Nothing starts the daemon for you. When the daemon cannot be reached, parsing fails. There is no
fallback processor.

---

## Shared volume

The caller and the Docling daemon share **`/shared-docs`** (env `IAP_SHARED_DOCS`). Layout:

```
/shared-docs/{uuid}/
  {stem}.pdf|.docx|.doc     # staged by the caller
  {stem}.docx / {stem}.pdf  # LibreOffice conversions (Python)
  {stem}.md                 # the parsed Markdown (Python)
```
