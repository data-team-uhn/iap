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

"""The daemon's HTTP plumbing and request guards, with no Docling import anywhere.

Kept out of :mod:`docling_daemon` so it stays importable without Docling. The daemon's own
test module skips itself wherever Docling is missing, including CI, which would leave these
checks -- the only thing between an unauthenticated caller and the worker pool -- untested.
``test_daemon_utils.py`` runs everywhere.

What is here: the bearer-token secret, the guard refusing browser-originated and
unauthenticated requests to the mutating endpoints, the request-body drain with its size cap,
the capped body reader for endpoints that do take one, the JSON reply helper, and the
``/parse`` query parsing. The generation worker shares all of it, under its own token variable.
"""

from __future__ import annotations

import hmac
import json
import os
import re
from http import HTTPStatus
from typing import Any
from urllib.parse import parse_qs, urlsplit

# Optional shared secret for the mutating endpoints. When set, /parse and /shutdown require
# "Authorization: Bearer <token>". Left unset the port is the only boundary, which is fine for
# a loopback-only deployment and not fine for anything else — hence the warning at startup.
TOKEN_ENVIRONMENT_VARIABLE = "IAP_DOCLING_TOKEN"

# Largest request body read and discarded before answering. Path-based /parse sends none, so
# anything here is a caller's mistake; a declared length past this is refused rather than
# streamed, so nobody can hold a worker thread open feeding it bytes.
MAX_DRAINED_BODY_BYTES = 1024 * 1024

# A Content-Length as HTTP defines it, and not as ``int()`` reads one. ``int`` accepts
# underscores, surrounding whitespace, a leading plus and non-ASCII digits: "1_0" is ten, so a
# three-byte body declared that way had the drain read ten and eat the head of the next
# pipelined request -- exactly the desync the drain exists to prevent.
CONTENT_LENGTH = re.compile(r"[0-9]+")


class RequestBodyRefused(ValueError):
    """A request body that was refused rather than read; the connection is being closed.

    @ivar status: the reply to send, 413 for a body over the limit and 400 for anything else
    """

    def __init__(self, status: HTTPStatus, message: str) -> None:
        super().__init__(message)
        self.status = status


def get_daemon_token(variable: str = TOKEN_ENVIRONMENT_VARIABLE) -> str | None:
    """The shared secret guarding the mutating endpoints, or ``None`` when unset.

    @param variable: the environment variable holding it, so each service can have its own
    """
    token = (os.environ.get(variable) or "").strip()
    return token or None


def is_switched_on(variable: str) -> bool:
    """Whether an environment variable says yes: ``1``, ``true`` or ``yes``, in any case.

    Anything else is no, so ``0`` or ``false``, as a deployment may set to keep a switch off,
    leaves it off.

    @param variable: the environment variable holding the switch
    """
    return (os.environ.get(variable) or "").strip().lower() in ("1", "true", "yes")


def is_token_ascii(variable: str = TOKEN_ENVIRONMENT_VARIABLE) -> bool:
    """Whether the configured token is ASCII, and so unambiguous on the wire.

    ``http.server`` hands headers over latin-1 decoded, while the configured token arrives from
    the environment decoded as UTF-8. Those agree for ASCII. For anything else authentication
    depends on how the client encoded it, so a correct client can quietly fail. Unset is fine.

    @param variable: the environment variable holding the token
    """
    token = get_daemon_token(variable)
    if token is None:
        return True
    return token.isascii()


def send_json_response(handler, status: int, payload: dict[str, Any]) -> None:
    """Send ``payload`` as JSON."""
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    if handler.close_connection:
        handler.send_header("Connection", "close")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def drain_request_body(handler) -> bool:
    """Read and discard any unread request body (path-based /parse has none).

    @return: whether the body was dealt with. ``False`` means the connection is being closed
        instead — a chunked or oversized body is refused rather than streamed, and the caller
        should answer and stop rather than carry on with a request it could not fully read.
    """
    if handler.headers.get("Transfer-Encoding"):
        handler.close_connection = True
        return False
    declared = handler.headers.get("Content-Length")
    if not declared:
        return True
    if not CONTENT_LENGTH.fullmatch(declared):
        handler.close_connection = True
        return False
    remaining = int(declared)
    if remaining > MAX_DRAINED_BODY_BYTES:
        handler.close_connection = True
        return False
    while remaining > 0:
        block = handler.rfile.read(min(65536, remaining))
        if not block:
            handler.close_connection = True
            return False
        remaining -= len(block)
    return True


def read_request_body(handler, limit: int) -> bytes:
    """Read the whole request body, which must be declared with a Content-Length.

    The same strictness as :func:`drain_request_body`, for an endpoint that needs the bytes:
    a chunked body or one past ``limit`` is refused before anything is read, so nobody can hold
    a worker thread open by feeding it.

    @param handler: the request handler being served
    @param limit: the largest body accepted, in bytes
    @return: the body, empty when none was sent
    @raise RequestBodyRefused: when the body was not read, with the connection set to close
    """
    if handler.headers.get("Transfer-Encoding"):
        handler.close_connection = True
        raise RequestBodyRefused(HTTPStatus.BAD_REQUEST, "the body must have a Content-Length")
    declared = handler.headers.get("Content-Length")
    if not declared:
        return b""
    if not CONTENT_LENGTH.fullmatch(declared):
        handler.close_connection = True
        raise RequestBodyRefused(HTTPStatus.BAD_REQUEST, "malformed Content-Length")
    length = int(declared)
    if length > limit:
        handler.close_connection = True
        raise RequestBodyRefused(
            HTTPStatus.REQUEST_ENTITY_TOO_LARGE, f"the body is over the {limit:,}-byte limit"
        )

    # Read it all; a short read means the client hung up partway
    body = handler.rfile.read(length)
    if len(body) < length:
        handler.close_connection = True
        raise RequestBodyRefused(HTTPStatus.BAD_REQUEST, "the body ended early")
    return body


def refuse_unauthorized(
    handler, endpoint: str, *, log, variable: str = TOKEN_ENVIRONMENT_VARIABLE
) -> bool:
    """Reject a mutating request that came from a browser, or that lacks the secret.

    Two checks, covering different callers:

    * An ``Origin`` header means a page made this request, and nothing that legitimately drives
      this daemon is a web page. Loopback binding is no defence: the browser runs on the same
      host and a simple-content-type ``POST`` needs no preflight, so any site the operator
      visits could otherwise spend the worker pool or call ``/shutdown``.
    * A bearer token, when :data:`TOKEN_ENVIRONMENT_VARIABLE` is set, so that reaching the
      port is not by itself authority to use it.

    @param handler: the request handler being served
    @param endpoint: the endpoint name, for the log line
    @param log: line logger for the refusal
    @param variable: the environment variable holding this service's token
    @return: whether the request was refused, with a response already written
    """
    if handler.headers.get("Origin") is not None:
        log(f"Refused a browser-originated {endpoint} request")
        send_json_response(
            handler,
            HTTPStatus.FORBIDDEN,
            {"error": "requests carrying an Origin header are not accepted"},
        )
        return True
    token = get_daemon_token(variable)
    if token is None:
        return False
    # Compare bytes, not str. compare_digest raises TypeError on a non-ASCII string, and this
    # runs before the handler's try/except, so one 0xFF byte killed the request with no reply.
    # The header goes back to the latin-1 bytes the client sent; the configured token is UTF-8.
    # Those match only for an ASCII token, which is why is_token_ascii() warns at startup.
    presented = (handler.headers.get("Authorization") or "").encode("latin-1", "replace")
    if not hmac.compare_digest(presented, f"Bearer {token}".encode()):
        send_json_response(
            handler,
            HTTPStatus.UNAUTHORIZED,
            {"error": f"missing or invalid {variable} bearer token"},
        )
        return True
    return False


def parse_query(path: str) -> dict[str, list[str]]:
    """The query string of a request path, decoded.

    Note that ``parse_qs`` decodes ``+`` as a space, which is why a filename containing one has
    to reach ``?path=`` percent-encoded (see :func:`shared_docs.resolve_parse_path`).
    """
    return parse_qs(urlsplit(path).query)
