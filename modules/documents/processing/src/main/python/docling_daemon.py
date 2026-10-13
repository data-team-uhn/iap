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

"""
Long-running Docling worker daemon.

Keeps a warm ProcessPoolExecutor (with loaded PDF models) alive across requests.
Java calls this over HTTP instead of spawning docling_parser.py per file.

Endpoints:
    GET  /health   -> {"status": "ok", "workers": N, "ready": true}
    POST /parse    -> ?path=/shared-docs/.../file.pdf
                     -> {"ok", "markdown_path", "tokens", "logs", "filename"}
                     With ``&job_id=`` the daemon instead answers
                     {"job_id", "status": "queued"} immediately, converts in the background,
                     and POSTs the summary (minus "logs", plus "job_id"; on failure
                     {"job_id", "ok": false, "error"}) to ``IAP_DOCLING_CALLBACK_URL``,
                     authenticated with the ``IAP_DOCLING_CALLBACK_JWT`` bearer token.
    POST /cancel   -> ?job_id=... -> {"job_id", "status"}: "cancelled" (had not started),
                     "running" (already started; it stops early where it can, and sends no
                     callback unless its outcome was already going out) or "unknown" (not a
                     background parse this daemon holds)
    POST /shutdown -> graceful stop; served only with ``--enable-shutdown``

The daemon and the main app share ``/shared-docs`` (env ``IAP_SHARED_DOCS``).

``/parse``, ``/cancel`` and ``/shutdown`` change state, so all three refuse any request
carrying an ``Origin`` header (no legitimate caller here is a web page, and a page on the
operator's machine can reach loopback) and, when ``IAP_DOCLING_TOKEN`` is set, require it as
a bearer token.
``GET /health`` stays open so probes need no credential. Where the callback goes is not part
of the request either: it carries the shared token, so it is read from the daemon's own
environment and a caller cannot point it elsewhere.

One conversion runs at a time (:data:`MAX_CONCURRENT_PARSES`), synchronous and background
alike, because the PDF worker pool is sized for a single conversion. A shutdown drains the
background ones: in-flight parses are given :data:`SHUTDOWN_DRAIN_SECONDS` to deliver their
callbacks, and ones that never started are failed to the caller, so no job is left waiting
for a callback that will never come.
"""

from __future__ import annotations

import argparse
import os
import signal
import sys
import threading
import time
import traceback
import uuid
from concurrent.futures import (
    CancelledError,
    Future,
    ProcessPoolExecutor,
    ThreadPoolExecutor,
    wait,
)
from collections.abc import Callable
from concurrent.futures.process import BrokenProcessPool
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import docling_config  # noqa: F401 — apply shared Docling settings on import

from daemon_utils import (
    TOKEN_ENVIRONMENT_VARIABLE,
    get_daemon_token,
    is_token_ascii,
    drain_request_body,
    send_json_response,
    parse_query,
    refuse_unauthorized,
)
import parse_callbacks

from docling_batch_sizing import add_workers_argument, calc_workers
from docling.datamodel.base_models import InputFormat

from docling_docx_parser import get_docx_converter
from docling_pdf_parser import (
    ParseAbandonedError,
    StuckWorkerError,
    warm_pdf_workers,
    get_worker_context,
    _init_worker,
)
from shared_docs import (
    ParseRequestError,
    NO_REQUESTED_LIMITS,
    RequestedLimits,
    get_requested_limits,
    refuse_oversized_input,
    resolve_parse_path,
    get_shared_docs_root,
)
from parse_document import parse_document

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 18765

# One conversion at a time, counting the synchronous path and the background one together:
# the whole RAM budget in docling_batch_sizing is calculated for a single conversion spread
# over the pool. ThreadingHTTPServer starts a thread per request anyway, so without this a
# burst of callers gets a worker OOM-killed, and the BrokenProcessPool that follows marks the
# daemon permanently broken. It gates every _run_parse, so a synchronous request and a queued
# background job cannot convert at the same time.
MAX_CONCURRENT_PARSES = 1

# Callbacks go out on their own threads: IAP records the outcome before it answers, and the
# parse thread should be on the next document by then. Two, so one slow caller does not hold
# up the next outcome.
CALLBACK_SENDERS = 2

# How long a shutdown waits for in-flight parses to deliver their callbacks. The container
# has to allow at least this long to stop (stop_grace_period in docker-compose.yml), or the
# drain is cut short by SIGKILL and the point of it is lost.
SHUTDOWN_DRAIN_SECONDS = 60.0

# How long each "this parse never started" callback may take while shutting down.
SHUTDOWN_DELIVERY_TIMEOUT_SECONDS = 5.0


def _log_stderr(message: str) -> None:
    """Log one line to the container log."""
    print(message, file=sys.stderr, flush=True)


class DaemonState:
    """Shared daemon resources."""

    def __init__(self, workers: int | None) -> None:
        # Refresh free-RAM budget at daemon start
        self.worker_count = calc_workers(workers)
        self.pdf_executor = ProcessPoolExecutor(
            max_workers=self.worker_count,
            initializer=_init_worker,
            # Spawn, not fork: torch is already loaded here. See get_worker_context().
            mp_context=get_worker_context(),
        )
        self.parse_executor = ThreadPoolExecutor(
            max_workers=MAX_CONCURRENT_PARSES, thread_name_prefix="parse"
        )
        self.callback_executor = ThreadPoolExecutor(
            max_workers=CALLBACK_SENDERS, thread_name_prefix="callback"
        )
        # The background parses that have not finished yet, so a shutdown can account for
        # every one of them
        self.pending_parses: dict[Future, tuple[str, str, str]] = {}
        # The outcomes still being sent, which a shutdown also waits for
        self.pending_callbacks: set[Future] = set()
        # Reentrant: a successful Future.cancel() runs its done callback (_forget_parse) on the
        # same thread, before cancel() returns
        self.pending_lock = threading.RLock()
        # Started jobs the caller asked to stop. A page batch already converting cannot be
        # killed, but the PDF loop checks this every few seconds and drops the batches not
        # started yet. The callback is skipped either way, and the caller deletes the staging
        # folder itself.
        self.cancelled_jobs: set[str] = set()
        self.docx_lock = threading.Lock()
        # The DOCX converter lives in this process, not the pool, so it sits outside the
        # per-worker RAM budget. That is fine: SimplePipeline parses OOXML and loads no models.
        self.docx_converter = None
        self.shutdown_requested = False
        self.pdf_executor_broken = False
        # Non-blocking: a caller that arrives while the daemon is busy is told so, rather
        # than parked on a socket for however long the conversion ahead of it takes
        self.parse_slots = threading.BoundedSemaphore(MAX_CONCURRENT_PARSES)
        try:
            warm_pdf_workers(self.pdf_executor, self.worker_count, log=_log_stderr)
            # Built and initialized here: get_docx_converter only constructs, and Docling would
            # otherwise build the pipeline on the first convert, while it holds the parse slot.
            self.docx_converter = get_docx_converter()
            self.docx_converter.initialize_pipeline(InputFormat.DOCX)
        except Exception:
            self.parse_executor.shutdown(wait=False)
            self.callback_executor.shutdown(wait=False)
            self.pdf_executor.shutdown(wait=False, cancel_futures=True)
            raise

    def is_ready(self) -> bool:
        """Return True if the daemon can accept conversion requests.

        A broken PDF pool fails the whole daemon (not just PDF requests) on purpose:
        it signals callers to fall back and operators to restart, since the pool
        cannot recover in-process. DOCX conversion would still work, but reporting
        unready keeps behaviour predictable.
        """
        return not self.shutdown_requested and not self.pdf_executor_broken

    def submit_parse(
        self,
        job_id: str,
        callback_url: str,
        token: str,
        input_path: Path,
        **options: Any,
    ) -> None:
        """Queue a background parse, and remember it until it has run.

        @param job_id: the caller's identifier for this parse
        @param callback_url: where the outcome is POSTed
        @param token: the shared callback JWT
        @param input_path: the already-validated document path
        @param options: extra arguments forwarded to the background parse
        @raise RuntimeError: when the daemon has begun shutting down
        """
        with self.pending_lock:
            if self.shutdown_requested:
                raise RuntimeError("the daemon is shutting down")
            future = self.parse_executor.submit(
                _parse_and_call_back, job_id, callback_url, token, input_path
            )
            self.pending_parses[future] = (job_id, callback_url, token)
        future.add_done_callback(self._forget_parse)

    def cancel_parse(self, job_id: str) -> str:
        """Stop one accepted background parse.

        A parse that has not started is cancelled and forgotten. One that has started, waiting
        for the parse slot or converting, cannot be killed. It is marked so it stops where it
        can and sends no callback. The caller deletes the files it was writing.

        @param job_id: the caller's identifier for the parse
        @return: ``cancelled`` when it had not started, ``running`` when it had, ``unknown``
            when this daemon holds no such parse
        """
        with self.pending_lock:
            match = None
            for future, (pending_id, _callback_url, _token) in self.pending_parses.items():
                if pending_id == job_id:
                    match = future
                    break
            if match is None:
                return "unknown"
            if match.cancel():
                # The done callback usually did this already, but not when the cancel comes
                # between submit_parse storing the future and adding that callback
                self.pending_parses.pop(match, None)
                return "cancelled"
            self.cancelled_jobs.add(job_id)
            return "running"

    def is_cancelled(self, job_id: str) -> bool:
        """Return whether a parse was stopped and should not call back."""
        with self.pending_lock:
            return job_id in self.cancelled_jobs

    def _forget_parse(self, future: Future) -> None:
        """Drop a parse that has run its course."""
        with self.pending_lock:
            entry = self.pending_parses.pop(future, None)
            if entry is not None:
                # The parse is over, so its stop mark is no longer needed
                self.cancelled_jobs.discard(entry[0])

    def send_callback(
        self, job_id: str, callback_url: str, token: str, payload: dict[str, Any]
    ) -> None:
        """Send a parse's outcome from a callback thread, so the next parse can start now.

        @param job_id: the caller's identifier for the parse
        @param callback_url: where the outcome is POSTed
        @param token: the shared callback JWT
        @param payload: the outcome to send
        """
        try:
            future = self.callback_executor.submit(
                _deliver_callback, job_id, callback_url, token, payload
            )
        except RuntimeError:
            # The interpreter is exiting and starts no new threads, so this one sends it
            _deliver_callback(job_id, callback_url, token, payload)
            return
        with self.pending_lock:
            self.pending_callbacks.add(future)
        future.add_done_callback(self._forget_callback)

    def _forget_callback(self, future: Future) -> None:
        """Drop an outcome that has been sent, or given up on."""
        with self.pending_lock:
            self.pending_callbacks.discard(future)

    def drain_parses(self, timeout: float = SHUTDOWN_DRAIN_SECONDS) -> None:
        """Stop taking parses and account for the ones already accepted.

        Every accepted parse owes its caller a callback, and the caller has no timeout of
        its own: a background parse that disappears at shutdown leaves a job stuck forever.
        So queued parses, which never started and never will, are failed to their callers
        right away. Running ones and the outcomes still being sent share ``timeout`` to
        finish and deliver. A parse still running after that keeps its (non-daemon) thread,
        so it is joined at exit rather than killed; the PDF pool closing under it turns into
        a failure callback, which is still an answer.

        @param timeout: seconds to wait for the running parses and the outcomes being sent
        """
        self.shutdown_requested = True
        deadline = time.monotonic() + timeout
        # Taken before the shutdown: cancelling a queued parse fires its done callback,
        # which forgets it, so a snapshot taken afterwards would not show it at all
        with self.pending_lock:
            pending = dict(self.pending_parses)
        self.parse_executor.shutdown(wait=False, cancel_futures=True)
        running = []
        for future, (job_id, callback_url, token) in pending.items():
            if future.cancelled():
                _log_stderr(f"Parse job {job_id} never started; failing it to the caller")
                try:
                    parse_callbacks.deliver(
                        callback_url,
                        parse_callbacks.failure_payload(
                            job_id, "The daemon shut down before this parse started"
                        ),
                        token=token,
                        # One short attempt each: the process is going down, and the usual
                        # retry schedule would spend minutes per job waiting for a caller
                        # that is evidently not answering
                        attempts=1,
                        timeout=SHUTDOWN_DELIVERY_TIMEOUT_SECONDS,
                        log=_log_stderr,
                    )
                except Exception as failure:
                    # Keep going: every cancelled parse still owes its caller an answer.
                    _log_stderr(
                        f"Parse job {job_id} failure callback could not be sent: {failure}"
                    )
            else:
                running.append(future)
        if running:
            _log_stderr(
                f"Waiting up to {timeout:.0f}s for {len(running)} parse(s) to call back"
            )
            unfinished = wait(running, timeout=timeout).not_done
            if unfinished:
                _log_stderr(
                    f"{len(unfinished)} parse(s) are still running; their callbacks are "
                    "delivered before the process exits"
                )
        # Read after the parses above finished, since each one queues its callback last
        with self.pending_lock:
            sending = list(self.pending_callbacks)
        if sending:
            _log_stderr(f"Waiting for {len(sending)} callback(s) to be delivered")
            wait(sending, timeout=max(0.0, deadline - time.monotonic()))

    def close(self) -> None:
        # Parses first: they use the PDF pool, and they owe their callers a callback
        self.drain_parses()
        self.pdf_executor.shutdown(wait=True, cancel_futures=True)


_STATE: DaemonState | None = None
_SERVER: DrainingHTTPServer | None = None
_SHUTDOWN_ENABLED = False
_SHUTDOWN_REQUESTED = False

# How often :func:`main` looks at _SHUTDOWN_REQUESTED. Polled rather than waited on, because
# every wait primitive takes a lock that a signal handler must not.
SHUTDOWN_POLL_SECONDS = 0.5


def _get_health_status() -> str:
    """The reason ``/health`` is refusing, for an operator reading the body."""
    if _STATE is None:
        return "starting"
    if _STATE.pdf_executor_broken:
        return "pdf_pool_broken"
    if _STATE.shutdown_requested:
        return "shutting_down"
    return "ok"


def _run_parse(
    input_path: Path, should_abandon: Callable[[], bool] | None = None
) -> dict[str, Any]:
    """LibreOffice + Docling on a shared-docs path."""
    assert _STATE is not None
    try:
        return parse_document(
            input_path,
            pdf_executor=_STATE.pdf_executor,
            pdf_workers=_STATE.worker_count,
            docx_lock=_STATE.docx_lock,
            docx_converter=_STATE.docx_converter,
            # Echo progress to stderr as well: on failure the HTTP reply carries only the
            # summary message, so the container log is the only place the per-batch
            # diagnostics (e.g. "FAILED pages 4-6: ...") survive.
            log=_log_stderr,
            should_abandon=should_abandon,
        )
    except (BrokenProcessPool, StuckWorkerError) as exc:
        # A wedged batch is answered as a dead pool for the same reason: its worker is still
        # spending CPU and RAM on a result nobody wants, and nothing here can reclaim it. The
        # flag is what makes /health fail, which is what gets the container restarted.
        _STATE.pdf_executor_broken = True
        _request_shutdown()
        raise RuntimeError("PDF worker pool is broken; restart the daemon") from exc


class DrainingHTTPServer(ThreadingHTTPServer):
    """``ThreadingHTTPServer`` whose request threads are joinable on close.

    Do not restore ``daemon_threads = True``. ``socketserver._Threads.append`` returns early
    for a daemon thread, so no request thread is tracked and ``server_close()`` joins an empty
    list -- the drain in :func:`main` becomes a no-op and the pool is torn down under a running
    conversion.

    The cost is that an idle keep-alive connection holds its thread until
    ``DoclingDaemonHandler.timeout``, so ``server_close()`` can take that long with nothing
    converting. Still well inside the container's stop grace period.
    """

    daemon_threads = False


def _parse_and_call_back(
    job_id: str,
    callback_url: str,
    token: str,
    input_path: Path,
) -> None:
    """Run one background parse and POST its outcome to the caller's callback endpoint.

    Takes a parse slot for the conversion itself, blocking until one is free. The pool
    already runs these one at a time, but the synchronous path converts too, and the RAM
    budget covers one conversion in total — not one of each. Waiting is right here where
    refusing is right there: nobody is holding a socket open for this.
    """
    state = _STATE
    assert state is not None, "a parse is only submitted through the daemon state"
    queued_at = time.monotonic()
    _log_stderr(f"parse job={job_id} queued path={input_path}")
    if state.is_cancelled(job_id):
        _log_stderr(f"parse job={job_id} was stopped before it started")
        return
    try:
        with state.parse_slots:
            # A stop may have come while this waited for the slot; then nobody wants the result
            if state.is_cancelled(job_id):
                _log_stderr(f"parse job={job_id} was stopped while it waited; not parsing")
                return
            # Split from the conversion: with one parse slot, a slow answer is often a parse that
            # waited, and one total would not say which of the two it was.
            waited_ms = int((time.monotonic() - queued_at) * 1000)
            started_at = time.monotonic()
            summary = _run_parse(
                input_path,
                should_abandon=lambda: state.is_cancelled(job_id),
            )
        parse_ms = int((time.monotonic() - started_at) * 1000)
        _log_stderr(
            f"parse job={job_id} done waitMs={waited_ms} parseMs={parse_ms} "
            f"tokens={summary.get('tokens')} markdown={summary.get('markdown_path')}"
        )
        payload = parse_callbacks.success_payload(job_id, summary)
    except ParseAbandonedError:
        # Raised before the conversion starts, or once the PDF batches already running have
        # stopped. That can take up to the document timeout plus two minutes, and the slot
        # stays taken until then
        _log_stderr(f"parse job={job_id} was stopped; not calling back")
        return
    except (Exception, CancelledError) as exc:
        # CancelledError is a BaseException, so "except Exception" would miss it: it is what
        # a shutdown closing the PDF pool mid-parse raises here, and that still owes the
        # caller a failure callback rather than silence.
        # The callback carries only the summary message; the traceback goes to the log
        _log_stderr(
            f"parse job={job_id} failed afterMs={int((time.monotonic() - queued_at) * 1000)}: {exc}"
        )
        traceback.print_exc(file=sys.stderr)
        payload = parse_callbacks.failure_payload(job_id, str(exc) or type(exc).__name__)
    if state.is_cancelled(job_id):
        _log_stderr(f"parse job={job_id} was stopped; not calling back")
        return
    state.send_callback(job_id, callback_url, token, payload)


def _get_job_id(query: dict[str, list[str]]) -> str:
    """Return the request's job_id, or an empty string when it names none."""
    return (query.get("job_id", [""])[0] or "").strip()


def _deliver_callback(
    job_id: str, callback_url: str, token: str, payload: dict[str, Any]
) -> None:
    """POST one parse's outcome to the caller, and log how long that took."""
    delivery_started = time.monotonic()
    parse_callbacks.deliver(callback_url, payload, token=token, log=_log_stderr)
    _log_stderr(
        f"parse job={job_id} outcome delivered in "
        f"{int((time.monotonic() - delivery_started) * 1000)}ms"
    )


class DoclingDaemonHandler(BaseHTTPRequestHandler):
    """HTTP request handler for the Docling worker daemon."""

    protocol_version = "HTTP/1.1"
    timeout = 120

    def log_message(self, format: str, *args: Any) -> None:
        # Docker's HEALTHCHECK probes /health every 30s; logging each one only adds noise.
        if self.path == "/health":
            return
        # ``format % args`` stays printf: that is BaseHTTPRequestHandler's contract with its
        # callers. Only the line assembled around it is ours to write as an f-string.
        sys.stderr.write(f"{self.address_string()} - {format % args}\n")

    def do_GET(self) -> None:
        # Drained like every POST route, and for the same reason: answering with the body still
        # unread leaves those bytes to be parsed as the next request line on a keep-alive
        # connection. A GET with a body is unusual, not impossible.
        drain_request_body(self)
        # Split on "?" like the POST routes do: a probe that acquires a query string
        # ("/health?ready=1") would otherwise start getting 404s.
        if self._get_route() != "/health":
            send_json_response(self, HTTPStatus.NOT_FOUND, {"error": "not found"})
            return

        ready = _STATE is not None and _STATE.is_ready()
        send_json_response(
            self,
            HTTPStatus.OK if ready else HTTPStatus.SERVICE_UNAVAILABLE,
            # No filesystem paths here: /health is deliberately open so container probes need
            # no credential, which makes it the wrong place to hand out the shared-docs root.
            # It is logged at startup instead, where only an operator sees it.
            {
                "status": _get_health_status(),
                "workers": _STATE.worker_count if _STATE is not None else 0,
                "ready": ready,
            },
        )

    def _refuse_unauthorized(self, endpoint: str) -> bool:
        """Refuse a browser-originated or unauthenticated request (see :mod:`daemon_utils`).

        Called before the body is drained, so a caller that is about to be refused gets no work
        done on its behalf. Nothing has been read at that point, and an unread body would
        corrupt the next request on a keep-alive connection, so a refusal closes the connection.
        """
        keep_alive = self.close_connection
        self.close_connection = True
        if refuse_unauthorized(self, endpoint, log=_log_stderr):
            return True
        # Restored, not cleared: an HTTP/1.0 caller or one sending "Connection: close" already
        # had this set, and overwriting it held the socket open for the handler's whole timeout.
        self.close_connection = keep_alive
        return False

    def _get_route(self) -> str:
        """Return the request path without its query."""
        return self.path.split("?", 1)[0]

    def _refuse_unreadable_body(self) -> bool:
        """Drain the request body, and refuse the request when it cannot be read.

        @return: True when the request was refused and answered
        """
        if drain_request_body(self):
            return False
        # Chunked or oversized: the request was refused rather than read, so the connection is
        # closing and there is nothing to act on
        send_json_response(
            self,
            HTTPStatus.BAD_REQUEST,
            {"error": "request body must be absent, or declared and under 1 MiB"},
        )
        return True

    def do_POST(self) -> None:
        route = self._get_route()
        if route == "/shutdown":
            if not _SHUTDOWN_ENABLED:
                # Off unless asked for: the container is stopped with a signal instead. Drain
                # first -- an unread body would be parsed as the next request line on a
                # keep-alive connection.
                drain_request_body(self)
                send_json_response(
                    self,
                    HTTPStatus.NOT_FOUND,
                    {"error": "/shutdown is disabled; start with --enable-shutdown"},
                )
                return
            if self._refuse_unauthorized("/shutdown"):
                return
            drain_request_body(self)
            _request_shutdown()
            send_json_response(self, HTTPStatus.OK, {"status": "shutting_down"})
            return

        if route == "/parse":
            self._handle_parse()
            return

        if route == "/cancel":
            self._handle_cancel()
            return

        drain_request_body(self)
        send_json_response(self, HTTPStatus.NOT_FOUND, {"error": "not found"})

    def _handle_cancel(self) -> None:
        """Stop one background parse. Query: ``?job_id=``."""
        if self._refuse_unauthorized("/cancel") or self._refuse_unreadable_body():
            return
        if _STATE is None:
            send_json_response(
                self, HTTPStatus.SERVICE_UNAVAILABLE, {"error": "daemon shutting down"}
            )
            return
        job_id = _get_job_id(parse_query(self.path))
        if not job_id:
            send_json_response(self, HTTPStatus.BAD_REQUEST, {"error": "job_id is required"})
            return
        status = _STATE.cancel_parse(job_id)
        send_json_response(self, HTTPStatus.OK, {"job_id": job_id, "status": status})

    def _handle_parse(self) -> None:
        """Parse a document already on the shared volume.

        Query: ``?path=/shared-docs/.../file.pdf``, plus ``&job_id=`` for the asynchronous,
        callback-delivered variant, and optionally ``&max_bytes=&max_pages=&max_expanded_bytes=``,
        the platform's own limits, which apply where lower than the daemon's.
        """
        if self._refuse_unauthorized("/parse") or self._refuse_unreadable_body():
            return
        # Every reply is decided inside the try and written once after it. Writing to a client
        # that has already gone away raises, and a write attempted inside the try was caught by
        # the handler below, which then attempted a second reply and logged a second traceback.
        try:
            if _STATE is None or not _STATE.is_ready():
                reply = (HTTPStatus.SERVICE_UNAVAILABLE, {"error": "daemon shutting down"})
            else:
                query = parse_query(self.path)
                input_path = resolve_parse_path(query.get("path", [""])[0] or "")
                job_id = _get_job_id(query)
                requested = get_requested_limits(query)

                if job_id:
                    # Answers immediately; the background task takes the parse slot when it
                    # actually converts, so the acquire below covers the blocking path only
                    reply = self._accept_async_parse(job_id, input_path, requested)
                elif not _STATE.parse_slots.acquire(blocking=False):
                    # Refused rather than queued: a conversion takes minutes, and holding the
                    # socket open for one that has not started yet only invites client timeouts
                    reply = (
                        HTTPStatus.SERVICE_UNAVAILABLE,
                        {
                            "error": "daemon busy: a conversion is already running "
                            f"(limit {MAX_CONCURRENT_PARSES})"
                        },
                    )
                else:
                    try:
                        # Inside the slot: reading the document to measure it is real work, and
                        # the RAM budget covers one conversion, not one per concurrent caller.
                        refuse_oversized_input(input_path, requested)
                        reply = (HTTPStatus.OK, _run_parse(input_path))
                    finally:
                        _STATE.parse_slots.release()
        except ParseRequestError as exc:
            reply = (HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except Exception:
            # Everything else is a server-side failure, including the ValueErrors Docling and
            # pypdf raise on a malformed document. Their messages are built from internals --
            # soffice's raw output, a Docling error quoting the shared-docs path -- so the
            # traceback goes to the log under a reference and the caller gets the reference.
            # Same rule as JdkHttpRequests (#104) and EmailTestEndpoint (#107).
            reference = uuid.uuid4().hex[:12]
            print(f"Parse failure {reference}:", file=sys.stderr, flush=True)
            traceback.print_exc(file=sys.stderr)
            # The three causes stay distinguishable, in the daemon's own words rather than the
            # exception's: _run_parse sets shutdown_requested for a dead pool too, so a
            # shutdown-only check reported an OOM-killed worker as a plain SIGTERM.
            if _STATE is not None and _STATE.pdf_executor_broken:
                reply = (
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": "PDF worker pool is broken; the daemon is restarting",
                     "reference": reference},
                )
            elif _STATE is not None and _STATE.shutdown_requested:
                # A shutdown mid-conversion says nothing about the document, so answer 503
                # (retryable) rather than a 500 the caller could read as "unparseable".
                reply = (
                    HTTPStatus.SERVICE_UNAVAILABLE,
                    {"error": "daemon shutting down mid-parse; retry this document",
                     "reference": reference},
                )
            else:
                reply = (
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": "the document could not be converted; the daemon log records "
                              "why, against this reference",
                     "reference": reference},
                )
        send_json_response(self, *reply)

    def _accept_async_parse(
        self,
        job_id: str,
        input_path: Path,
        requested: RequestedLimits = NO_REQUESTED_LIMITS,
    ) -> tuple[HTTPStatus, dict[str, Any]]:
        """Queue a background parse and answer immediately; the outcome goes to the callback.

        Where the callback goes is the daemon's own configuration, never the caller's: it
        carries the shared token, and nothing about reaching this port proves the caller is
        the app.

        Returns the reply rather than sending it, so ``_handle_parse`` still writes exactly
        once. Sending from here meant a caller that had already gone away raised inside the
        try, was answered a second time by the handler, and logged a second traceback.

        @param job_id: the caller's identifier for this parse, echoed back in the callback
        @param input_path: the already-validated document path
        @param requested: the caller's limits, applied where lower than the daemon's own
        @return: the status and body ``_handle_parse`` should send
        @raise ParseRequestError: when the job_id is malformed, or the document is oversized
        """
        if len(job_id) > 200:
            raise ParseRequestError("job_id is unreasonably long")
        # The sync path only checks this once a slot is held; here there is no slot yet to hold,
        # so check up front instead of queuing a background task that would only fail later.
        refuse_oversized_input(input_path, requested)
        callback_url = parse_callbacks.callback_url()
        token = parse_callbacks.callback_token()
        missing = [
            name
            for name, value in (
                (parse_callbacks.URL_ENVIRONMENT_VARIABLE, callback_url),
                (parse_callbacks.TOKEN_ENVIRONMENT_VARIABLE, token),
            )
            if value is None
        ]
        if missing:
            return (
                HTTPStatus.SERVICE_UNAVAILABLE,
                {
                    "error": "asynchronous parsing is unavailable: "
                    + " and ".join(missing)
                    + " not configured"
                },
            )
        assert _STATE is not None
        try:
            _STATE.submit_parse(
                job_id,
                callback_url,
                token,
                input_path,
            )
        except RuntimeError:
            # The shutdown started between the readiness check and here
            return (HTTPStatus.SERVICE_UNAVAILABLE, {"error": "daemon shutting down"})
        return (HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "queued"})


def _request_shutdown() -> None:
    """Ask :func:`main` to stop serving. Called from a signal handler, so it only sets flags.

    Starting a thread here instead was not safe against ``threading``'s own locks: the server
    starts one per request, so a signal arriving inside ``Thread.start()`` re-entered it on the
    same thread, and a deadlock there ends with the container killed after its grace period.
    """
    global _SHUTDOWN_REQUESTED
    _SHUTDOWN_REQUESTED = True
    if _STATE is not None:
        _STATE.shutdown_requested = True


def _handle_signal(_signum: int, _frame: Any) -> None:
    _request_shutdown()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run a long-lived Docling HTTP worker with a warm process pool."
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help=(
            f"bind address (default: {DEFAULT_HOST}). With no {TOKEN_ENVIRONMENT_VARIABLE} set "
            "the port is the only boundary, so binding anywhere but loopback lets the network "
            "parse documents; in a container bind 0.0.0.0 but publish the port to 127.0.0.1 and "
            f"set {TRUSTED_NETWORK_VARIABLE} to say so"
        ),
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"listen port (default: {DEFAULT_PORT})",
    )
    add_workers_argument(parser)
    parser.add_argument(
        "--enable-shutdown",
        action="store_true",
        help=(
            "serve POST /shutdown. Off by default: a container is stopped with a signal, so "
            "the endpoint is only useful when the caller owns the daemon process, and it is "
            "a denial-of-service handle everywhere else"
        ),
    )
    return parser.parse_args()


# Set by an operator who has confined the port another way -- published to loopback, or on a
# private Compose network. The daemon cannot see either from in here, because the ENTRYPOINT has
# to bind 0.0.0.0 for Docker to forward a published port at all, so without this the warning
# below fires on every boot of the sanctioned setup.
TRUSTED_NETWORK_VARIABLE = "IAP_DOCLING_TRUSTED_NETWORK"


def _warn_if_exposed(host: str) -> None:
    """Say so, loudly, when the bind address is not loopback and nothing authenticates."""
    if host in ("127.0.0.1", "::1", "localhost") or get_daemon_token() is not None:
        return
    if (os.environ.get(TRUSTED_NETWORK_VARIABLE) or "").strip():
        return
    print(
        f"WARNING: binding {host}, not loopback, with no {TOKEN_ENVIRONMENT_VARIABLE} set. "
        f"Anyone who can reach this port can parse any document on the shared volume and "
        f"spend the worker pool. Set {TOKEN_ENVIRONMENT_VARIABLE}, or in Docker publish as "
        f"\"127.0.0.1:<port>:{DEFAULT_PORT}\" so only this host can reach it.",
        file=sys.stderr,
        flush=True,
    )


def main() -> None:
    global _STATE, _SERVER, _SHUTDOWN_ENABLED

    args = parse_args()
    _SHUTDOWN_ENABLED = args.enable_shutdown
    _warn_if_exposed(args.host)
    if not is_token_ascii():
        # Said at startup rather than left to fail per request: a non-ASCII secret is compared
        # against whatever bytes the client encoded it to, so authentication becomes
        # encoding-dependent and a correct client can be refused with no clue why.
        _log_stderr(
            f"WARNING: {TOKEN_ENVIRONMENT_VARIABLE} contains non-ASCII characters. An HTTP "
            "header carries bytes, so whether a client authenticates then depends on the "
            "encoding it chose. Use an ASCII secret."
        )
    try:
        _STATE = DaemonState(args.workers)
    except Exception as e:
        print(f"Docling daemon initialization failed: {e}", file=sys.stderr, flush=True)
        sys.exit(1)

    # Build the server before installing the handlers. The other order leaves a window where a
    # signal finds _SERVER still None, so nothing stops the accept loop and serve_forever runs
    # on answering 503 until SIGKILL -- a container that looks hung instead of stopping.
    _SERVER = DrainingHTTPServer((args.host, args.port), DoclingDaemonHandler)
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    print(
        f"Docling daemon listening on http://{args.host}:{args.port} "
        f"with {_STATE.worker_count} warm PDF workers "
        f"(shared docs root: {get_shared_docs_root()})",
        flush=True,
    )

    # serve_forever() on a thread of its own, so the main thread is free to watch for the
    # shutdown flag and call shutdown() -- calling that from the thread running the loop
    # deadlocks, which is why it used to be started from inside the signal handler.
    server_thread = threading.Thread(target=_SERVER.serve_forever, name="docling-http")
    try:
        # A signal delivered between installing the handlers and here already set the flag, so
        # check it rather than entering a loop nothing will leave.
        if _STATE.is_ready():
            server_thread.start()
            while not _SHUTDOWN_REQUESTED and server_thread.is_alive():
                time.sleep(SHUTDOWN_POLL_SECONDS)
    finally:
        if server_thread.is_alive():
            _SERVER.shutdown()
            server_thread.join()
        pool_broke = _STATE.pdf_executor_broken
        # server_close() first, pool second. It joins the request threads (which needs
        # DrainingHTTPServer), so a running conversion finishes and answers its caller. The
        # other order cancels its queued page batches, and a cancelled batch is reported the
        # same way as a corrupt document -- so a plain SIGTERM looked like a parse failure.
        _SERVER.server_close()
        _STATE.close()
        print("Docling daemon stopped", flush=True)

    if pool_broke:
        print(
            "PDF worker pool broke and cannot be rebuilt in-process; exiting so a fresh "
            "daemon is started",
            file=sys.stderr,
            flush=True,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
