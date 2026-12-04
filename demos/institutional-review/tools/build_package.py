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

"""Builds each submission's package on a running instance. PRETOTYPE.

The package is the whole submission as one PDF: a table of contents, the application form as filled in, then
every attached document, with a bookmark for each part. It is attached to the submission as one more document,
under a `package` requirement this adds to the schema, so the review screen opens it in the PDF viewer with
everything a document has there: passages, notes, the marker pen.

    python3 demos/institutional-review/tools/build_package.py --url http://localhost:8083

Needs Python 3 with `requests` and `pypdf`, and the browser the seed renders PDFs with. `--force` builds the
packages again for submissions that already have one.
"""

import argparse
import datetime
import html
import io
import json
import pathlib
import sys
import tempfile
import uuid

from pypdf import PdfReader, PdfWriter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from seed import Instance, create, pdf_from_html  # noqa: E402

SCHEMA = "/Schemas/retrospectiveStudy/v1"
SCHEMA_FILE = (pathlib.Path(__file__).resolve().parents[1]
               / "src/main/resources/SLING-INF/content/Schemas/retrospectiveStudy.json")
PACKAGE = "package"
FORM_LABEL = "Application form"


def nodes(parent):
    return [(name, child) for name, child in parent.items() if isinstance(child, dict)]


def collect_questions(node, prefix, out):
    """Every question under a schema node, depth first, by its path relative to the schema version."""
    for name, child in nodes(node):
        if child.get("jcr:primaryType") == "sch:Question":
            options = {option["value"]: option.get("label", option["value"]) for _, option in nodes(child)
                       if option.get("jcr:primaryType") == "sch:AnswerOption"}
            out.append({"path": f"{prefix}/{name}", "text": child.get("text", name),
                        "dataType": child.get("dataType", "text"), "options": options})
        if child.get("jcr:primaryType") in ("sch:Question", "sch:Section"):
            collect_questions(child, f"{prefix}/{name}", out)


def load_requirements():
    """The schema's requirements in order: forms with their questions, and the documents by name."""
    version = json.loads(SCHEMA_FILE.read_text())["v1"]
    requirements = []
    for name, node in nodes(version):
        kind = node.get("jcr:primaryType")
        if kind == "sch:FormRequirement":
            questions = []
            collect_questions(node, name, questions)
            requirements.append({"name": name, "label": node.get("label", name), "questions": questions})
        elif kind == "sch:DocumentRequirement" and name != PACKAGE:
            requirements.append({"name": name, "label": node.get("label", name)})
    return requirements


def read_submission(admin, path):
    """A submission as the package needs it: its title and identifier, each answer's values by the question's
    path, and the latest file of each attached document, by its requirement's name."""
    node = admin.get(f"{path}.4.json")
    answers = {}
    documents = {}
    for name, child in nodes(node):
        kind = child.get("jcr:primaryType")
        if kind == "sub:Answer":
            question = child.get("question")
            question_path = question.get("@path", "") if isinstance(question, dict) else ""
            if question_path.startswith(f"{SCHEMA}/"):
                value = child.get("value")
                answers[question_path[len(SCHEMA) + 1:]] = value if isinstance(value, list) \
                    else [] if value is None else [value]
        elif kind == "sub:Document" and name != PACKAGE:
            fulfills = child.get("fulfills")
            requirement = fulfills.get("@path", "").rsplit("/", 1)[-1] if isinstance(fulfills, dict) else ""
            versions = [vname for vname, version in nodes(child)
                        if version.get("jcr:primaryType") == "sub:DocumentVersion"]
            if requirement and versions:
                documents[requirement] = f"{path}/{name}/{versions[-1]}/file/uploadedFile"
    return node.get("title", ""), node.get("identifier", ""), answers, documents


def format_values(question, values):
    if question["dataType"] == "boolean":
        return "Yes" if [str(one) for one in values][:1] == ["true"] else "No"
    labels = [question["options"].get(str(one), str(one)) for one in values]
    return "; ".join(labels) if labels else "Not answered"


def esc(value):
    return html.escape(str(value))


def form_pdf(title, identifier, requirements, answers, out):
    """The application form as filled in: each form part under its heading, with every answered question."""
    today = datetime.date.today().strftime("%B %-d, %Y")
    parts = [f"<h1>{esc(title)}</h1>",
             f"<p class='note'>{esc(identifier)} — submission package, assembled for review on {today}. "
             "PRETOTYPE: a snapshot of the submission as filed; the live submission remains the record.</p>"]
    for requirement in requirements:
        if "questions" not in requirement:
            continue
        answered = [(question, answers[question["path"]]) for question in requirement["questions"]
                    if question["path"] in answers]
        if not answered:
            continue
        parts.append(f"<h2>{esc(requirement['label'])}</h2>")
        for question, values in answered:
            parts.append(f"<p><b>{esc(question['text'])}</b><br>{esc(format_values(question, values))}</p>")
    pdf_from_html("".join(parts), "Submission package", out)


def toc_pdf(title, identifier, entries, out):
    rows = "".join(f"<tr><td>{esc(label)}</td><td>{page}</td></tr>" for label, page in entries)
    body = (f"<h1>Submission package</h1><p><b>{esc(title)}</b><br>{esc(identifier)}</p>"
            "<h2>Contents</h2><table><tr><th>Part</th><th>Page</th></tr>" + rows + "</table>"
            "<p class='note'>PRETOTYPE: generated from the submission; page numbers count from the cover.</p>")
    pdf_from_html(body, "Contents", out)


def build_package(admin, requirements, title, identifier, answers, documents, out_dir):
    """One PDF: the contents, the form, then each document in the schema's order, bookmarked."""
    form_path = out_dir / "form.pdf"
    form_pdf(title, identifier, requirements, answers, form_path)
    pieces = [(FORM_LABEL, PdfReader(str(form_path)))]
    for requirement in requirements:
        if requirement["name"] in documents:
            download = admin.session.get(f"{admin.url}{documents[requirement['name']]}")
            download.raise_for_status()
            pieces.append((requirement["label"], PdfReader(io.BytesIO(download.content))))
    # The contents list the page each part starts on, counting itself, so it is drawn once to know its own
    # length and again if that changed it
    toc_path = out_dir / "toc.pdf"
    toc_pages = 1
    while True:
        start = toc_pages + 1
        entries = []
        for label, reader in pieces:
            entries.append((label, start))
            start += len(reader.pages)
        toc_pdf(title, identifier, entries, toc_path)
        drawn = len(PdfReader(str(toc_path)).pages)
        if drawn == toc_pages:
            break
        toc_pages = drawn
    writer = PdfWriter()
    writer.append(str(toc_path))
    for (label, reader), (_, page) in zip(pieces, entries):
        writer.append(reader)
        writer.add_outline_item(title=label, page_number=page - 1)
    packaged = io.BytesIO()
    writer.write(packaged)
    return packaged.getvalue()


def ensure_requirement(admin):
    """The schema's `package` requirement, made the first time: an optional document everyone's review reads,
    so the form offers nothing new to fill, and every reviewer's contents list the package once a submission
    has one."""
    found = admin.session.get(f"{admin.url}{SCHEMA}/{PACKAGE}.json")
    if found.status_code != 200:
        create(admin, f"{SCHEMA}/{PACKAGE}", {
            "jcr:primaryType": "sch:DocumentRequirement",
            "label": "Submission package",
            "description": "The whole submission as one PDF: the form as filled in, then every document. "
                           "Generated for review.",
            "required": "false", "required@TypeHint": "Boolean",
            "audience": "everyone",
            "acceptedFileTypes": ["application/pdf"], "acceptedFileTypes@TypeHint": "String[]",
        })
        found = admin.session.get(f"{admin.url}{SCHEMA}/{PACKAGE}.json")
        found.raise_for_status()
    return found.json()["jcr:uuid"]


def attach(admin, path, requirement_uuid, package):
    create(admin, f"{path}/{PACKAGE}", {"jcr:primaryType": "sub:Document", "title": "Submission package",
                                        "fulfills": requirement_uuid, "fulfills@TypeHint": "Reference"})
    version = str(uuid.uuid4())
    create(admin, f"{path}/{PACKAGE}/{version}", {"jcr:primaryType": "sub:DocumentVersion"})
    create(admin, f"{path}/{PACKAGE}/{version}/file", {"jcr:primaryType": "sub:File"})
    admin.post(f"{path}/{PACKAGE}/{version}/file",
               files={"uploadedFile": ("Submission package.pdf", package, "application/pdf")})


def submissions(admin):
    def walk(path, depth):
        for name, child in admin.get(f"{path}.1.json").items():
            if isinstance(child, dict):
                if child.get("jcr:primaryType") == "sub:Submission":
                    yield f"{path}/{name}"
                elif depth < 3:
                    yield from walk(f"{path}/{name}", depth + 1)
    yield from walk("/Submissions", 0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8083")
    parser.add_argument("--only", nargs="*", help="identifiers to build, as IA-00003")
    parser.add_argument("--force", action="store_true", help="build again where a package is already attached")
    args = parser.parse_args()
    admin = Instance(args.url, "admin")
    requirements = load_requirements()
    requirement_uuid = ensure_requirement(admin)
    for path in submissions(admin):
        title, identifier, answers, documents = read_submission(admin, path)
        if not identifier:
            # A draft is still the team's alone, and has no review to read a package in
            continue
        if args.only and identifier not in args.only:
            continue
        if admin.session.get(f"{admin.url}{path}/{PACKAGE}.json").status_code == 200:
            if not args.force:
                print(identifier, "already packaged")
                continue
            admin.delete(f"{path}/{PACKAGE}")
        with tempfile.TemporaryDirectory() as scratch:
            package = build_package(admin, requirements, title, identifier, answers, documents,
                                    pathlib.Path(scratch))
        attach(admin, path, requirement_uuid, package)
        print(identifier, f"packaged: {len(package)} bytes, {len(answers)} answers, {len(documents)} documents")
    return 0


if __name__ == "__main__":
    sys.exit(main())
