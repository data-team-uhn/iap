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

"""Attacks on the shared-docs allowlist, the boundary guarding ``POST /parse?path=``.

CodeQL's ``py/path-injection`` query models ``os.path.realpath`` (normalization) then
``str.startswith`` (SafeAccessCheck on the true branch). It does not model
``os.path.commonpath`` or ``Path.relative_to``. ``resolve_parse_path`` uses all three:
``startswith`` so the query sees a check, ``commonpath`` so a sibling whose name merely
starts with the root is still refused. Derived writes (``{stem}.md``) are
new path expressions and stay tainted; they go through the I/O helpers that repeat
``realpath`` + ``startswith`` in the same function as the syscall.

A security check should not lean on a stand-in for Docling, so :mod:`shared_docs` has no
Docling dependency and this runs everywhere.
"""

import os
import tempfile
import zipfile
from pathlib import Path

import pytest

import shared_docs


@pytest.fixture
def root(monkeypatch, tmp_path):
    shared = (tmp_path / "shared").resolve()
    shared.mkdir()
    monkeypatch.setenv("IAP_SHARED_DOCS", str(shared))
    return shared


@pytest.fixture
def outside(tmp_path):
    other = (tmp_path / "outside").resolve()
    other.mkdir()
    (other / "secret.pdf").write_bytes(b"%PDF")
    return other


class TestEscapesAreRefused:
    def test_traversal_out_of_the_root(self, root, outside):
        with pytest.raises(ValueError, match="must be under"):
            shared_docs.resolve_parse_path(str(root / ".." / "outside" / "secret.pdf"))

    def test_deep_traversal(self, root):
        with pytest.raises(ValueError, match="must be under"):
            shared_docs.resolve_parse_path(str(root) + "/../" * 12 + "etc/passwd")

    def test_absolute_path_outside(self, root, outside):
        with pytest.raises(ValueError, match="must be under"):
            shared_docs.resolve_parse_path(str(outside / "secret.pdf"))

    def test_percent_encoded_dots_are_not_decoded(self, root, outside):
        # parse_qs already decoded the value, so these are literal characters, not "..".
        for encoded in ("%2e%2e", "%252e%252e"):
            with pytest.raises(ValueError):
                shared_docs.resolve_parse_path(str(root / encoded / "outside" / "secret.pdf"))

    def test_null_byte(self, root):
        # ParseRequestError, not merely any ValueError: on Linux os.path.realpath raises a bare
        # ValueError for an embedded NUL, which escaped as a 500 — a malformed request reported
        # as a server fault, which a caller that retries 5xx would retry forever. Asserting the
        # base class here passed on both platforms and hid that.
        (root / "good.pdf").write_bytes(b"%PDF")
        with pytest.raises(shared_docs.ParseRequestError):
            shared_docs.resolve_parse_path(str(root / "good.pdf") + "\x00.txt")

    def test_a_null_byte_anywhere_is_a_request_error(self, root):
        for name in ("\x00", "a\x00b.pdf", "\x00.pdf", "good.pdf\x00"):
            with pytest.raises(shared_docs.ParseRequestError):
                shared_docs.resolve_parse_path(str(root / name))

    def test_a_sibling_whose_name_starts_with_the_root(self, root, tmp_path):
        # "/shared-evil" must not pass as being under "/shared". startswith would
        # accept it; commonpath is the check that does not.
        evil = tmp_path / "shared-evil"
        evil.mkdir()
        secret = evil / "secret.pdf"
        secret.write_bytes(b"%PDF")
        root_s = os.path.realpath(root)
        evil_s = os.path.realpath(secret)
        assert os.path.commonpath([root_s, evil_s]) != root_s
        assert evil_s.startswith(root_s)
        with pytest.raises(ValueError, match="must be under"):
            shared_docs.resolve_parse_path(str(secret))

    def test_commonpath_on_different_volumes_is_a_refusal(self, root, monkeypatch):
        (root / "good.pdf").write_bytes(b"%PDF")

        def boom(_paths):
            raise ValueError("Can't mix path types")

        monkeypatch.setattr(os.path, "commonpath", boom)
        with pytest.raises(shared_docs.ParseRequestError, match="must be under"):
            shared_docs.resolve_parse_path(str(root / "good.pdf"))

    def test_a_symlink_pointing_out_of_the_root(self, root, outside):
        try:
            (root / "link.pdf").symlink_to(outside / "secret.pdf")
        except OSError:
            pytest.skip("symlinks not creatable in this environment")
        with pytest.raises(ValueError, match="must be under"):
            shared_docs.resolve_parse_path(str(root / "link.pdf"))

    def test_a_relative_argument_that_looks_like_an_option(self, root):
        # An argument starting with "-" would be read as an option by LibreOffice
        # (py/command-line-injection, alert 10). Only absolute paths under the root get
        # through, so the value handed to soffice can never start with a dash.
        with pytest.raises(ValueError):
            shared_docs.resolve_parse_path("-oEvil.pdf")

    def test_a_directory_is_not_a_document(self, root):
        (root / "sub").mkdir()
        with pytest.raises(ValueError, match="does not exist"):
            shared_docs.resolve_parse_path(str(root / "sub"))

    def test_an_unsupported_suffix(self, root):
        (root / "notes.txt").write_text("hi", encoding="utf-8")
        with pytest.raises(ValueError, match="must end in"):
            shared_docs.resolve_parse_path(str(root / "notes.txt"))

    def test_an_empty_path(self, root):
        with pytest.raises(ValueError, match="required"):
            shared_docs.resolve_parse_path("   ")


class TestLegitimatePathsStillWork:
    def test_a_file_at_the_root(self, root):
        (root / "proto.pdf").write_bytes(b"%PDF")
        assert shared_docs.resolve_parse_path(str(root / "proto.pdf")) == root / "proto.pdf"

    def test_a_nested_file(self, root):
        nested = root / "a" / "b"
        nested.mkdir(parents=True)
        (nested / "proto.pdf").write_bytes(b"%PDF")
        assert shared_docs.resolve_parse_path(str(nested / "proto.pdf")) == nested / "proto.pdf"

    def test_every_accepted_suffix(self, root):
        for name in ("a.pdf", "b.docx", "c.doc"):
            (root / name).write_bytes(b"x")
            assert shared_docs.resolve_parse_path(str(root / name)).name == name

    def test_a_percent_sign_in_the_filename_is_taken_literally(self, root):
        literal = root / "report%20final.pdf"
        literal.write_bytes(b"%PDF")
        assert shared_docs.resolve_parse_path(str(literal)) == literal

    def test_an_accepted_path_satisfies_the_commonpath_sanitizer(self, root):
        (root / "proto.pdf").write_bytes(b"%PDF")
        accepted = shared_docs.resolve_parse_path(str(root / "proto.pdf"))
        root_s = os.path.realpath(root)
        resolved = os.path.realpath(accepted)
        assert resolved.startswith(root_s)
        assert os.path.commonpath([root_s, resolved]) == root_s


class TestTheRootSetting:
    def test_it_is_trimmed(self, monkeypatch, tmp_path):
        monkeypatch.setenv("IAP_SHARED_DOCS", f"  {tmp_path}  ")
        assert shared_docs.get_shared_docs_root() == tmp_path.resolve()

    def test_a_blank_one_is_unset(self, monkeypatch):
        monkeypatch.setenv("IAP_SHARED_DOCS", "   ")
        assert shared_docs.get_shared_docs_root() == Path(shared_docs.DEFAULT_SHARED_DOCS).resolve()


class TestIoHelpersWorkOutsideTheJail:
    def test_write_text_and_replace_on_tmp_path(self, tmp_path):
        # The CLI and pytest write beside files that are not under IAP_SHARED_DOCS.
        dest = tmp_path / "out.md"
        scratch = tmp_path / "out.md.tmp"
        shared_docs.write_text(scratch, "hello")
        shared_docs.replace_file(scratch, dest)
        assert dest.read_text(encoding="utf-8") == "hello"
        assert not shared_docs.path_exists(scratch)

    def test_make_dirs_and_exists(self, tmp_path):
        nested = tmp_path / "renditions" / "inner"
        shared_docs.make_dirs(nested)
        shared_docs.write_text(nested / "doc.md", "body\n")
        assert shared_docs.path_is_file(nested / "doc.md")

    def test_remove_file_missing_is_ok(self, tmp_path):
        shared_docs.remove_file(tmp_path / "absent.txt")


class TestWriteAtomically:
    """``{stem}.md`` is the parse's only output, and it is written through here.

    ``parse_document`` cannot be imported without Docling, so without these the write had no
    test that runs in CI.
    """

    def test_the_content_lands_at_the_target(self, tmp_path):
        target = tmp_path / "doc.md"
        shared_docs.write_atomically(target, "# Doc\n")
        assert target.read_text(encoding="utf-8") == "# Doc\n"

    def test_a_second_write_replaces_the_first(self, tmp_path):
        target = tmp_path / "doc.md"
        shared_docs.write_atomically(target, "old\n")
        shared_docs.write_atomically(target, "new\n")
        assert target.read_text(encoding="utf-8") == "new\n"

    def test_a_clean_write_leaves_no_scratch_behind(self, tmp_path):
        shared_docs.write_atomically(tmp_path / "doc.md", "# Doc\n")
        assert sorted(entry.name for entry in tmp_path.iterdir()) == ["doc.md"]

    def test_a_long_target_name_still_writes(self, tmp_path):
        # The name is the submitter's. A scratch built from it went over NAME_MAX, and the
        # document was then unparseable however often it was retried.
        target = tmp_path / ("x" * 250 + ".md")
        shared_docs.write_atomically(target, "# Doc\n")
        assert target.read_text(encoding="utf-8") == "# Doc\n"

    def test_a_failed_write_keeps_the_previous_file(self, tmp_path, monkeypatch):
        target = tmp_path / "doc.md"
        shared_docs.write_atomically(target, "good\n")

        def explode(path, text):
            raise OSError("no space left on device")

        monkeypatch.setattr(shared_docs, "write_text", explode)
        with pytest.raises(OSError, match="no space left"):
            shared_docs.write_atomically(target, "half a docu")
        assert target.read_text(encoding="utf-8") == "good\n"

    def test_a_failed_write_leaves_no_scratch_behind(self, tmp_path, monkeypatch):
        def write_then_fail(path, text):
            Path(path).write_text(text, encoding="utf-8")
            raise OSError("no space left on device")

        monkeypatch.setattr(shared_docs, "write_text", write_then_fail)
        with pytest.raises(OSError):
            shared_docs.write_atomically(tmp_path / "doc.md", "half a docu")
        assert list(tmp_path.iterdir()) == []

    def test_a_cleanup_failure_does_not_mask_the_real_one(self, tmp_path, monkeypatch):
        # remove_file re-raises anything but a missing file, so a read-only directory reported
        # EACCES while the parse had actually failed on a full disk.
        def explode(path, text):
            raise OSError("no space left on device")

        def cleanup_explodes(path, *, missing_ok=True):
            raise OSError("permission denied")

        monkeypatch.setattr(shared_docs, "write_text", explode)
        monkeypatch.setattr(shared_docs, "remove_file", cleanup_explodes)
        with pytest.raises(OSError, match="no space left"):
            shared_docs.write_atomically(tmp_path / "doc.md", "# Doc\n")


# Under neither the shared docs root nor the system temp directory, and never created: the
# guard refuses before anything is opened.
OUTSIDE_BOTH_ROOTS = "/etc/iap-docling-must-never-touch-this"


class TestIoHelpersRefuseAnythingOutsideBothRoots:
    """Each sink carries its own guard, and each one has to refuse something.

    Comparing a resolved path against ``os.path.splitdrive(resolved)[0] or os.sep`` is a
    comparison against ``/`` on POSIX, so every absolute path passed -- including
    ``/shared-docs/../../etc/passwd``, which ``realpath`` has already turned into
    ``/etc/passwd``. CodeQL reads the guard and stops reporting the sink, so the one tool that
    would have found a real gap goes quiet for as long as the guard stays untrue.
    """

    @pytest.mark.parametrize("attempt", [
        pytest.param(lambda path: shared_docs.write_text(path, "x"), id="write_text"),
        pytest.param(lambda path: shared_docs.write_atomically(path, "x"), id="write_atomically"),
        pytest.param(lambda path: shared_docs.replace_file(path, path), id="replace_file-source"),
        pytest.param(shared_docs.remove_file, id="remove_file"),
        pytest.param(shared_docs.make_dirs, id="make_dirs"),
        pytest.param(shared_docs.path_exists, id="path_exists"),
        pytest.param(shared_docs.path_is_file, id="path_is_file"),
    ])
    def test_a_path_under_neither_root(self, root, attempt):
        with pytest.raises(shared_docs.ParseRequestError, match="invalid path"):
            attempt(OUTSIDE_BOTH_ROOTS)

    def test_the_destination_of_a_replace_is_checked_too(self, root, tmp_path):
        scratch = tmp_path / "staged.md"
        scratch.write_text("body", encoding="utf-8")
        with pytest.raises(shared_docs.ParseRequestError, match="invalid path"):
            shared_docs.replace_file(scratch, OUTSIDE_BOTH_ROOTS)
        assert scratch.is_file(), "the source was moved before the destination was checked"

    def test_traversal_out_of_the_root_is_refused_after_realpath(self, root):
        # The shape the guard is meant to catch. Enough levels to reach "/", which realpath
        # clamps at, so this resolves to /etc/passwd whatever the temp directory is called.
        escape = os.path.join(str(root), *([".."] * (len(root.parts) + 1)), "etc", "passwd")
        assert os.path.realpath(escape) == "/etc/passwd"
        with pytest.raises(shared_docs.ParseRequestError, match="invalid path"):
            shared_docs.path_exists(escape)

    def test_the_roots_follow_the_configured_shared_docs(self, root):
        docs_root, scratch_root = shared_docs.writable_roots()
        assert docs_root == os.path.realpath(root)
        assert os.path.realpath(tempfile.gettempdir()) == scratch_root


class TestDerivedOutputsStayContained:
    def test_the_markdown_lands_under_the_root(self, root):
        # The daemon writes {stem}.md beside the source, so containing the
        # source is what contains the writes.
        (root / "sub").mkdir()
        (root / "sub" / "proto.pdf").write_bytes(b"%PDF")
        source = shared_docs.resolve_parse_path(str(root / "sub" / "proto.pdf"))
        assert source.with_suffix(".md").is_relative_to(root)


class TestRequestErrorType:
    def test_refusals_are_parse_request_errors(self, root):
        with pytest.raises(shared_docs.ParseRequestError):
            shared_docs.resolve_parse_path(str(root / "missing.pdf"))

    def test_it_is_still_a_value_error(self):
        assert issubclass(shared_docs.ParseRequestError, ValueError)


class TestPageCeiling:
    """A PDF far bigger than the pipeline is sized for is refused as a request error.

    One conversion holds the only parse slot, so an enormous document does not merely take
    long -- every other caller gets 503 until it finishes. The ceiling fails open on anything
    unreadable, because a broken PDF is the converter's business to report, not this check's.
    """

    def _pdf(self, tmp_path, pages):
        from pypdf import PdfWriter

        path = tmp_path / "big.pdf"
        writer = PdfWriter()
        for _ in range(pages):
            writer.add_blank_page(width=72, height=72)
        with open(path, "wb") as handle:
            writer.write(handle)
        return path

    def test_a_document_over_the_ceiling_is_refused(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "3")
        path = self._pdf(tmp_path, 5)
        with pytest.raises(shared_docs.ParseRequestError, match="5 pages"):
            shared_docs.refuse_oversized_pdf(path)

    def test_a_document_at_the_ceiling_is_accepted(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "3")
        shared_docs.refuse_oversized_pdf(self._pdf(tmp_path, 3))

    def test_a_zero_page_pdf_is_refused(self, tmp_path):
        from pypdf import PdfWriter

        path = tmp_path / "empty.pdf"
        with open(path, "wb") as handle:
            PdfWriter().write(handle)
        with pytest.raises(shared_docs.ParseRequestError, match="no pages"):
            shared_docs.refuse_oversized_pdf(path)

    def test_refuse_empty_pdf_rejects_zero(self):
        with pytest.raises(shared_docs.ParseRequestError, match="no pages"):
            shared_docs.refuse_empty_pdf(0)

    def test_refuse_empty_pdf_accepts_one_or_more(self):
        shared_docs.refuse_empty_pdf(1)
        shared_docs.refuse_empty_pdf(100)

    def test_zero_pages_are_refused_even_when_the_limit_is_off(self, monkeypatch, tmp_path):
        from pypdf import PdfWriter

        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "0")
        path = tmp_path / "empty.pdf"
        with open(path, "wb") as handle:
            PdfWriter().write(handle)
        with pytest.raises(shared_docs.ParseRequestError, match="no pages"):
            shared_docs.refuse_oversized_pdf(path)

    def test_the_limit_can_be_turned_off(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "0")
        assert shared_docs.get_max_input_pages() is None
        shared_docs.refuse_oversized_pdf(self._pdf(tmp_path, 5))

    def test_a_bad_limit_falls_back_to_the_default(self, monkeypatch):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "not-a-number")
        assert shared_docs.get_max_input_pages() == shared_docs.DEFAULT_MAX_INPUT_PAGES

    def test_an_unreadable_pdf_is_refused(self, monkeypatch, tmp_path):
        # Exempting it left the ceiling binding only on documents well-formed enough that
        # nobody had a reason to evade it: a corrupt xref walked straight past the page count.
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "1")
        broken = tmp_path / "broken.pdf"
        broken.write_bytes(b"%PDF-1.4 not really a pdf")
        with pytest.raises(shared_docs.ParseRequestError, match="could not be read"):
            shared_docs.refuse_oversized_pdf(broken)

    def test_a_pdf_that_vanished_is_left_to_the_converter(self, monkeypatch, tmp_path):
        # An I/O failure is not a statement about the document.
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "1")
        shared_docs.refuse_oversized_pdf(tmp_path / "absent.pdf")

    def test_a_docx_is_not_page_counted(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "1")
        docx = tmp_path / "doc.docx"
        docx.write_bytes(b"PK\x03\x04")
        shared_docs.refuse_oversized_pdf(docx)

    def test_resolve_parse_path_does_not_apply_it(self, monkeypatch, tmp_path):
        # Deliberately not: resolve_parse_path is the cheap jail check and runs before the
        # parse slot is held, so measuring the document there let every concurrent caller walk
        # a PDF's page tree at once. refuse_oversized_input does it inside the slot.
        monkeypatch.setenv("IAP_SHARED_DOCS", str(tmp_path))
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "2")
        path = self._pdf(tmp_path, 4)
        assert shared_docs.resolve_parse_path(str(path)) == path.resolve()

    def test_refuse_oversized_input_applies_it(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "2")
        with pytest.raises(shared_docs.ParseRequestError, match="page limit"):
            shared_docs.refuse_oversized_input(self._pdf(tmp_path, 4))


class TestRequestedLimits:
    """The platform sends its own limits with each parse; they only ever lower the daemon's."""

    def _pdf(self, tmp_path, pages):
        from pypdf import PdfWriter

        path = tmp_path / "big.pdf"
        writer = PdfWriter()
        for _ in range(pages):
            writer.add_blank_page(width=72, height=72)
        with open(path, "wb") as handle:
            writer.write(handle)
        return path

    def _docx(self, tmp_path, size):
        path = tmp_path / "big.docx"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", b"x" * size)
        return path

    def test_reads_the_limits_from_the_query(self):
        query = {"max_bytes": ["100"], "max_pages": ["5"], "max_expanded_bytes": ["2000"]}
        assert shared_docs.get_requested_limits(query) == shared_docs.RequestedLimits(100, 5, 2000)

    def test_a_limit_left_out_is_none(self):
        assert shared_docs.get_requested_limits({"max_pages": [""]}) == (
            shared_docs.NO_REQUESTED_LIMITS)

    @pytest.mark.parametrize("value", ["0", "-1", "ten", "1.5"])
    def test_a_limit_that_is_not_a_positive_integer_is_refused(self, value):
        with pytest.raises(shared_docs.ParseRequestError, match="max_bytes"):
            shared_docs.get_requested_limits({"max_bytes": [value]})

    def test_a_lower_requested_page_limit_applies(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "10")
        requested = shared_docs.RequestedLimits(max_pages=2)
        with pytest.raises(shared_docs.ParseRequestError, match="2-page limit.*document limits"):
            shared_docs.refuse_oversized_input(self._pdf(tmp_path, 3), requested)

    def test_a_higher_requested_page_limit_does_not_raise_the_daemons(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "2")
        requested = shared_docs.RequestedLimits(max_pages=10)
        expected = "2-page limit.*IAP_MAX_INPUT_PAGES"
        with pytest.raises(shared_docs.ParseRequestError, match=expected):
            shared_docs.refuse_oversized_input(self._pdf(tmp_path, 3), requested)

    def test_a_requested_limit_applies_when_the_daemons_is_off(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "0")
        requested = shared_docs.RequestedLimits(max_pages=2)
        with pytest.raises(shared_docs.ParseRequestError, match="2-page limit"):
            shared_docs.refuse_oversized_input(self._pdf(tmp_path, 3), requested)

    def test_a_lower_requested_byte_limit_applies(self, tmp_path):
        path = self._pdf(tmp_path, 1)
        requested = shared_docs.RequestedLimits(max_bytes=10)
        with pytest.raises(shared_docs.ParseRequestError, match="10-byte limit.*document limits"):
            shared_docs.refuse_oversized_input(path, requested)

    def test_a_lower_requested_expanded_limit_applies(self, tmp_path):
        requested = shared_docs.RequestedLimits(max_expanded_bytes=100)
        with pytest.raises(shared_docs.ParseRequestError, match="100-byte limit.*document limits"):
            shared_docs.refuse_oversized_input(self._docx(tmp_path, 1000), requested)

    def test_a_document_within_every_limit_passes(self, tmp_path):
        requested = shared_docs.RequestedLimits(
            max_bytes=10**6, max_pages=5, max_expanded_bytes=10**6)
        shared_docs.refuse_oversized_input(self._pdf(tmp_path, 3), requested)


class TestOpenPdfReader:
    """AES-encrypted PDFs with an empty user password must still be readable.

    That is the usual shape of a signed / permission-restricted PDF; without
    ``cryptography``, pypdf raises DependencyError when walking the page tree.
    """

    def _encrypted(self, tmp_path, password: str, name: str = "enc.pdf"):
        pytest.importorskip("cryptography")
        from pypdf import PdfWriter

        path = tmp_path / name
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.encrypt(password, algorithm="AES-256")
        with open(path, "wb") as handle:
            writer.write(handle)
        return path

    def test_empty_password_aes_is_readable(self, tmp_path):
        path = self._encrypted(tmp_path, "")
        with open(path, "rb") as handle:
            reader = shared_docs.open_pdf_reader(handle)
            assert len(reader.pages) == 1

    def test_a_real_password_is_a_request_error(self, tmp_path):
        path = self._encrypted(tmp_path, "secret")
        with open(path, "rb") as handle:
            with pytest.raises(shared_docs.ParseRequestError, match="encrypted"):
                shared_docs.open_pdf_reader(handle)

    def test_page_ceiling_counts_empty_password_aes(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "1")
        path = self._encrypted(tmp_path, "", name="locked.pdf")
        # One page, at the ceiling — must not fail open and skip the count.
        shared_docs.refuse_oversized_pdf(path)

    def test_page_ceiling_refuses_a_passworded_pdf(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "10")
        path = self._encrypted(tmp_path, "secret", name="locked.pdf")
        with pytest.raises(shared_docs.ParseRequestError, match="encrypted"):
            shared_docs.refuse_oversized_pdf(path)


class TestByteCeiling:
    """The page ceiling needs pages, so a .doc/.docx walked straight past it and could still
    render to an arbitrarily long PDF. Bytes are the one measure every accepted type has."""

    def _file(self, tmp_path, name, size):
        path = tmp_path / name
        path.write_bytes(b"x" * size)
        return path

    def _docx(self, tmp_path, name="ok.docx", body=b"<w:document/>"):
        """A real, minimal zip: the expansion ceiling reads the central directory."""
        path = tmp_path / name
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("word/document.xml", body)
        return path

    def test_a_document_over_the_ceiling_is_refused(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, "100")
        with pytest.raises(shared_docs.ParseRequestError, match="byte limit"):
            shared_docs.refuse_oversized_input(self._file(tmp_path, "big.docx", 500))

    def test_it_applies_to_every_accepted_type(self, monkeypatch, tmp_path):
        # The point of it: not PDFs only.
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, "100")
        for name in ("big.pdf", "big.docx", "big.doc"):
            with pytest.raises(shared_docs.ParseRequestError, match="byte limit"):
                shared_docs.refuse_oversized_input(self._file(tmp_path, name, 500))

    def test_at_the_ceiling_is_accepted(self, monkeypatch, tmp_path):
        document = self._docx(tmp_path)
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, str(document.stat().st_size))
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "0")
        shared_docs.refuse_oversized_input(document)

    def test_the_limit_can_be_turned_off(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, "0")
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "0")
        assert shared_docs.get_max_input_bytes() is None
        shared_docs.refuse_oversized_input(self._docx(tmp_path, "huge.docx", b"x" * 5000))

    def test_a_bad_limit_falls_back_and_says_so(self, monkeypatch, capsys):
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, "25MB")
        assert shared_docs.get_max_input_bytes() == shared_docs.DEFAULT_MAX_INPUT_BYTES
        assert shared_docs.BYTE_LIMIT_VARIABLE in capsys.readouterr().err

    def test_a_missing_file_is_left_to_the_converter(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.BYTE_LIMIT_VARIABLE, "1")
        shared_docs.refuse_oversized_input(tmp_path / "absent.pdf")


class TestExpansionCeiling:
    """A .docx is a zip, so the byte ceiling measures it compressed.

    Docling parses DOCX in the daemon's own process rather than a pool worker, so an archive
    that expands to gigabytes kills the daemon rather than a worker: no ``BrokenProcessPool``
    flags it, the container restarts, the caller retries, and the outage repeats.
    """

    def _docx(self, tmp_path, payload, name="bomb.docx"):
        path = tmp_path / name
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", payload)
        return path

    def test_a_document_that_expands_past_the_ceiling_is_refused(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.EXPANDED_LIMIT_VARIABLE, "1000")
        bomb = self._docx(tmp_path, b"\0" * 100_000)
        assert bomb.stat().st_size < 1000, "the compressed file is under the byte ceiling"
        with pytest.raises(shared_docs.ParseRequestError, match="expands to"):
            shared_docs.refuse_oversized_docx(bomb)

    def test_an_ordinary_document_is_accepted(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.EXPANDED_LIMIT_VARIABLE, "1000")
        shared_docs.refuse_oversized_docx(self._docx(tmp_path, b"<w:document/>"))

    def test_the_ceiling_can_be_turned_off(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.EXPANDED_LIMIT_VARIABLE, "0")
        shared_docs.refuse_oversized_docx(self._docx(tmp_path, b"\0" * 100_000))

    def test_refuse_oversized_input_applies_it(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.EXPANDED_LIMIT_VARIABLE, "1000")
        with pytest.raises(shared_docs.ParseRequestError, match="expands to"):
            shared_docs.refuse_oversized_input(self._docx(tmp_path, b"\0" * 100_000))

    def test_a_pdf_is_not_expansion_checked(self, monkeypatch, tmp_path):
        monkeypatch.setenv(shared_docs.EXPANDED_LIMIT_VARIABLE, "1")
        pdf = tmp_path / "report.pdf"
        pdf.write_bytes(b"%PDF")
        shared_docs.refuse_oversized_docx(pdf)

    def test_something_that_is_not_a_zip_is_refused(self, tmp_path):
        broken = tmp_path / "broken.docx"
        broken.write_bytes(b"PK not really")
        with pytest.raises(shared_docs.ParseRequestError, match="could not be read"):
            shared_docs.refuse_oversized_docx(broken)

    def test_a_document_that_vanished_is_left_to_the_converter(self, tmp_path):
        shared_docs.refuse_oversized_docx(tmp_path / "absent.docx")


# Any name will do: read_positive_number_from_env is shared by every numeric knob.
NUMERIC_SETTING = "IAP_TEST_NUMERIC_SETTING"


class TestNumbersFloatAcceptsButNobodyMeant:
    """``float()`` is not a total parser, and both of its surprises fail silently.

    Measured on 3.13: ``float("nan") > 0`` is False, so a nan switched the setting off without
    printing the warning this function exists to print; ``float("inf") > 0`` is True, so an inf
    was accepted as a ceiling nothing can reach.
    """

    @pytest.mark.parametrize("value", ["nan", "NaN", "inf", "-inf", "Infinity"])
    def test_a_non_finite_value_falls_back_and_says_so(self, monkeypatch, capsys, value):
        monkeypatch.setenv(NUMERIC_SETTING, value)
        parsed = shared_docs.read_positive_number_from_env(
            NUMERIC_SETTING, 600.0, float, "a number"
        )
        assert parsed == 600.0
        assert NUMERIC_SETTING in capsys.readouterr().err

    def test_a_finite_value_is_used(self, monkeypatch):
        monkeypatch.setenv(NUMERIC_SETTING, "12.5")
        assert 12.5 == shared_docs.read_positive_number_from_env(
            NUMERIC_SETTING, 600.0, float, "a number"
        )


class TestPageLimitDiagnostics:
    def test_a_non_integer_limit_is_reported(self, monkeypatch, capsys):
        # "150O" for "1500" silently became the default, so the operator had no way to know
        # their setting was ignored.
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "150O")
        assert shared_docs.get_max_input_pages() == shared_docs.DEFAULT_MAX_INPUT_PAGES
        assert shared_docs.PAGE_LIMIT_VARIABLE in capsys.readouterr().err

    def test_a_valid_limit_says_nothing(self, monkeypatch, capsys):
        monkeypatch.setenv(shared_docs.PAGE_LIMIT_VARIABLE, "42")
        assert shared_docs.get_max_input_pages() == 42
        assert capsys.readouterr().err == ""
