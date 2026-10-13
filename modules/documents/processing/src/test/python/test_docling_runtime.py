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

"""Tests for the pieces of the daemon and PDF parser that need no model inference.

What is covered here is the plumbing around Docling rather than Docling itself: shared-docs
path allowlisting, health reporting, the parse-slot semaphore, stopping one parse, callback
delivery, and the batch-abandon path that runs when a page batch fails, times out, or is
cancelled. None of it needs the real ``docling`` package, so where it is absent ``conftest.py``
puts a stand-in in its place and this file still runs in CI.
"""

import json
import pathlib
import sys
import threading
import time
from concurrent.futures import CancelledError, Future, ThreadPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from http import HTTPStatus
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from urllib.parse import urlencode

import pytest

import docling_daemon as daemon
import docling_pdf_parser as pdf_parser
import parse_callbacks


def write_pdf(path, pages: int = 1):
    """Write a real PDF at ``path``.

    A four-byte ``b"%PDF"`` stand-in is enough for the path allowlist and for nothing past it:
    ``refuse_oversized_input`` reads the page tree, and a document pypdf cannot open is refused
    as a 400 rather than converted.
    """
    from pypdf import PdfWriter

    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=72, height=72)
    with open(path, "wb") as handle:
        writer.write(handle)
    return path


class _FakeHandler:
    """Minimal stand-in for BaseHTTPRequestHandler's body-reading and response surface."""

    def __init__(self, body: bytes, content_length=None, headers=None):
        declared = len(body) if content_length is None else content_length
        self.headers = {"Content-Length": str(declared)}
        if headers:
            self.headers.update(headers)
        self._body = body
        self._offset = 0
        self.sent = []
        self.written = b""
        self.close_connection = False
        self.rfile = SimpleNamespace(read=self._read)
        self.wfile = SimpleNamespace(write=self._write)

    def _read(self, size):
        block = self._body[self._offset:self._offset + size]
        self._offset += len(block)
        return block

    def _write(self, data):
        self.written += data

    @property
    def unread(self):
        return len(self._body) - self._offset

    def send_response(self, status):
        self.sent.append(("status", status))

    def send_header(self, name, value):
        self.sent.append((name.lower(), value))

    def end_headers(self):
        self.sent.append(("end", None))

    def header_value(self, name):
        return next((v for k, v in self.sent if k == name.lower()), None)

    # The real guard, borrowed rather than stubbed: it reads only self.headers and writes
    # through _json_response, both of which this stand-in provides, so the tests exercise
    # the actual Origin and bearer-token checks.
    _refuse_unauthorized = daemon.DoclingDaemonHandler._refuse_unauthorized
    _refuse_unreadable_body = daemon.DoclingDaemonHandler._refuse_unreadable_body
    _get_route = daemon.DoclingDaemonHandler._get_route
    _handle_cancel = daemon.DoclingDaemonHandler._handle_cancel


@pytest.fixture
def short_batch_timeouts(monkeypatch):
    """Give page batches a real, short timeout. The docling stand-in has a mock in its place, so
    an abandoned conversion would wait on a mock instead of a number of seconds."""
    monkeypatch.setattr(pdf_parser, "ABANDON_TIMEOUT_SECONDS", 1.0)
    monkeypatch.setattr(pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=1.0))


@pytest.mark.usefixtures("short_batch_timeouts")
class TestAbandonBatches:
    """What happens to sibling page batches when one batch fails."""

    def test_cancels_batches_that_have_not_started(self):
        with ThreadPoolExecutor(max_workers=1) as pool:
            running = pool.submit(time.sleep, 0.2)
            queued = [pool.submit(time.sleep, 5) for _ in range(3)]
            pdf_parser._abandon_batches([running, *queued], log=lambda _message: None)
            assert all(future.cancelled() for future in queued)

    def test_waits_for_a_batch_already_running(self):
        with ThreadPoolExecutor(max_workers=1) as pool:
            running = pool.submit(time.sleep, 0.3)
            start = time.perf_counter()
            pdf_parser._abandon_batches([running], log=lambda _message: None)
            elapsed = time.perf_counter() - start
        assert running.done()
        assert elapsed >= 0.25, f"returned after {elapsed:.3f}s without waiting"

    def test_swallows_a_failing_batch(self):
        def boom():
            raise RuntimeError("batch blew up")

        with ThreadPoolExecutor(max_workers=1) as pool:
            failing = pool.submit(boom)
            pdf_parser._abandon_batches([failing], log=lambda _message: None)

    def test_logs_only_when_something_was_still_running(self):
        messages = []
        with ThreadPoolExecutor(max_workers=1) as pool:
            done = pool.submit(time.sleep, 0)
            done.result()
            pdf_parser._abandon_batches([done], log=messages.append)
        assert messages == []


def _make_slow_chunk(seconds: float):
    """A stand-in for ``parse_pdf_chunk`` that takes ``seconds`` to "convert" one page."""

    def parse(args):
        time.sleep(seconds)
        _input_file, start_page, end_page = args
        return (start_page, end_page, "ok", "md", 2, seconds, None)

    return parse


@pytest.mark.usefixtures("short_batch_timeouts")
class TestRunPdfChunksAbandonsOnCancel:
    """A cancelled parse drops the batches not yet started instead of running the whole conversion.

    A ``ThreadPoolExecutor`` stands in for the real ``ProcessPoolExecutor``: the monkeypatched
    ``parse_pdf_chunk`` is a local function, and only a process pool needs one it can pickle.
    """

    def test_raises_once_should_abandon_says_stop(self, monkeypatch):
        monkeypatch.setattr(pdf_parser, "ABANDON_POLL_SECONDS", 0.02)
        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", _make_slow_chunk(0.1))

        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(pdf_parser.ParseAbandonedError):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 1)],
                    pool,
                    log=lambda _message: None,
                    should_abandon=lambda: True,
                )

    def test_a_cancel_drops_queued_batches_and_waits_out_a_healthy_one(self, monkeypatch):
        started = threading.Event()

        def slow(args):
            started.set()
            return _make_slow_chunk(0.4)(args)

        monkeypatch.setattr(pdf_parser, "ABANDON_POLL_SECONDS", 0.02)
        monkeypatch.setattr(pdf_parser, "ABANDON_TIMEOUT_SECONDS", 0.1)
        monkeypatch.setattr(
            pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=1.0)
        )
        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", slow)

        with ThreadPoolExecutor(max_workers=1) as pool:
            submitted = []
            submit = pool.submit
            monkeypatch.setattr(
                pool, "submit", lambda *a, **k: submitted.append(submit(*a, **k)) or submitted[-1]
            )
            with pytest.raises(pdf_parser.ParseAbandonedError):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 1), ("doc.pdf", 2, 2), ("doc.pdf", 3, 3)],
                    pool,
                    log=lambda _message: None,
                    should_abandon=started.is_set,
                )
            # Checked inside the with: leaving it waits for every batch anyway
            running, *queued = submitted
            assert running.done(), "the cancel returned while a batch still ran"
            assert all(future.cancelled() for future in queued)

    def test_a_cancel_waits_the_batch_timeout_and_a_margin(self, monkeypatch):
        monkeypatch.setattr(
            pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=600.0)
        )
        assert pdf_parser.get_abandon_wait_seconds() == 600.0 + pdf_parser.ABANDON_TIMEOUT_SECONDS

    def test_a_cancel_waits_only_the_margin_without_a_batch_timeout(self, monkeypatch):
        monkeypatch.setattr(
            pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=None)
        )
        assert pdf_parser.get_abandon_wait_seconds() == pdf_parser.ABANDON_TIMEOUT_SECONDS

    def test_a_timeout_waits_out_a_healthy_batch_instead_of_calling_it_stuck(self, monkeypatch):
        monkeypatch.setattr(pdf_parser, "ABANDON_POLL_SECONDS", 0.02)
        monkeypatch.setattr(pdf_parser, "ABANDON_TIMEOUT_SECONDS", 0.1)
        monkeypatch.setattr(
            pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=1.0)
        )
        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", _make_slow_chunk(0.4))

        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(RuntimeError, match="exceeded"):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 1)],
                    pool,
                    log=lambda _message: None,
                    timeout=0.05,
                )

    def test_a_short_timeout_still_raises_as_before(self, monkeypatch):
        monkeypatch.setattr(pdf_parser, "ABANDON_POLL_SECONDS", 0.02)
        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", _make_slow_chunk(0.3))

        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(RuntimeError, match="exceeded"):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 1)],
                    pool,
                    log=lambda _message: None,
                    timeout=0.05,
                )


# The body drain, the bearer-token comparison and the JSON reply helper live in
# daemon_utils.py, and their tests in test_daemon_utils.py. The end-to-end guard tests below
# stay here, because they go through do_POST and need the handler.


class TestResolveParsePath:
    """``POST /parse`` only accepts absolute paths under the shared docs root."""

    def test_accepts_a_file_under_the_shared_root(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        pdf = tmp_path / "proto.pdf"
        pdf.write_bytes(b"%PDF")
        resolved = daemon.resolve_parse_path(str(pdf))
        assert resolved == pdf.resolve()

    def test_accepts_doc_and_docx(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        for name in ("a.docx", "b.doc"):
            path = tmp_path / name
            path.write_bytes(b"x")
            assert daemon.resolve_parse_path(str(path)).name == name

    def test_rejects_paths_outside_the_root(self, monkeypatch, tmp_path):
        root = tmp_path / "shared"
        root.mkdir()
        outside = tmp_path / "other" / "proto.pdf"
        outside.parent.mkdir()
        outside.write_bytes(b"%PDF")
        monkeypatch.setenv("IAP_SHARED_DOCS", str(root))
        with pytest.raises(ValueError, match="must be under"):
            daemon.resolve_parse_path(str(outside))

    def test_rejects_missing_files(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        with pytest.raises(ValueError, match="does not exist"):
            daemon.resolve_parse_path(str(tmp_path / "missing.pdf"))

    def test_rejects_unsupported_suffixes(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        bad = tmp_path / "notes.txt"
        bad.write_text("hi", encoding="utf-8")
        with pytest.raises(ValueError, match="must end in"):
            daemon.resolve_parse_path(str(bad))

    def test_rejects_empty_path(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        with pytest.raises(ValueError, match="required"):
            daemon.resolve_parse_path("   ")

    def test_does_not_decode_an_already_decoded_path(self, monkeypatch, tmp_path):
        # parse_qs decodes query values, so a file literally named "report%20final.pdf"
        # arrives here with its percent sign intact. Decoding again would look for
        # "report final.pdf" and report a file that is right there as missing.
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        literal = tmp_path / "report%20final.pdf"
        literal.write_bytes(b"%PDF")
        assert daemon.resolve_parse_path(str(literal)) == literal.resolve()

    def test_rejections_are_request_errors(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        with pytest.raises(daemon.ParseRequestError):
            daemon.resolve_parse_path(str(tmp_path / "missing.pdf"))
        assert issubclass(daemon.ParseRequestError, ValueError)


class TestHealthReporting:
    """``/health`` must fail its status line when the daemon is unusable."""

    def _state(self, **flags):
        state = SimpleNamespace(
            shutdown_requested=False, pdf_executor_broken=False, worker_count=2,
        )
        for name, value in flags.items():
            setattr(state, name, value)
        state.is_ready = lambda: not state.shutdown_requested and not state.pdf_executor_broken
        return state

    def test_status_is_ok_when_ready(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", self._state())
        assert daemon._get_health_status() == "ok"

    def test_broken_pool_says_so_rather_than_shutting_down(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", self._state(pdf_executor_broken=True))
        assert daemon._get_health_status() == "pdf_pool_broken"

    def test_shutdown_still_says_shutting_down(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", self._state(shutdown_requested=True))
        assert daemon._get_health_status() == "shutting_down"

    def test_broken_pool_wins_over_shutdown(self, monkeypatch):
        monkeypatch.setattr(
            daemon, "_STATE", self._state(pdf_executor_broken=True, shutdown_requested=True)
        )
        assert daemon._get_health_status() == "pdf_pool_broken"

    def test_no_state_yet_says_starting(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", None)
        assert daemon._get_health_status() == "starting"


class TestParseErrorStatus:
    """A bad query parameter is the caller's fault; a failed conversion is ours."""

    def _handler(self, query: dict):
        handler = _FakeHandler(b"")
        del handler.headers["Content-Length"]
        handler.path = "/parse?" + urlencode(query)
        return handler

    def _ready(self, monkeypatch, slots=daemon.MAX_CONCURRENT_PARSES):
        state = SimpleNamespace(
            shutdown_requested=False,
            pdf_executor_broken=False,
            parse_slots=threading.BoundedSemaphore(slots),
        )
        state.is_ready = lambda: True
        monkeypatch.setattr(daemon, "_STATE", state)
        return state

    def _staged_pdf(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        return write_pdf(tmp_path / "doc.pdf")

    def test_missing_path_is_400(self, monkeypatch, tmp_path):
        self._ready(monkeypatch)
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        handler = self._handler({})
        daemon.DoclingDaemonHandler._handle_parse(handler)
        assert handler.header_value("status") == HTTPStatus.BAD_REQUEST

    def test_a_value_error_from_conversion_is_500(self, monkeypatch, tmp_path):
        # pypdf and Docling both raise plain ValueErrors on a malformed
        # document. Reporting those as 400 tells a caller not to retry a document that
        # may well parse next time.
        self._ready(monkeypatch)
        pdf = self._staged_pdf(monkeypatch, tmp_path)

        def explode(*args, **kwargs):
            raise ValueError("invalid xref table")

        monkeypatch.setattr(daemon, "_run_parse", explode)
        handler = self._handler({"path": str(pdf)})
        daemon.DoclingDaemonHandler._handle_parse(handler)
        assert handler.header_value("status") == HTTPStatus.INTERNAL_SERVER_ERROR


class TestConcurrentParsesAreBounded:
    """Only one conversion at a time; the rest are refused, not queued.

    Regression: ThreadingHTTPServer starts a thread per request, so N simultaneous callers ran
    N conversions, each holding a full assembled document — against a RAM
    budget calculated for exactly one. The cgroup OOM killer took a worker and the
    BrokenProcessPool that followed marked the daemon permanently broken.
    """

    def _handler(self, query: dict):
        handler = _FakeHandler(b"")
        del handler.headers["Content-Length"]
        handler.path = "/parse?" + urlencode(query)
        return handler

    def _staged_pdf(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        return write_pdf(tmp_path / "doc.pdf")

    def _ready(self, monkeypatch):
        state = SimpleNamespace(
            shutdown_requested=False,
            pdf_executor_broken=False,
            parse_slots=threading.BoundedSemaphore(daemon.MAX_CONCURRENT_PARSES),
        )
        state.is_ready = lambda: True
        monkeypatch.setattr(daemon, "_STATE", state)
        return state

    def test_a_second_parse_is_refused_while_one_runs(self, monkeypatch, tmp_path):
        state = self._ready(monkeypatch)
        pdf = self._staged_pdf(monkeypatch, tmp_path)
        running = threading.Event()
        release = threading.Event()

        def slow(*args, **kwargs):
            running.set()
            release.wait(5)
            return {"ok": True}

        monkeypatch.setattr(daemon, "_run_parse", slow)
        first = self._handler({"path": str(pdf)})
        worker = threading.Thread(
            target=daemon.DoclingDaemonHandler._handle_parse, args=(first,)
        )
        worker.start()
        try:
            assert running.wait(5), "the first parse never started"
            second = self._handler({"path": str(pdf)})
            daemon.DoclingDaemonHandler._handle_parse(second)
            assert second.header_value("status") == HTTPStatus.SERVICE_UNAVAILABLE
            assert b"busy" in second.written
        finally:
            release.set()
            worker.join(10)
        assert first.header_value("status") == HTTPStatus.OK
        # The slot is handed back, so the daemon is usable again
        assert state.parse_slots.acquire(blocking=False)

    def test_the_slot_is_released_when_a_parse_fails(self, monkeypatch, tmp_path):
        state = self._ready(monkeypatch)
        pdf = self._staged_pdf(monkeypatch, tmp_path)

        def explode(*args, **kwargs):
            raise ValueError("invalid xref table")

        monkeypatch.setattr(daemon, "_run_parse", explode)
        handler = self._handler({"path": str(pdf)})
        daemon.DoclingDaemonHandler._handle_parse(handler)

        assert handler.header_value("status") == HTTPStatus.INTERNAL_SERVER_ERROR
        # A failed conversion must not wedge the daemon shut for good
        assert state.parse_slots.acquire(blocking=False)

    def test_a_rejected_request_never_takes_a_slot(self, monkeypatch, tmp_path):
        state = self._ready(monkeypatch)
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        handler = self._handler({})

        daemon.DoclingDaemonHandler._handle_parse(handler)

        assert handler.header_value("status") == HTTPStatus.BAD_REQUEST
        assert state.parse_slots.acquire(blocking=False)


class TestMutatingEndpointsAreGuarded:
    """/parse, /cancel and /shutdown are not simply open because the port is loopback.

    A page in the operator's browser runs on the same host, and a POST with a simple content
    type needs no preflight, so any site could otherwise spend the worker pool or stop the
    daemon. /health stays open for probes.
    """

    def _handler(self, path, headers=None):
        handler = _FakeHandler(b"", headers=headers)
        del handler.headers["Content-Length"]
        handler.path = path
        return handler

    def _ready(self, monkeypatch):
        state = SimpleNamespace(
            shutdown_requested=False,
            pdf_executor_broken=False,
            worker_count=1,
            parse_slots=threading.BoundedSemaphore(1),
        )
        state.is_ready = lambda: True
        monkeypatch.setattr(daemon, "_STATE", state)

    def test_a_browser_origin_is_refused_on_parse(self, monkeypatch, tmp_path):
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        self._ready(monkeypatch)
        pdf = tmp_path / "doc.pdf"
        pdf.write_bytes(b"%PDF")
        handler = self._handler(
            f"/parse?path={pdf}", headers={"Origin": "https://evil.example"}
        )

        daemon.DoclingDaemonHandler._handle_parse(handler)

        assert handler.header_value("status") == HTTPStatus.FORBIDDEN

    def test_a_browser_origin_is_refused_on_cancel(self, monkeypatch):
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        cancelled = []
        monkeypatch.setattr(state, "cancel_parse", cancelled.append)
        handler = self._handler("/cancel?job_id=job-1", headers={"Origin": "https://evil.example"})

        daemon.DoclingDaemonHandler.do_POST(handler)

        assert handler.header_value("status") == HTTPStatus.FORBIDDEN
        assert cancelled == []

    def test_cancel_needs_the_token_when_configured(self, monkeypatch):
        monkeypatch.setenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, "s3cret")
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        cancelled = []
        monkeypatch.setattr(state, "cancel_parse", lambda job_id: cancelled.append(job_id) or "x")

        wrong = self._handler("/cancel?job_id=job-1", headers={"Authorization": "Bearer nope"})
        daemon.DoclingDaemonHandler.do_POST(wrong)
        assert wrong.header_value("status") == HTTPStatus.UNAUTHORIZED
        assert cancelled == []

        right = self._handler("/cancel?job_id=job-1", headers={"Authorization": "Bearer s3cret"})
        daemon.DoclingDaemonHandler.do_POST(right)
        assert right.header_value("status") == HTTPStatus.OK
        assert cancelled == ["job-1"]

    def test_shutdown_is_off_unless_enabled(self, monkeypatch):
        monkeypatch.setattr(daemon, "_SHUTDOWN_ENABLED", False)
        stopped = []
        monkeypatch.setattr(daemon, "_request_shutdown", lambda: stopped.append(True))
        handler = self._handler("/shutdown")

        daemon.DoclingDaemonHandler.do_POST(handler)

        assert handler.header_value("status") == HTTPStatus.NOT_FOUND
        assert stopped == []

    def test_an_enabled_shutdown_still_refuses_a_browser(self, monkeypatch):
        monkeypatch.setattr(daemon, "_SHUTDOWN_ENABLED", True)
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        stopped = []
        monkeypatch.setattr(daemon, "_request_shutdown", lambda: stopped.append(True))
        handler = self._handler("/shutdown", headers={"Origin": "https://evil.example"})

        daemon.DoclingDaemonHandler.do_POST(handler)

        assert handler.header_value("status") == HTTPStatus.FORBIDDEN
        assert stopped == []

    def test_an_enabled_shutdown_works_for_a_plain_caller(self, monkeypatch):
        monkeypatch.setattr(daemon, "_SHUTDOWN_ENABLED", True)
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        stopped = []
        monkeypatch.setattr(daemon, "_request_shutdown", lambda: stopped.append(True))
        handler = self._handler("/shutdown")

        daemon.DoclingDaemonHandler.do_POST(handler)

        assert handler.header_value("status") == HTTPStatus.OK
        assert stopped == [True]

    def test_the_token_is_required_when_configured(self, monkeypatch):
        monkeypatch.setattr(daemon, "_SHUTDOWN_ENABLED", True)
        monkeypatch.setenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, "s3cret")
        stopped = []
        monkeypatch.setattr(daemon, "_request_shutdown", lambda: stopped.append(True))

        missing = self._handler("/shutdown")
        daemon.DoclingDaemonHandler.do_POST(missing)
        assert missing.header_value("status") == HTTPStatus.UNAUTHORIZED

        wrong = self._handler("/shutdown", headers={"Authorization": "Bearer nope"})
        daemon.DoclingDaemonHandler.do_POST(wrong)
        assert wrong.header_value("status") == HTTPStatus.UNAUTHORIZED

        right = self._handler("/shutdown", headers={"Authorization": "Bearer s3cret"})
        daemon.DoclingDaemonHandler.do_POST(right)
        assert right.header_value("status") == HTTPStatus.OK
        assert stopped == [True]

    def test_a_non_ascii_token_header_is_refused_not_a_crash(self, monkeypatch):
        # Regression: http.server decodes request headers as latin-1, and
        # hmac.compare_digest refuses to compare strings holding non-ASCII characters. One
        # 0xFF byte therefore raised TypeError, and the check runs before the handler's
        # try/except, so the request died with a traceback and no reply at all — reachable by
        # anyone who can open the port, precisely when a token is configured.
        monkeypatch.setattr(daemon, "_SHUTDOWN_ENABLED", True)
        monkeypatch.setenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, "s3cret")
        monkeypatch.setattr(daemon, "_request_shutdown", lambda: None)

        for header in (b"Bearer \xff".decode("latin-1"),
                       b"Bearer s3cre\xff".decode("latin-1"),
                       b"\xc3\xa9".decode("latin-1")):
            handler = self._handler("/shutdown", headers={"Authorization": header})
            daemon.DoclingDaemonHandler.do_POST(handler)
            assert handler.header_value("status") == HTTPStatus.UNAUTHORIZED, repr(header)

    def test_health_needs_no_credential(self, monkeypatch):
        monkeypatch.setenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, "s3cret")
        self._ready(monkeypatch)
        handler = self._handler("/health")

        daemon.DoclingDaemonHandler.do_GET(handler)

        assert handler.header_value("status") == HTTPStatus.OK


class TestParseDocumentWritesTheMarkdown:
    """The whole document is the output, so ``{stem}.md`` is all a parse writes."""

    def _parse(self, monkeypatch, tmp_path):
        import parse_document as module

        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        monkeypatch.setattr(module, "convert_pdf_to_markdown", lambda *a, **k: "# Doc\n")
        monkeypatch.setattr(module, "prepare_office_document", lambda source, **k: source)
        return module.parse_document(write_pdf(tmp_path / "doc.pdf"))

    def test_the_markdown_lands_beside_the_source(self, monkeypatch, tmp_path):
        summary = self._parse(monkeypatch, tmp_path)
        assert pathlib.Path(summary["markdown_path"]) == (tmp_path / "doc.md").resolve()
        assert (tmp_path / "doc.md").read_text(encoding="utf-8") == "# Doc\n"

    def test_the_summary_reports_the_token_count(self, monkeypatch, tmp_path):
        assert self._parse(monkeypatch, tmp_path)["tokens"] == len("# Doc\n") // 4

    def test_the_write_leaves_no_scratch_file(self, monkeypatch, tmp_path):
        # write_atomically renames a temp file into place; a leftover means it did not finish.
        self._parse(monkeypatch, tmp_path)
        assert [p.name for p in tmp_path.glob(".*.tmp")] == []


class TestParseDocumentStopsBeforeConverting:
    """A stop that comes while LibreOffice works skips the Docling conversion."""

    def test_a_stop_during_the_preparation_skips_the_conversion(self, monkeypatch, tmp_path):
        import parse_document as module

        converted = []
        prepared = []
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        monkeypatch.setattr(
            module, "convert_pdf_to_markdown", lambda *a, **k: converted.append(1) or "# Doc\n"
        )
        monkeypatch.setattr(
            module, "prepare_office_document", lambda source, **k: prepared.append(1) or source
        )

        # The stop comes while LibreOffice works, so only a check after it can see it
        with pytest.raises(pdf_parser.ParseAbandonedError):
            module.parse_document(
                write_pdf(tmp_path / "doc.pdf"), should_abandon=lambda: bool(prepared)
            )
        assert converted == []
        assert not (tmp_path / "doc.md").exists()


class TestBackgroundParseStopped:
    """A stopped background parse sends no callback, wherever the stop finds it."""

    class _State:
        def __init__(self, stopped_from_check):
            self.parse_slots = threading.Semaphore(1)
            self.stopped_from_check = stopped_from_check
            self.checks = 0
            self.sent = []

        def is_cancelled(self, job_id):
            self.checks += 1
            return self.checks >= self.stopped_from_check

        def send_callback(self, job_id, callback_url, token, payload):
            self.sent.append(payload)

    def _run(self, monkeypatch, tmp_path, state, run_parse):
        ran = []
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_run_parse", lambda *a, **k: ran.append(1) or run_parse())
        daemon._parse_and_call_back("job-1", "http://callback", "token", tmp_path / "doc.pdf")
        return ran

    def test_a_parse_nobody_stopped_calls_back(self, monkeypatch, tmp_path):
        state = self._State(stopped_from_check=99)
        self._run(monkeypatch, tmp_path, state, dict)
        assert len(state.sent) == 1

    def test_a_parse_stopped_while_it_waits_neither_converts_nor_calls_back(
        self, monkeypatch, tmp_path
    ):
        # Not yet when it is queued, but by the time it has the slot
        state = self._State(stopped_from_check=2)
        assert self._run(monkeypatch, tmp_path, state, dict) == []
        assert state.sent == []

    def test_a_parse_stopped_while_it_converts_does_not_call_back(self, monkeypatch, tmp_path):
        # A DOCX cannot stop mid-conversion, so only the check after it keeps the callback back
        state = self._State(stopped_from_check=3)
        assert self._run(monkeypatch, tmp_path, state, dict) == [1]
        assert state.sent == []

    def test_a_parse_abandoned_mid_conversion_does_not_call_back(self, monkeypatch, tmp_path):
        def abandon():
            raise pdf_parser.ParseAbandonedError("the caller cancelled this parse")

        state = self._State(stopped_from_check=99)
        self._run(monkeypatch, tmp_path, state, abandon)
        assert state.sent == []


class TestParseDocumentCorrectsHeadingLevels:
    """The bookmark pass is wired in before the write, so the ``.md`` on disk carries the
    document-wide levels rather than the per-batch ones. The pass itself is unit-tested in
    ``test_heading_levels.py``; only the wiring needs Docling to be importable.
    """

    def _parse(self, monkeypatch, tmp_path, markdown):
        import heading_levels
        import parse_document as module

        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        monkeypatch.setattr(module, "convert_pdf_to_markdown", lambda *a, **k: markdown)
        monkeypatch.setattr(module, "prepare_office_document", lambda source, **k: source)
        monkeypatch.setattr(
            heading_levels, "extract_bookmarks",
            lambda source: [{"title": "Study Design", "level": 2, "page": 1}],
        )
        module.parse_document(write_pdf(tmp_path / "doc.pdf"))
        return (tmp_path / "doc.md").read_text(encoding="utf-8")

    def test_the_written_markdown_carries_the_bookmark_level(self, monkeypatch, tmp_path):
        written = self._parse(monkeypatch, tmp_path, "<!-- page: 1 -->\n# Study Design\n")
        assert written == "<!-- page: 1 -->\n## Study Design\n"

    def test_a_heading_with_no_bookmark_is_left_alone(self, monkeypatch, tmp_path):
        written = self._parse(monkeypatch, tmp_path, "<!-- page: 1 -->\n# Other Section\n")
        assert written == "<!-- page: 1 -->\n# Other Section\n"


class TestCliBatchPagesFlag:
    """--batch-pages was parsed and validated, then dropped before the converter saw it."""

    def _run(self, monkeypatch, tmp_path, *flags):
        import docling_parser

        pdf = tmp_path / "doc.pdf"
        pdf.write_bytes(b"%PDF")
        seen: dict = {}

        def capture(_input_path, **kwargs):
            seen.update(kwargs)
            return {"markdown_path": str(tmp_path / "doc.md"), "tokens": 0, "logs": ""}

        monkeypatch.setattr(docling_parser, "parse_document", capture)
        monkeypatch.setattr(sys, "argv", ["docling_parser.py", str(pdf), *flags])
        docling_parser.main()
        return seen

    def test_batch_pages_reaches_the_converter(self, monkeypatch, tmp_path):
        assert self._run(monkeypatch, tmp_path, "--batch-pages", "1")["pdf_batch_pages"] == 1

    def test_omitting_it_leaves_the_size_automatic(self, monkeypatch, tmp_path):
        assert self._run(monkeypatch, tmp_path)["pdf_batch_pages"] is None


@pytest.mark.usefixtures("short_batch_timeouts")
class TestRunPdfChunksBrokenPool:
    """A dead pool must surface as BrokenProcessPool so the daemon can act on it."""

    def test_broken_pool_propagates(self, monkeypatch):
        def explode(_chunk):
            raise BrokenProcessPool("worker was killed")

        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", explode)
        with ThreadPoolExecutor(max_workers=2) as pool:
            with pytest.raises(BrokenProcessPool):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 2), ("doc.pdf", 3, 4)], pool, log=lambda _m: None
                )

    def test_an_ordinary_batch_failure_still_becomes_a_runtime_error(self, monkeypatch):
        def explode(_chunk):
            raise RuntimeError("page 3 is broken")

        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", explode)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(RuntimeError, match="Page batch conversion failed"):
                pdf_parser._run_pdf_chunks([("doc.pdf", 1, 2)], pool, log=lambda _m: None)

    def test_the_failure_carries_the_reason_and_the_pages(self, monkeypatch):
        # This message is what the container log records against the reply's reference, so a
        # bare "a batch failed" leaves nothing for whoever goes looking to act on.
        def explode(_chunk):
            raise RuntimeError("page 3 is broken")

        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", explode)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(RuntimeError) as raised:
                pdf_parser._run_pdf_chunks([("doc.pdf", 1, 2)], pool, log=lambda _m: None)
        assert "page 3 is broken" in str(raised.value)
        assert "pages 1-2" in str(raised.value)


@pytest.mark.usefixtures("short_batch_timeouts")
class TestAConversionHasADeadline:
    """``document_timeout`` bounds one page batch, and a document is up to 125 of them.

    So nothing bounded a request. A batch wedged inside a single page never returns at all,
    and waiting on it held the daemon's only parse slot for good: every later caller got a 503
    while ``/health`` went on answering 200, which is a hang no healthcheck restarts.
    """

    def test_a_conversion_past_the_ceiling_is_abandoned(self, monkeypatch):
        # Slower than the ceiling, but it does stop when asked: the batch is reclaimed and the
        # conversion is reported as over its deadline, not as a wedged worker.
        def slow(_chunk):
            time.sleep(0.6)
            return (1, 2, "ok", "", 0, 0.0, None)

        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", slow)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with pytest.raises(RuntimeError, match="ceiling"):
                pdf_parser._run_pdf_chunks(
                    [("doc.pdf", 1, 2)], pool, log=lambda _m: None, timeout=0.2
                )

    def test_a_conversion_inside_the_ceiling_is_untouched(self, monkeypatch):
        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk",
                            lambda chunk: (chunk[1], chunk[2], "ok", "md", 2, 0.0, None))
        with ThreadPoolExecutor(max_workers=1) as pool:
            done = pdf_parser._run_pdf_chunks(
                [("doc.pdf", 1, 2)], pool, log=lambda _m: None, timeout=30
            )
        assert [result[0] for result in done] == [1]

    def test_a_batch_that_will_not_stop_is_a_stuck_worker(self, monkeypatch):
        release = threading.Event()

        def wedged(_chunk):
            release.wait(10)
            return (1, 2, "ok", "", 0, 0.0, None)

        monkeypatch.setattr(pdf_parser, "parse_pdf_chunk", wedged)
        monkeypatch.setattr(pdf_parser, "ABANDON_TIMEOUT_SECONDS", 0.2)
        monkeypatch.setattr(
            pdf_parser, "PDF_PIPELINE_OPTIONS", SimpleNamespace(document_timeout=None)
        )
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(pdf_parser.parse_pdf_chunk, ("doc.pdf", 1, 2))
            try:
                with pytest.raises(pdf_parser.StuckWorkerError):
                    pdf_parser._abandon_batches([future], log=lambda _m: None)
            finally:
                release.set()

    def test_the_whole_conversion_gets_at_least_one_batch(self):
        # The two ceilings live in different modules. A parse ceiling under the per-batch one
        # would mean no batch can finish inside it, so every document past a few pages fails
        # on the clock rather than on anything about the document.
        import docling_config

        assert (pdf_parser.DEFAULT_PARSE_TIMEOUT_SECONDS
                >= docling_config.DEFAULT_DOCUMENT_TIMEOUT_SECONDS)

    def test_the_ceiling_can_be_turned_off(self, monkeypatch):
        monkeypatch.setenv(pdf_parser.PARSE_TIMEOUT_VARIABLE, "0")
        assert pdf_parser.get_parse_timeout_seconds() is None

    def test_the_ceiling_is_read_from_the_environment(self, monkeypatch):
        monkeypatch.setenv(pdf_parser.PARSE_TIMEOUT_VARIABLE, "90")
        assert pdf_parser.get_parse_timeout_seconds() == 90.0


class TestBrokenPoolShutsDown:
    """A broken PDF pool has to end the process, not just flip a flag."""

    def test_broken_pool_requests_shutdown(self, monkeypatch, tmp_path):
        state = SimpleNamespace(
            shutdown_requested=False, pdf_executor_broken=False,
            pdf_executor=None, worker_count=1, docx_lock=None, docx_converter=None,
        )
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_SERVER", None)

        def explode(*args, **kwargs):
            raise BrokenProcessPool("forced")

        monkeypatch.setattr(daemon, "parse_document", explode)
        pdf = tmp_path / "doc.pdf"
        pdf.write_bytes(b"%PDF-1.4")

        with pytest.raises(RuntimeError, match="PDF worker pool is broken"):
            daemon._run_parse(pdf)

        assert state.pdf_executor_broken is True
        assert state.shutdown_requested is True


class TestPathBasedParseContract:
    """The daemon accepts shared-docs paths; legacy byte-upload helpers stay gone."""

    def test_resolve_parse_path_exists(self):
        assert hasattr(daemon, "resolve_parse_path")
        assert hasattr(daemon, "get_shared_docs_root")

    def test_legacy_byte_upload_helpers_are_gone(self):
        for name in ("_spool_upload", "_safe_suffix", "MAX_UPLOAD_BYTES", "MIN_GZIP_BYTES"):
            assert not hasattr(daemon, name), name

    def test_no_parse_output_dir_argument(self):
        parser_source = daemon.parse_args.__code__.co_consts
        assert not any(isinstance(c, str) and "parse-output-dir" in c for c in parser_source)


class TestTheSignalHandlerOnlySetsFlags:
    """``_handle_signal`` runs between bytecodes on whichever thread is executing.

    It used to start a thread from there. ``threading`` is not reentrant: the server starts a
    thread per request, so a signal arriving inside ``Thread.start()`` would have re-entered it
    holding its own lock, and a deadlock at that point ends with the container killed once its
    grace period runs out.
    """

    def _quiet(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", None)
        monkeypatch.setattr(daemon, "_SHUTDOWN_REQUESTED", False)

    def test_it_starts_no_thread(self, monkeypatch):
        self._quiet(monkeypatch)

        def refuse(*args, **kwargs):
            raise AssertionError("a signal handler must not start a thread")

        monkeypatch.setattr(threading, "Thread", refuse)
        daemon._handle_signal(15, None)
        assert daemon._SHUTDOWN_REQUESTED is True

    def test_it_does_not_touch_the_server(self, monkeypatch):
        # shutdown() waits for the serve_forever loop to acknowledge, which the handler cannot
        # do: it may well be running on that very thread.
        self._quiet(monkeypatch)
        touched = []
        monkeypatch.setattr(daemon, "_SERVER",
                            SimpleNamespace(shutdown=lambda: touched.append("shutdown")))
        daemon._handle_signal(15, None)
        assert touched == []

    def test_it_also_marks_the_state(self, monkeypatch):
        state = SimpleNamespace(shutdown_requested=False, pdf_executor_broken=False)
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_SHUTDOWN_REQUESTED", False)
        daemon._handle_signal(15, None)
        assert state.shutdown_requested is True


class TestShutdownDrain:
    """server_close() has to actually wait for an in-flight request.

    Regression: ``ThreadingHTTPServer`` sets ``daemon_threads = True``, and
    ``socketserver._Threads.append`` returns early for a daemon thread — so no request thread
    was ever tracked and ``server_close()``'s join joined an empty list. It returned in 0.00s
    with a conversion still running, which made the whole shutdown ordering in ``main()`` a
    no-op: the pool was torn down under the conversion, its queued page batches cancelled, and
    the process exited before the caller heard anything. Nothing covered this.
    """

    def _slow_handler(self, seconds, started, finished):
        class Slow(daemon.DoclingDaemonHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *args):
                pass

            def do_GET(self):
                started.set()
                time.sleep(seconds)
                finished.set()
                body = b'{"ok":true}'
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return Slow

    def test_the_server_does_not_use_daemon_threads(self):
        # The one attribute the whole drain depends on.
        assert daemon.DrainingHTTPServer.daemon_threads is False

    def test_server_close_waits_for_a_request_in_flight(self):
        import socket

        started = threading.Event()
        finished = threading.Event()
        server = daemon.DrainingHTTPServer(
            ("127.0.0.1", 0), self._slow_handler(2.0, started, finished)
        )
        threading.Thread(target=server.serve_forever, daemon=True).start()
        port = server.server_address[1]

        replies = []

        def call():
            sock = socket.create_connection(("127.0.0.1", port))
            sock.settimeout(15)
            sock.sendall(b"GET /health HTTP/1.1\r\nHost: x\r\n\r\n")
            try:
                replies.append(sock.recv(64))
            finally:
                sock.close()

        caller = threading.Thread(target=call)
        caller.start()
        # Wait for the handler to *start*, not merely to not have finished: without this the
        # shutdown could land before the request thread existed, leaving nothing to join and
        # making the assertion below pass or fail on timing rather than on behaviour.
        assert started.wait(10), "the request never reached the handler"
        assert not finished.is_set(), "the handler finished before the drain was tested"

        server.shutdown()
        started = time.perf_counter()
        server.server_close()
        waited = time.perf_counter() - started
        caller.join(15)

        assert finished.is_set(), "server_close returned before the handler finished"
        assert waited > 0.5, f"server_close returned in {waited:.2f}s without draining"
        assert replies and replies[0].startswith(b"HTTP/1.1 200"), replies


class TestParseFailureStatuses:
    """The three ways a parse can fail have to stay distinguishable to the caller.

    ``_run_parse`` answers ``BrokenProcessPool`` by flagging the pool *and* calling
    ``_request_shutdown()``, so ``shutdown_requested`` is set for a dead pool too. A
    shutdown-only check therefore reported an OOM-killed worker as "daemon shutting down
    mid-parse" — the wrong cause, and indistinguishable from a plain SIGTERM, while
    ``_get_health_status()`` still said ``pdf_pool_broken``. Nothing covered ``_handle_parse`` for
    any of these; ``TestBrokenPoolShutsDown`` calls ``_run_parse`` directly.

    All three now answer in the daemon's own words. The exception's own message is logged
    against a reference and not sent, because it is assembled from internals: soffice's raw
    output, a Docling error quoting the shared-docs path.
    """

    def _handler(self, path):
        handler = _FakeHandler(b"")
        del handler.headers["Content-Length"]
        handler.path = path
        return handler

    def _state(self, monkeypatch):
        state = SimpleNamespace(
            shutdown_requested=False,
            pdf_executor_broken=False,
            worker_count=1,
            parse_slots=threading.BoundedSemaphore(1),
        )
        state.is_ready = lambda: True
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_SERVER", None)
        return state

    def _staged(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        return write_pdf(tmp_path / "doc.pdf")

    def _run(self, monkeypatch, tmp_path, failure):
        state = self._state(monkeypatch)
        pdf = self._staged(monkeypatch, tmp_path)
        monkeypatch.setattr(daemon, "_run_parse", lambda *a, **k: failure(state))
        handler = self._handler(f"/parse?path={pdf}")
        daemon.DoclingDaemonHandler._handle_parse(handler)
        return handler

    def _broken_pool(self, state):
        # Exactly what _run_parse does for a BrokenProcessPool.
        state.pdf_executor_broken = True
        state.shutdown_requested = True
        raise RuntimeError("PDF worker pool is broken; restart the daemon")

    def _shutdown(self, state):
        state.shutdown_requested = True
        raise RuntimeError("batch cancelled")

    def _bad_document(self, _state):
        raise ValueError("invalid xref table")

    def test_a_broken_pool_is_a_500_naming_the_pool(self, monkeypatch, tmp_path):
        handler = self._run(monkeypatch, tmp_path, self._broken_pool)
        assert handler.header_value("status") == HTTPStatus.INTERNAL_SERVER_ERROR
        assert b"worker pool is broken" in handler.written
        assert b"shutting down mid-parse" not in handler.written

    def test_a_graceful_shutdown_is_a_retryable_503(self, monkeypatch, tmp_path):
        handler = self._run(monkeypatch, tmp_path, self._shutdown)
        assert handler.header_value("status") == HTTPStatus.SERVICE_UNAVAILABLE
        assert b"retry this document" in handler.written
        assert b"batch cancelled" not in handler.written

    def test_a_bad_document_is_a_500_carrying_a_reference(self, monkeypatch, tmp_path):
        handler = self._run(monkeypatch, tmp_path, self._bad_document)
        assert handler.header_value("status") == HTTPStatus.INTERNAL_SERVER_ERROR
        assert b"invalid xref table" not in handler.written, "the internals reached the caller"
        assert b"reference" in handler.written

    def test_the_reference_in_the_reply_is_the_one_in_the_log(self, monkeypatch, tmp_path,
                                                              capsys):
        handler = self._run(monkeypatch, tmp_path, self._bad_document)
        reference = json.loads(handler.written.decode("utf-8"))["reference"]
        logged = capsys.readouterr().err
        assert f"Parse failure {reference}" in logged
        assert "invalid xref table" in logged, "the reason has to survive somewhere"

    def test_two_failures_do_not_share_a_reference(self, monkeypatch, tmp_path):
        first = self._run(monkeypatch, tmp_path, self._bad_document)
        second = self._run(monkeypatch, tmp_path, self._bad_document)
        assert (json.loads(first.written.decode("utf-8"))["reference"]
                != json.loads(second.written.decode("utf-8"))["reference"])

    def test_a_wedged_worker_is_reported_as_a_broken_pool(self, monkeypatch, tmp_path):
        # Nothing here can reclaim the worker, so the pool cannot be reused and /health has to
        # start failing -- otherwise the container is never restarted, and every later parse
        # answers 503 against a probe still saying 200.
        state = self._state(monkeypatch)
        state.pdf_executor = None
        state.docx_lock = None
        state.docx_converter = None
        monkeypatch.setattr(daemon, "_SHUTDOWN_REQUESTED", False)
        pdf = self._staged(monkeypatch, tmp_path)

        def wedged(*args, **kwargs):
            raise pdf_parser.StuckWorkerError("a page batch did not stop")

        # Through the real _run_parse, because its except clause is what is under test.
        monkeypatch.setattr(daemon, "parse_document", wedged)
        handler = self._handler(f"/parse?path={pdf}")
        daemon.DoclingDaemonHandler._handle_parse(handler)
        assert state.pdf_executor_broken is True
        assert daemon._get_health_status() == "pdf_pool_broken"
        assert handler.header_value("status") == HTTPStatus.INTERNAL_SERVER_ERROR
        assert b"worker pool is broken" in handler.written

    def test_the_three_outcomes_are_not_conflated(self, monkeypatch, tmp_path):
        # The property that regressed: a dead pool and a SIGTERM must not look the same.
        broken = self._run(monkeypatch, tmp_path, self._broken_pool)
        shutdown = self._run(monkeypatch, tmp_path, self._shutdown)
        assert broken.header_value("status") != shutdown.header_value("status")


def _parse_only_state():
    """A DaemonState built by its own ``__init__``, with no PDF pool or DOCX converter.

    Those start processes and load models. Everything else, the lock type included, is what
    the daemon really uses.
    """
    with mock.patch.multiple(
        daemon,
        calc_workers=lambda _workers: 1,
        ProcessPoolExecutor=mock.MagicMock(),
        warm_pdf_workers=lambda *args, **kwargs: None,
        get_docx_converter=mock.MagicMock(),
    ):
        return daemon.DaemonState(None)


class TestAsyncParseAcceptance:
    """The callback-delivered /parse variant: validation, configuration gating, the 202."""

    @pytest.fixture
    def configured(self, monkeypatch):
        monkeypatch.setenv(parse_callbacks.URL_ENVIRONMENT_VARIABLE, "http://iap:8080/cb")
        monkeypatch.setenv(parse_callbacks.TOKEN_ENVIRONMENT_VARIABLE, "the-jwt")

    def test_overlong_job_id_is_rejected(self):
        with pytest.raises(daemon.ParseRequestError, match="long"):
            daemon.DoclingDaemonHandler._accept_async_parse(
                _FakeHandler(b""), "x" * 201, Path("doc.pdf"))

    def test_oversized_document_is_refused_before_queuing(self, monkeypatch, configured):
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        submitted = []
        monkeypatch.setattr(state, "submit_parse", lambda *a, **k: submitted.append(a))

        def refuse(_path, _requested):
            raise daemon.ParseRequestError("document is over the byte limit")

        monkeypatch.setattr(daemon, "refuse_oversized_input", refuse)

        with pytest.raises(daemon.ParseRequestError, match="byte limit"):
            daemon.DoclingDaemonHandler._accept_async_parse(
                _FakeHandler(b""), "86a4c102", Path("doc.pdf"))

        # Refused before it ever became a background job, unlike a failure the daemon itself
        # discovers only once it starts converting
        assert not submitted

    def test_the_callers_limits_are_applied_before_queuing(self, monkeypatch, configured):
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(state, "submit_parse", lambda *a, **k: None)
        checked = []
        monkeypatch.setattr(
            daemon, "refuse_oversized_input", lambda path, requested: checked.append(requested))
        requested = daemon.RequestedLimits(max_bytes=10, max_pages=2, max_expanded_bytes=30)

        daemon.DoclingDaemonHandler._accept_async_parse(
            _FakeHandler(b""), "86a4c102", Path("doc.pdf"), requested)

        assert checked == [requested]

    def test_missing_token_refuses_asynchronous_parsing(self, monkeypatch):
        monkeypatch.setenv(parse_callbacks.URL_ENVIRONMENT_VARIABLE, "http://iap:8080/cb")
        monkeypatch.delenv(parse_callbacks.TOKEN_ENVIRONMENT_VARIABLE, raising=False)

        status, body = daemon.DoclingDaemonHandler._accept_async_parse(
            _FakeHandler(b""), "86a4c102", Path("doc.pdf"))

        assert status == HTTPStatus.SERVICE_UNAVAILABLE
        assert parse_callbacks.TOKEN_ENVIRONMENT_VARIABLE in body["error"]

    def test_missing_callback_url_refuses_asynchronous_parsing(self, monkeypatch):
        monkeypatch.delenv(parse_callbacks.URL_ENVIRONMENT_VARIABLE, raising=False)
        monkeypatch.setenv(parse_callbacks.TOKEN_ENVIRONMENT_VARIABLE, "the-jwt")
        status, body = daemon.DoclingDaemonHandler._accept_async_parse(
            _FakeHandler(b""), "86a4c102", Path("doc.pdf"))

        assert status == HTTPStatus.SERVICE_UNAVAILABLE
        assert parse_callbacks.URL_ENVIRONMENT_VARIABLE in body["error"]

    def test_accepted_parse_uses_the_configured_callback(self, monkeypatch, configured):
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        calls = []
        started = threading.Event()

        def record(job_id, callback_url, token, input_path):
            calls.append((job_id, callback_url, token, input_path))
            started.set()

        monkeypatch.setattr(daemon, "_parse_and_call_back", record)
        handler = _FakeHandler(b"")

        try:
            reply = daemon.DoclingDaemonHandler._accept_async_parse(
                handler, "86a4c102", Path("doc.pdf"))

            assert reply == (HTTPStatus.ACCEPTED, {"job_id": "86a4c102", "status": "queued"})
            assert started.wait(5), "the background parse never started"
        finally:
            state.parse_executor.shutdown(wait=True)
        # The destination comes from the daemon's environment, not from the request
        assert calls == [("86a4c102", "http://iap:8080/cb", "the-jwt", Path("doc.pdf"))]

    def test_a_shutting_down_daemon_refuses_the_parse(self, monkeypatch, configured):
        state = _parse_only_state()
        state.shutdown_requested = True
        monkeypatch.setattr(daemon, "_STATE", state)
        status, body = daemon.DoclingDaemonHandler._accept_async_parse(
            _FakeHandler(b""), "86a4c102", Path("doc.pdf"))

        assert status == HTTPStatus.SERVICE_UNAVAILABLE
        assert body["error"] == "daemon shutting down"


class TestBackgroundParseScheduling:
    """Accepted parses are bounded, and a shutdown still answers for every one of them."""

    def test_a_background_parse_and_a_synchronous_one_cannot_overlap(self, monkeypatch):
        # The two paths arrived from different branches with a limit each, so the pool ran
        # one background parse and the handler allowed one synchronous parse — two
        # conversions against a RAM budget calculated for one. Both take the same slot now.
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        running = threading.Event()
        release = threading.Event()

        def slow(*args, **kwargs):
            running.set()
            assert release.wait(5)
            return {"ok": True}

        monkeypatch.setattr(daemon, "_run_parse", slow)
        monkeypatch.setattr(parse_callbacks, "deliver", lambda *a, **k: None)
        worker = threading.Thread(
            target=daemon._parse_and_call_back,
            args=("job", "http://iap/cb", "the-jwt", Path("a.pdf")),
        )
        worker.start()
        try:
            assert running.wait(5), "the background parse never started"
            # This is what the synchronous handler tries before converting
            assert not state.parse_slots.acquire(blocking=False)
        finally:
            release.set()
            worker.join(10)
            # The outcome goes out on its own thread, which must not outlive the stubbed delivery
            state.callback_executor.shutdown(wait=True)
        assert state.parse_slots.acquire(blocking=False)

    def test_parses_run_one_at_a_time(self, monkeypatch):
        state = _parse_only_state()
        started = threading.Semaphore(0)
        release = threading.Event()
        running = []

        def slow(job_id, callback_url, token, input_path, **options):
            running.append(job_id)
            started.release()
            release.wait(5)

        monkeypatch.setattr(daemon, "_parse_and_call_back", slow)
        try:
            for index in range(3):
                state.submit_parse(f"job-{index}", "http://iap/cb", "the-jwt", Path("a.pdf"))

            assert started.acquire(timeout=5)
            # MAX_CONCURRENT_PARSES is 1, so the other two queue instead of each taking a
            # thread and a share of the RAM the PDF pool was sized for
            assert running == ["job-0"]
            assert len(state.pending_parses) == 3
        finally:
            release.set()
            state.parse_executor.shutdown(wait=True)

    def test_a_finished_parse_is_forgotten(self, monkeypatch):
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_parse_and_call_back", lambda *args, **kwargs: None)

        state.submit_parse("job", "http://iap/cb", "the-jwt", Path("a.pdf"))
        state.parse_executor.shutdown(wait=True)

        assert state.pending_parses == {}

    def test_a_shutdown_fails_the_parses_that_never_started(self, monkeypatch):
        state = _parse_only_state()
        started = threading.Event()
        release = threading.Event()
        delivered = []

        def slow(job_id, callback_url, token, input_path, **options):
            started.set()
            release.wait(5)

        monkeypatch.setattr(daemon, "_parse_and_call_back", slow)
        monkeypatch.setattr(parse_callbacks, "deliver",
                            lambda url, payload, **kwargs: delivered.append((url, payload)))
        try:
            state.submit_parse("running", "http://iap/cb", "the-jwt", Path("a.pdf"))
            state.submit_parse("queued", "http://iap/cb", "the-jwt", Path("b.pdf"))
            assert started.wait(5)

            state.drain_parses(timeout=0.2)

            # The queued one never ran and never will, so its caller is told instead of
            # being left polling an active job forever
            assert [payload["job_id"] for _url, payload in delivered] == ["queued"]
            assert delivered[0][1]["ok"] is False
            assert "shut down" in delivered[0][1]["error"]
            assert state.shutdown_requested is True
        finally:
            release.set()
            state.parse_executor.shutdown(wait=True)

    def test_a_failed_shutdown_callback_does_not_skip_the_rest(self, monkeypatch):
        state = _parse_only_state()
        started = threading.Event()
        release = threading.Event()
        delivered = []

        def slow(job_id, callback_url, token, input_path, **options):
            started.set()
            release.wait(5)

        def deliver(url, payload, **kwargs):
            if payload["job_id"] == "queued-a":
                raise ValueError("callback boom")
            delivered.append(payload["job_id"])

        monkeypatch.setattr(daemon, "_parse_and_call_back", slow)
        monkeypatch.setattr(parse_callbacks, "deliver", deliver)
        try:
            state.submit_parse("running", "http://iap/cb", "the-jwt", Path("a.pdf"))
            state.submit_parse("queued-a", "http://iap/cb", "the-jwt", Path("b.pdf"))
            state.submit_parse("queued-b", "http://iap/cb", "the-jwt", Path("c.pdf"))
            assert started.wait(5)

            state.drain_parses(timeout=0.2)

            assert delivered == ["queued-b"]
        finally:
            release.set()
            state.parse_executor.shutdown(wait=True)

    def test_no_new_parse_is_accepted_once_shutting_down(self):
        state = _parse_only_state()
        state.shutdown_requested = True

        with pytest.raises(RuntimeError, match="shutting down"):
            state.submit_parse("job", "http://iap/cb", "the-jwt", Path("a.pdf"))

    def test_a_cancelled_conversion_still_calls_back(self, monkeypatch):
        # Closing the PDF pool under a running parse raises CancelledError, which is a
        # BaseException: a plain "except Exception" would let the parse die silently
        def cancelled(*args, **kwargs):
            raise CancelledError()

        delivered = []
        state = _parse_only_state()
        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_run_parse", cancelled)
        monkeypatch.setattr(parse_callbacks, "deliver",
                            lambda url, payload, **kwargs: delivered.append(payload))

        daemon._parse_and_call_back(
            "job", "http://iap/cb", "the-jwt", Path("a.pdf"))
        state.callback_executor.shutdown(wait=True)

        assert delivered == [{"job_id": "job", "ok": False, "error": "CancelledError"}]
        # The slot is handed back even when the conversion blew up
        assert state.parse_slots.acquire(blocking=False)


class TestCallbackDelivery:
    """An outcome is sent from its own thread, and a shutdown still waits for it."""

    def test_the_parse_does_not_wait_for_its_callback(self, monkeypatch):
        state = _parse_only_state()
        release = threading.Event()
        delivered = []

        def slow_deliver(url, payload, **kwargs):
            assert release.wait(5)
            delivered.append(payload["job_id"])

        monkeypatch.setattr(daemon, "_STATE", state)
        monkeypatch.setattr(daemon, "_run_parse", lambda *a, **k: {"ok": True})
        monkeypatch.setattr(parse_callbacks, "deliver", slow_deliver)
        try:
            daemon._parse_and_call_back("job", "http://iap/cb", "the-jwt", Path("a.pdf"))

            # Back while the caller is still recording it, so the next parse can start
            assert delivered == []
            assert len(state.pending_callbacks) == 1
        finally:
            release.set()
            state.callback_executor.shutdown(wait=True)
        assert delivered == ["job"]
        assert state.pending_callbacks == set()

    def test_a_shutdown_waits_for_the_callbacks_being_sent(self, monkeypatch):
        state = _parse_only_state()
        delivered = []

        def slow_deliver(url, payload, **kwargs):
            time.sleep(0.3)
            delivered.append(payload["job_id"])

        monkeypatch.setattr(parse_callbacks, "deliver", slow_deliver)
        try:
            state.send_callback("job", "http://iap/cb", "the-jwt", {"job_id": "job"})

            state.drain_parses(timeout=5)

            assert delivered == ["job"]
        finally:
            state.callback_executor.shutdown(wait=True)

    def test_a_callback_is_sent_here_when_no_thread_can_start(self, monkeypatch):
        state = _parse_only_state()
        state.callback_executor.shutdown(wait=True)
        delivered = []
        monkeypatch.setattr(parse_callbacks, "deliver",
                            lambda url, payload, **kwargs: delivered.append(payload["job_id"]))

        state.send_callback("job", "http://iap/cb", "the-jwt", {"job_id": "job"})

        assert delivered == ["job"]
        assert state.pending_callbacks == set()


def _cancel_in_time(state, job_id):
    """Run cancel_parse on its own thread, so a deadlock fails the test instead of hanging it."""
    answer = []
    worker = threading.Thread(target=lambda: answer.append(state.cancel_parse(job_id)), daemon=True)
    worker.start()
    worker.join(5)
    assert answer, "cancel_parse deadlocked"
    return answer[0]


class TestCancelParse:
    """Stopping one parse without shutting the daemon down."""

    def test_a_queued_parse_is_cancelled(self):
        state = _parse_only_state()
        future = Future()
        state.pending_parses[future] = ("job-1", "http://callback", "token")
        # The done callback runs inside cancel(), on the thread that holds the lock
        future.add_done_callback(state._forget_parse)

        assert _cancel_in_time(state, "job-1") == "cancelled"
        assert future.cancelled()
        assert state.pending_parses == {}

    def test_a_parse_cancelled_before_its_done_callback_is_added_is_forgotten(self):
        # submit_parse stores the future before it adds the done callback
        state = _parse_only_state()
        future = Future()
        state.pending_parses[future] = ("job-1", "http://callback", "token")

        assert state.cancel_parse("job-1") == "cancelled"
        assert state.pending_parses == {}

    def test_a_running_parse_is_marked_stopped(self):
        state = _parse_only_state()
        future = Future()
        future.set_running_or_notify_cancel()
        state.pending_parses[future] = ("job-1", "http://callback", "token")

        assert state.cancel_parse("job-1") == "running"
        assert state.is_cancelled("job-1")

    def test_an_unknown_job_is_not_ours(self):
        assert _parse_only_state().cancel_parse("missing") == "unknown"

    def test_a_stopped_parse_is_forgotten_once_it_has_run(self):
        state = _parse_only_state()
        future = Future()
        state.pending_parses[future] = ("job-1", "http://callback", "token")
        future.add_done_callback(state._forget_parse)
        future.set_running_or_notify_cancel()

        assert state.cancel_parse("job-1") == "running"
        future.set_result(None)

        assert not state.is_cancelled("job-1")
        assert state.pending_parses == {}


class TestCancelEndpoint:
    """``POST /cancel?job_id=`` answers with what became of the parse."""

    def _post(self, monkeypatch, path):
        monkeypatch.delenv(daemon.TOKEN_ENVIRONMENT_VARIABLE, raising=False)
        handler = _FakeHandler(b"")
        del handler.headers["Content-Length"]
        handler.path = path
        daemon.DoclingDaemonHandler.do_POST(handler)
        return handler

    def test_a_known_job_is_stopped(self, monkeypatch):
        state = _parse_only_state()
        future = Future()
        future.set_running_or_notify_cancel()
        state.pending_parses[future] = ("job-1", "http://callback", "token")
        monkeypatch.setattr(daemon, "_STATE", state)

        handler = self._post(monkeypatch, "/cancel?job_id=job-1")

        assert handler.header_value("status") == HTTPStatus.OK
        assert json.loads(handler.written) == {"job_id": "job-1", "status": "running"}
        assert state.is_cancelled("job-1")

    def test_a_request_without_a_job_id_is_refused(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", _parse_only_state())
        handler = self._post(monkeypatch, "/cancel")
        assert handler.header_value("status") == HTTPStatus.BAD_REQUEST

    def test_a_daemon_with_no_state_cannot_stop_anything(self, monkeypatch):
        monkeypatch.setattr(daemon, "_STATE", None)
        handler = self._post(monkeypatch, "/cancel?job_id=job-1")
        assert handler.header_value("status") == HTTPStatus.SERVICE_UNAVAILABLE
