# Copyright 2026 DATA @ UHN. See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

# Docling processing daemon.
#
# Serves POST /parse with a path under the shared /shared-docs volume. LibreOffice prep
# and Docling both run in this container and write the Markdown beside the staged file.
#
# Build, from the repo root:
#   mvn install -Pdocker -pl modules/documents/processing
# or, without Maven:
#   docker build -t iap/docling modules/documents/processing
#
# Run (shared docs mounted; publish only to loopback). On Linux, --user has to name whoever
# owns the host directory behind /shared-docs ("id -u:id -g"): the image's own user is 10001,
# and a bind mount arrives with the host's ownership on top of the image layer, so without it
# the daemon cannot write {stem}.md back. It does not matter on Docker Desktop.
# An overridden uid has no /etc/passwd entry, so Docker sets HOME=/, which is not writable --
# hence -e HOME=/tmp, the same thing docker-compose.yml does. --init gives the container a
# reaper at PID 1: without one, a soffice.bin that outlives its launcher reparents to the
# Python daemon, which never wait()s, and the zombies accumulate. --stop-timeout matches
# docker-compose.yml's stop_grace_period: the daemon closes its listener and lets an
# in-flight conversion finish, and a PDF near IAP_MAX_INPUT_PAGES can still be converting
# well past five minutes — SIGKILL in that window is the case the drain exists to avoid.
#   docker run --rm -p 127.0.0.1:18765:18765 \
#     --init --user "$(id -u):$(id -g)" -e HOME=/tmp --stop-timeout 900 \
#     -v /path/to/shared-docs:/shared-docs \
#     --cpus=4 --memory=8g iap/docling

# Pinned by digest, for the reason requirements.txt gives for pinning the Python packages:
# the layer below bakes model weights, and a floating tag lets the same commit produce
# materially different images. The tag moved with every CPython patch
# release and every rebuild of the base layer. Re-pin deliberately; the tag stays for
# readability.
#
# What this does *not* freeze: the apt packages installed below. `apt-get install` resolves
# against Debian's archive at build time, so they float even with the base image fixed. That
# includes the font and libraries LibreOffice draws with, so its output can change too. Freezing
# them means pinning versions in the install list, or a snapshot.debian.org source. Only
# LibreOffice itself is pinned.
FROM python:3.15-slim@sha256:08a4c22c92b79ec821a7ad49768480039ee5b7accac3955228e75366e30abc8e AS base

# libgl1, libglib2.0-0 and libgomp1 are the imaging and OpenMP libraries Docling's PDF pipeline
# needs. curl downloads LibreOffice and runs the health check. The rest is a font and the system
# libraries LibreOffice links against: its packages depend only on each other.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libgl1 \
        libglib2.0-0 \
        libgomp1 \
        curl \
        fonts-dejavu-core \
        libcairo2 \
        libcups2 \
        libdbus-1-3 \
        libfontconfig1 \
        libfreetype6 \
        libnss3 \
        libx11-6 \
        libx11-xcb1 \
        libxext6 \
        libxinerama1 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    # One thread per process: the daemon's own ProcessPoolExecutor owns the parallelism, and
    # letting each worker also thread out oversubscribes the container's CPU quota.
    OMP_NUM_THREADS=1 \
    DOCLING_NUM_THREADS=1 \
    # The layout model triggers torch.compile, whose TorchInductor backend needs a C++
    # compiler at runtime; this slim image has none, so every conversion would fail with
    # InvalidCxxCompiler. Eager mode loses little on CPU with single-threaded workers.
    TORCHDYNAMO_DISABLE=1 \
    # Where the baked weights live. download_models() saves into DOCLING_ARTIFACTS_PATH,
    # and Docling reads them back from that same layout at runtime.
    DOCLING_ARTIFACTS_PATH=/opt/models/docling \
    HF_HOME=/opt/models/hf \
    IAP_SHARED_DOCS=/shared-docs

WORKDIR /app

# Pinned in requirements.txt rather than inline: the layer below bakes model weights whose
# contents depend on the docling version, so an unbounded range let the same commit produce
# materially different images.
COPY requirements.txt /app/requirements.txt
# Two dependencies publish no wheel for this Python, so pip compiles them: tree-sitter in C and
# pyclipper in C++. The compilers are removed in the same layer, and the image keeps none.
# libc6-dev is named because gcc only recommends the C headers.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc g++ libc6-dev \
    && pip install --no-cache-dir -r /app/requirements.txt \
    && apt-get purge -y --auto-remove gcc g++ libc6-dev \
    && rm -rf /var/lib/apt/lists/*

# The user comes before the weights, and the weights are downloaded as that user. A later
# "chown -R /opt/models" would rewrite the ownership of every model file, and a metadata change
# is enough to copy a file into the new layer, so the multi-GB weights ended up stored twice in
# the image. Owning them from the start costs nothing: these are empty directories here.
RUN mkdir -p /opt/models /shared-docs \
    && useradd --create-home --uid 10001 docling \
    && chown docling:docling /app /opt/models /shared-docs
USER docling

# Bake the model weights into the image. Without this the first conversion tries to reach
# huggingface.co and fails on any host with no egress or with TLS interception — the container
# would start healthy and then fail every real request. Downloading at build time also makes
# startup deterministic and lets the runtime stay fully offline (see the ENV below).
#
# Only what docling_config actually turns on. The three defaults switched off below are
# ~675 MB plus the RapidOCR weights, all of it downloaded and never loaded: CodeFormulaV2
# (640 MB; do_code_enrichment and do_formula_enrichment are False), DocumentFigureClassifier
# (34 MB; do_picture_classification is False) and RapidOCR (do_ocr is False). Turning a do_*
# option back on in docling_config means turning its model back on here, or the conversion
# fails offline at runtime. with_layout has no such flag: it always fetches every engine
# variant, so the 171 MB ONNX copy of the layout model comes along unused either way.
RUN python -c "import os; from pathlib import Path; from docling.utils.model_downloader import download_models; download_models(output_dir=Path(os.environ['DOCLING_ARTIFACTS_PATH']), with_tableformer=True, with_tableformer_v2=False, with_code_formula=False, with_picture_classifier=False, with_rapidocr=False)" \
    && find /opt/models -type d -name '.locks' -prune -exec rm -rf {} +

# Now that we have the models downloaded, we can turn HF offline.
#
# HF_HOME moves somewhere writable for the rest of the container's life. /opt/models is
# owned by uid 10001 at mode 0755, so an overridden --user (which is how a bind mount is
# made writable — see the run example above) cannot write under it, and the HF stack does
# create lock files there, which is why the download step prunes .locks. Nothing needs the
# baked cache at runtime: the weights come from DOCLING_ARTIFACTS_PATH, and both the PDF
# and DOCX paths were verified to convert with HF_HOME moved.
ENV TRANSFORMERS_OFFLINE=1 \
    HF_HUB_OFFLINE=1 \
    HF_HOME=/tmp/hf

# LibreOffice converts DOC and DOCX for Docling. Debian stable stays on the LibreOffice it shipped
# with, so this is The Document Foundation's build, from its archive, which keeps every release so
# an old commit still builds. It comes after the model weights so a new version leaves them cached.
# LibreOffice bundles its own libraries, so their security fixes arrive only with a new version;
# update-build-tools.yml proposes each one.
USER root
ARG LIBREOFFICE_VERSION=26.8.3.1
ARG LIBREOFFICE_SHA256_AMD64=e7cd3538e85818ff9dd9bb65386769fde927011242aace5a144989f4000dcabf
ARG LIBREOFFICE_SHA256_ARM64=378a0766e4a815a5a96fb7473f346d072e23e3cc28606bdc8cd6f834cfaa14db
# Only what Writer needs: the core, Writer, the fonts and images they require, the XSLT filters
# that read Word 2003 XML, and the base package, which the last glob matches. The DOC and DOCX
# conversions need no JRE.
RUN case "$(dpkg --print-architecture)" in \
        amd64) folder=x86_64 platform=x86-64 sha256="$LIBREOFFICE_SHA256_AMD64" ;; \
        arm64) folder=aarch64 platform=aarch64 sha256="$LIBREOFFICE_SHA256_ARM64" ;; \
        *) echo "No LibreOffice build for $(dpkg --print-architecture)" >&2; exit 1 ;; \
    esac \
    && curl -fsSL --retry 5 --retry-all-errors -o /tmp/libreoffice.tar.gz \
        "https://downloadarchive.documentfoundation.org/libreoffice/old/$LIBREOFFICE_VERSION/deb/$folder/LibreOffice_${LIBREOFFICE_VERSION}_Linux_${platform}_deb.tar.gz" \
    && echo "$sha256  /tmp/libreoffice.tar.gz" | sha256sum -c - \
    && mkdir /tmp/libreoffice \
    && tar -xzf /tmp/libreoffice.tar.gz -C /tmp/libreoffice --strip-components=1 \
    && cd /tmp/libreoffice/DEBS \
    && dpkg -i *-ure_*.deb *-ooofonts_*.deb *-core_*.deb *-images_*.deb *-graphicfilter_*.deb \
        *-writer_*.deb *-xsltfilter_*.deb *-en-us_*.deb libreoffice*.[0-9]_*.deb \
    && ln -s /opt/libreoffice*/program/soffice /usr/local/bin/soffice \
    && soffice --headless --version \
    && cd / \
    && rm -rf /tmp/libreoffice /tmp/libreoffice.tar.gz
USER docling

COPY --chown=docling:docling src/main/python/ /app/

EXPOSE 18765

HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
    CMD curl -fsS http://127.0.0.1:18765/health || exit 1

# 0.0.0.0 is required here and cannot be tightened to 127.0.0.1: Docker forwards a published port
# to the container's eth0 address. Confine it from the host side by publishing to 127.0.0.1.
# Mount the same /shared-docs volume the main app uses so path-based /parse can read and write.
ENTRYPOINT ["python", "docling_daemon.py", "--host", "0.0.0.0", "--port", "18765"]
