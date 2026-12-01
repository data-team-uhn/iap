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
#

"""Document generation worker: fills a .docx template and converts it to PDF.

Endpoints:
    GET  /health   -> {"status", "ready", "slots"}
    POST /generate -> body {"template": <base64 .docx>, "context": {...}}
                   -> 200 {"docx": <base64>, "pdf": <base64>}
                   -> 400 malformed request, 413 body over the limit
                   -> 422 {"error"} when the template cannot be rendered with that context
                   -> 503 when every conversion slot is busy
                   -> 500 {"error", "reference"}, the details in the log only

Operates synchronously, unlike the Docling daemon, due to how fast it is.

``/generate`` refuses an ``Origin`` header and, when ``IAP_GENERATION_TOKEN`` is set, requires
it as a bearer token, for the reasons :mod:`daemon_utils` gives. ``GET /health`` stays open.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import libreoffice_convert
import render_template
import shared_docs
from daemon_utils import (
    RequestBodyRefused,
    drain_request_body,
    get_daemon_token,
    is_switched_on,
    is_token_ascii,
    read_request_body,
    refuse_unauthorized,
    send_json_response,
)

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 18766

# Env variable containing this service's secret token
TOKEN_ENVIRONMENT_VARIABLE = "IAP_GENERATION_TOKEN"

# Env variable which, if set, tells the script that it is operating in a Docker network
TRUSTED_NETWORK_VARIABLE = "IAP_GENERATION_TRUSTED_NETWORK"

# How many conversions may run at once. Each is its own soffice process with its own profile
SLOTS_VARIABLE = "IAP_GENERATION_MAX_CONCURRENT"
DEFAULT_SLOTS = 2

# The largest template IAP sends, which it reads from the same variable; keep the two in step
MAX_TEMPLATE_BYTES_VARIABLE = "IAP_MAX_TEMPLATE_BYTES"
DEFAULT_MAX_TEMPLATE_BYTES = 10 * 1024 * 1024

# The largest request body read: by default the largest template once base64 has added a third,
# plus room for the values it is filled with
MAX_REQUEST_BYTES_VARIABLE = "IAP_GENERATION_MAX_REQUEST_BYTES"
CONTEXT_ALLOWANCE_BYTES = 2 * 1024 * 1024

# The name the template is written under for the zip-bomb check and the conversion
STAGED_DOCX = "document.docx"
RENDER_CONTEXT = "context.json"
RENDERED_DOCX = "rendered.docx"
RENDERER = Path(render_template.__file__).resolve()

# A caller waits on each request, so the worst case, one render and three soffice runs (direct,
# then through ODT), stays within the 45 s IAP waits for an answer. The soffice limit is the
# one the Docling daemon reads too, with its own 300 s default, so this worker sets its own
# unless the operator did.
RENDER_TIMEOUT_VARIABLE = "IAP_GENERATION_RENDER_TIMEOUT_SECONDS"
DEFAULT_RENDER_TIMEOUT_SECONDS = 10
DEFAULT_CONVERSION_TIMEOUT_SECONDS = 10

# The renderer's address space. The demo's letter peaks at about 36 MB, and renders under 96 MB;
# the rest of the container's memory stays for the other slots and their conversions
RENDER_MEMORY_VARIABLE = "IAP_GENERATION_RENDER_MEMORY_BYTES"
DEFAULT_RENDER_MEMORY_BYTES = 256 * 1024 * 1024

# How often :func:`main` looks for a shutdown request; see docling_daemon for why it polls
SHUTDOWN_POLL_SECONDS = 0.5


def _log_stderr(message: str) -> None:
    """Log one line to the container log."""
    print(message, file=sys.stderr, flush=True)


def _get_slot_count() -> int:
    configured = shared_docs.read_positive_number_from_env(SLOTS_VARIABLE, DEFAULT_SLOTS)
    return configured if configured is not None else DEFAULT_SLOTS


def _get_render_timeout_seconds() -> float:
    configured = shared_docs.read_positive_number_from_env(
        RENDER_TIMEOUT_VARIABLE, DEFAULT_RENDER_TIMEOUT_SECONDS, float, "a number"
    )
    return configured if configured is not None else DEFAULT_RENDER_TIMEOUT_SECONDS


def _get_render_memory_bytes() -> int:
    configured = shared_docs.read_positive_number_from_env(
        RENDER_MEMORY_VARIABLE, DEFAULT_RENDER_MEMORY_BYTES
    )
    return configured if configured is not None else DEFAULT_RENDER_MEMORY_BYTES


def _get_max_request_bytes() -> int:
    template = shared_docs.read_positive_number_from_env(
        MAX_TEMPLATE_BYTES_VARIABLE, DEFAULT_MAX_TEMPLATE_BYTES
    )
    if template is None:
        template = DEFAULT_MAX_TEMPLATE_BYTES
    derived = (template + 2) // 3 * 4 + CONTEXT_ALLOWANCE_BYTES
    configured = shared_docs.read_positive_number_from_env(MAX_REQUEST_BYTES_VARIABLE, derived)
    return configured if configured is not None else derived


class BadRequest(ValueError):
    """The request is not one this endpoint can act on, so the reply is a 400."""


class WorkerState:
    """What every request thread shares."""

    def __init__(self, slots: int) -> None:
        self.slot_count = slots
        # Non-blocking: a caller arriving while every slot is busy is told so, and retries
        self.slots = threading.BoundedSemaphore(slots)
        self.shutdown_requested = False


_STATE: WorkerState | None = None
_SHUTDOWN_REQUESTED = False


def _decode_request(body: bytes) -> tuple[bytes, dict[str, Any]]:
    """The template and the context out of a ``/generate`` body.

    @param body: the raw request body
    @return: the template's bytes and the context
    @raise BadRequest: when the body is not the JSON object this endpoint expects
    """
    try:
        request = json.loads(body)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise BadRequest("the body must be a JSON object") from exc
    if not isinstance(request, dict):
        raise BadRequest("the body must be a JSON object")
    encoded = request.get("template")
    if not isinstance(encoded, str) or not encoded:
        raise BadRequest('"template" must be the base64-encoded .docx')
    context = request.get("context", {})
    if not isinstance(context, dict):
        raise BadRequest('"context" must be a JSON object')
    try:
        template = base64.b64decode(encoded, validate=True)
    except binascii.Error as exc:
        raise BadRequest('"template" is not valid base64') from exc
    return template, context


def generate(template: bytes, context: dict[str, Any]) -> tuple[bytes, bytes]:
    """Render the template and convert the result to PDF.

    @param template: the .docx template's bytes
    @param context: the values its tags refer to
    @return: the rendered .docx and its PDF
    @raise render_template.TemplateError: when the template cannot be rendered
    @raise RuntimeError: when LibreOffice cannot convert the rendered document
    """
    work_dir = Path(tempfile.mkdtemp(prefix="iap-gen-"))
    try:
        # Written out only to be measured: a .docx is a zip, and the request limit bounds it
        # compressed, not what python-docx will hold in memory once it is opened
        staged = work_dir / STAGED_DOCX
        staged.write_bytes(template)
        try:
            shared_docs.refuse_oversized_docx(staged)
        except shared_docs.ParseRequestError as exc:
            raise render_template.TemplateError(str(exc)) from exc

        rendered = _render_apart(staged, context, work_dir)
        staged.write_bytes(rendered)
        # What the template made of it is bounded as the template was, before LibreOffice opens it
        try:
            shared_docs.refuse_oversized_docx(staged)
        except shared_docs.ParseRequestError as exc:
            raise render_template.TemplateError(f"the filled-in document: {exc}") from exc
        pdf = libreoffice_convert.docx_to_pdf(staged, work_dir, log=_log_stderr)
        return rendered, pdf.read_bytes()
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def _render_apart(template: Path, context: dict[str, Any], work_dir: Path) -> bytes:
    """Render in a process of its own, killed when it overruns, so a slot is always given back.

    @param template: the staged template
    @param context: the values its tags refer to
    @param work_dir: where the context and the result are staged
    @return: the rendered .docx's bytes
    @raise render_template.TemplateError: when the template is wrong, or overruns its time or
        memory
    @raise RuntimeError: when the renderer fails for any other reason
    """
    timeout = _get_render_timeout_seconds()
    context_file = work_dir / RENDER_CONTEXT
    context_file.write_text(json.dumps(context), "utf-8")
    output = work_dir / RENDERED_DOCX
    command = [
        sys.executable, "-I", str(RENDERER), str(template), str(context_file), str(output),
        "--memory-bytes", str(_get_render_memory_bytes()),
    ]
    try:
        finished = subprocess.run(
            command, capture_output=True, text=True, timeout=timeout, check=False
        )
    except subprocess.TimeoutExpired as exc:
        raise render_template.TemplateError(
            f"the template took more than {timeout:g} s to fill in"
        ) from exc
    if finished.returncode == render_template.EXIT_TEMPLATE_ERROR:
        raise render_template.TemplateError(finished.stdout.strip())
    if finished.returncode != 0:
        raise RuntimeError(f"the renderer failed with {finished.returncode}: {finished.stderr}")
    return output.read_bytes()


class GenerationHandler(BaseHTTPRequestHandler):
    """HTTP request handler for the generation worker."""

    protocol_version = "HTTP/1.1"
    timeout = 120

    def log_message(self, format: str, *args: Any) -> None:
        # Docker's HEALTHCHECK probes /health every 30s; logging each one only adds noise
        if self.path == "/health":
            return
        sys.stderr.write(f"{self.address_string()} - {format % args}\n")

    def do_GET(self) -> None:
        drain_request_body(self)
        if self.path.split("?", 1)[0] != "/health":
            send_json_response(self, HTTPStatus.NOT_FOUND, {"error": "not found"})
            return

        ready = _STATE is not None and not _STATE.shutdown_requested
        send_json_response(
            self,
            HTTPStatus.OK if ready else HTTPStatus.SERVICE_UNAVAILABLE,
            {
                "status": "ok" if ready else "shutting_down",
                "ready": ready,
                "slots": _STATE.slot_count if _STATE is not None else 0,
            },
        )

    def do_POST(self) -> None:
        if self.path.split("?", 1)[0] != "/generate":
            drain_request_body(self)
            send_json_response(self, HTTPStatus.NOT_FOUND, {"error": "not found"})
            return
        self._handle_generate()

    def _handle_generate(self) -> None:
        """Fill the template in the body and answer with the .docx and the PDF."""
        # Checked before the body is read, so a refused caller gets no work done for it
        # If so, we just have to close the connection
        keep_alive = self.close_connection
        self.close_connection = True
        if refuse_unauthorized(
            self, "/generate", log=_log_stderr, variable=TOKEN_ENVIRONMENT_VARIABLE
        ):
            return
        self.close_connection = keep_alive

        # Refused unread too, as a body costs about twice its size once decoded: a burst of
        # requests while the slots are busy must not take the memory the running ones need. The
        # caller gets its 503, or, sending a large body, a reset, which IAP reads the same way.
        if _STATE is None or _STATE.shutdown_requested:
            self.close_connection = True
            send_json_response(
                self, HTTPStatus.SERVICE_UNAVAILABLE, {"error": "worker shutting down"}
            )
            return
        if not _STATE.slots.acquire(blocking=False):
            self.close_connection = True
            send_json_response(
                self,
                HTTPStatus.SERVICE_UNAVAILABLE,
                {"error": f"worker busy: all {_STATE.slot_count} conversion slots in use"},
            )
            return

        # Every reply is decided inside the try and written once after it, and the client
        # and must not be answered twice
        try:
            body = read_request_body(self, _get_max_request_bytes())
            template, context = _decode_request(body)
            started = time.monotonic()
            docx, pdf = generate(template, context)
            _log_stderr(
                f"generate done ms={int((time.monotonic() - started) * 1000)} "
                f"docxBytes={len(docx)} pdfBytes={len(pdf)}"
            )
            reply = (
                HTTPStatus.OK,
                {
                    "docx": base64.b64encode(docx).decode("ascii"),
                    "pdf": base64.b64encode(pdf).decode("ascii"),
                },
            )
        except RequestBodyRefused as exc:
            reply = (exc.status, {"error": str(exc)})
        except BadRequest as exc:
            reply = (HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except render_template.TemplateError as exc:
            # Said back in full: it is about the template, and whoever fixes the template needs it
            _log_stderr(f"generate refused: {exc}")
            reply = (HTTPStatus.UNPROCESSABLE_ENTITY, {"error": str(exc)})
        except Exception:
            # soffice's output and the paths in it stay in the log, under a reference
            reference = uuid.uuid4().hex[:12]
            _log_stderr(f"Generation failure {reference}:")
            traceback.print_exc(file=sys.stderr)
            reply = (
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {
                    "error": "the document could not be generated; the worker log records why, "
                    "against this reference",
                    "reference": reference,
                },
            )
        finally:
            _STATE.slots.release()
        send_json_response(self, *reply)


class DrainingHTTPServer(ThreadingHTTPServer):
    """``ThreadingHTTPServer`` whose request threads are joined on close.

    So a shutdown lets a conversion that is running finish and answer its caller. See
    ``docling_daemon.DrainingHTTPServer`` for why ``daemon_threads`` must stay off.
    """

    daemon_threads = False


def _request_shutdown() -> None:
    """Ask :func:`main` to stop serving. Called from a signal handler, so it only sets flags."""
    global _SHUTDOWN_REQUESTED
    _SHUTDOWN_REQUESTED = True
    if _STATE is not None:
        _STATE.shutdown_requested = True


def _handle_signal(_signum: int, _frame: Any) -> None:
    _request_shutdown()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run the document generation worker: .docx template in, .docx and PDF out."
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help=(
            f"bind address (default: {DEFAULT_HOST}). With no {TOKEN_ENVIRONMENT_VARIABLE} set "
            "the port is the only boundary; in a container bind 0.0.0.0 but publish the port to "
            f"127.0.0.1 and set {TRUSTED_NETWORK_VARIABLE} to say so"
        ),
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"listen port (default: {DEFAULT_PORT})",
    )
    return parser.parse_args()


def _warn_if_exposed(host: str) -> None:
    """Say so when the bind address is not loopback and nothing authenticates."""
    if host in ("127.0.0.1", "::1", "localhost"):
        return
    if get_daemon_token(TOKEN_ENVIRONMENT_VARIABLE) is not None:
        return
    if is_switched_on(TRUSTED_NETWORK_VARIABLE):
        return
    _log_stderr(
        f"WARNING: binding {host}, not loopback, with no {TOKEN_ENVIRONMENT_VARIABLE} set. "
        f"Anyone who can reach this port can spend the conversion slots. Set "
        f"{TOKEN_ENVIRONMENT_VARIABLE}, or in Docker publish as "
        f"\"127.0.0.1:<port>:{DEFAULT_PORT}\" so only this host can reach it."
    )


def _bound_conversions() -> None:
    """Give each soffice run this worker's limit, unless the operator set one."""
    os.environ.setdefault(
        libreoffice_convert.TIMEOUT_VARIABLE, str(DEFAULT_CONVERSION_TIMEOUT_SECONDS)
    )


def main() -> None:
    global _STATE

    args = parse_args()
    _bound_conversions()
    _warn_if_exposed(args.host)
    if not is_token_ascii(TOKEN_ENVIRONMENT_VARIABLE):
        _log_stderr(
            f"WARNING: {TOKEN_ENVIRONMENT_VARIABLE} contains non-ASCII characters, so whether a "
            "client authenticates depends on the encoding it chose. Use an ASCII secret."
        )
    soffice = libreoffice_convert.resolve_soffice_path()
    if shutil.which(soffice) is None:
        # Every request would fail, so fail here, where an operator looks first
        _log_stderr(f"Generation worker cannot start: LibreOffice not found ({soffice!r})")
        sys.exit(1)
    _STATE = WorkerState(_get_slot_count())

    # The server before the signal handlers, as in the Docling daemon
    server = DrainingHTTPServer((args.host, args.port), GenerationHandler)
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)
    print(
        f"Generation worker listening on http://{args.host}:{args.port} "
        f"with {_STATE.slot_count} conversion slots",
        flush=True,
    )

    server_thread = threading.Thread(target=server.serve_forever, name="generation-http")
    try:
        if not _SHUTDOWN_REQUESTED:
            server_thread.start()
            while not _SHUTDOWN_REQUESTED and server_thread.is_alive():
                time.sleep(SHUTDOWN_POLL_SECONDS)
    finally:
        if server_thread.is_alive():
            server.shutdown()
            server_thread.join()
        server.server_close()
        print("Generation worker stopped", flush=True)


if __name__ == "__main__":
    main()
