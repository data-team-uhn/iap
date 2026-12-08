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

"""Files the pretotype's studies on a running instance. PRETOTYPE.

What a study team does goes through the real workflow, as `researcher`: creating the submission, answering,
attaching documents, sending it. What the platform has no way to make yet (the AI's extractions and pre-review,
open reviews, the review clock running for days) is written as admin, with the Sling POST servlet.

    python3 demos/institutional-review/tools/seed.py --url http://localhost:8083

Needs Python 3 with `requests`. `--clear` deletes every submission and every notification first, to start over.
"""

import argparse
import datetime
import difflib
import html
import json
import pathlib
import re
import subprocess
import sys
import tempfile

import requests

from standard_questions import SCHEMA as SCHEMA_PATH, citation_of, match, upload_policies

SCHEMA = "/Schemas/retrospectiveStudy/v1"
ASSISTANT = "iap-assistant"
CHROME = pathlib.Path.home() / ".cache/ms-playwright/chromium-1248/chrome-linux64/chrome"

# The REB's issues on the study it sent back for changes, written as its reviewer would
SENT_BACK = {
    "NCT06821139": [
        {"text": "The form says the data arrives anonymized with no key, but the protocol links the anesthesia "
                 "records to the discharge abstracts on name, date of birth, MRN and PHN, and the PI keeps the "
                 "linking file. That is coded data with the key in the team. Please correct the identifiability "
                 "answers and request a waiver of consent with its justification.",
         "severity": "major", "kind": "conflict",
         "subjects": ["identifiability/arrival", "identifiability/keyHolder", "consent/sought"]},
        {"text": "Consent is marked not applicable on the strength of TCPS 2 Article 3.7A. That article does not "
                 "apply to secondary use of identifiable information; Article 5.5A does.",
         "severity": "medium", "kind": "conflict", "subjects": ["consent/sought"]},
        {"text": "Please say who receives the linked dataset, where it is analyzed, and when the linking file is "
                 "destroyed.", "severity": "minor", "kind": "gap",
         "subjects": ["handling/storage/location", "handling/storage/retention"]},
    ],
}

# The study the REB sent back and its team answered: the REB's issues, then the answers the team changed and the
# protocol they revised, version 2 kept with the seed. The team left the harm of a breach as it was.
# What a study team asked a reviewer group while the study was back with it: (group, question, text)
TEAM_QUESTIONS = {
    "NCT06821139": [("reb-reviewers", "identifiability/keyHolder",
                     "Does the linking file count as kept by the team if it sits on the hospital's secure drive, "
                     "which only the PI can open?")],
}

# PRETOTYPE: how the study team and its reviewers talked while the study was back with the team, in order, each step
# through the real workflow, by who, what, about which point (by index) or "asked" for the team's own question, and
# how many days after the study was sent back; the last undated, as just now, to stay unread
# - ask: the team asks about a point, which goes at once
# - answer: a reviewer answers the team on a point or its question, at once, as answering the team
# - remark: a reviewer to the other reviewers, on a point
# - draft: the team's answer to a point, held until it sends its answers
CONVERSATIONS = {
    "NCT06821139": [
        ("researcher", "ask", 0, "When you say coded data, does that still hold if the PI destroys the linking file "
                                 "once the two datasets are joined, before any analysis?", 1.0),
        ("reb-reviewer", "answer", 0, "It stays coded until the key is destroyed. If you destroy the linking file "
                                      "right after the linkage, say when in the protocol, and the analysis dataset is "
                                      "de-identified from then on.", 1.3),
        ("reb-reviewer-2", "remark", 0, "If they destroy the key right after linkage, the waiver case gets much simpler. "
                                        "Worth saying in the letter?", 1.4),
        ("reb-reviewer", "remark", 0, "Agreed. I told them as much in my answer, and I'll check the protocol says when.",
         1.5),
        ("researcher", "ask", 1, "Is Article 5.5A the only basis you need for the waiver, or do you also expect a "
                                 "privacy impact assessment?", 1.6),
        ("reb-reviewer", "answer", 1, "Article 5.5A is the basis for the waiver, so argue each of its conditions. A "
                                      "privacy impact assessment isn't needed for a chart review that stays on "
                                      "hospital systems.", 2.0),
        ("reb-reviewer", "answer", "asked", "It does. The PI being the only one who can open it is what makes it kept "
                                            "by the team. Please say so in the key holder answer.", 2.1),
        ("researcher", "ask", "asked", "Thank you. Can the study coordinator have access too? She runs the linkage.",
         2.5),
        ("reb-reviewer", "answer", "asked", "Yes, if she is on the delegation log. Name her in the form, with what she "
                                            "does with the file.", 2.7),
        ("researcher", "draft", 1, "We now request a waiver of consent under TCPS 2 Article 5.5A, and argue each of its "
                                   "conditions in section 5 of the protocol.", 3.0),
        ("researcher", "ask", 0, "Would a destruction date in the protocol be enough, or do you also need a log of when "
                                 "the file was destroyed?", None),
    ],
}

RESUBMITTED = {
    "NCT07351084": {
        # What the study team answered each point with, in order, as it sent the study back
        "responses": [
            "We corrected the identifiability answers: the data is directly identifying while we confirm eligibility "
            "in Epic. We now request a waiver of consent, and argue each condition in section 5 of the revised "
            "protocol.",
            "We ticked reproductive care, and raised the harm a breach could do to serious, with our reasons in the "
            "form.",
            "Any count under 6 will be suppressed in what we report, as section 9 of the revised protocol now says.",
        ],
        # What a reviewer said of the team's answers among the reviewers, on the point it is about, by index
        "remarks": [(0, "reb-reviewer-2", "The waiver argument leans on coordinator time alone. I would want a real "
                                          "impracticability case before we accept it.")],
        "issues": [
            {"text": "The form says the data arrives anonymized and that consent does not apply, but the team finds "
                     "each patient by MRN in Epic to confirm eligibility and extract the data. That is directly "
                     "identifying data in the team's hands. Please correct the identifiability answers and request "
                     "a waiver of consent, arguing each condition.",
             "severity": "major", "kind": "conflict",
             "subjects": ["identifiability/arrival", "consent/sought"],
             "quote": "Informed consent process and timing of obtaining of consent: N/A", "page": 6},
            {"text": "Contraception and gynaecological procedures are reproductive care, which the sensitive "
                     "categories answer leaves out. Please tick it, and reconsider the harm a breach could do.",
             "severity": "medium", "kind": "gap",
             "subjects": ["sensitivity/categories", "handling/storage/breachHarm"]},
            {"text": "For a rare complication at a single site, aggregate reporting needs a small-cell rule. Please "
                     "state the count below which results are suppressed.",
             "severity": "minor", "kind": "gap", "subjects": ["handling/results/reporting"],
             "quote": "All data will be presented in aggregate without identifying information.", "page": 7},
        ],
        "answers": {
            "identifiability/arrival": "direct",
            "identifiability/fields": "Age at removal, BMI, gravidity and parity, comorbidities, IUD type and "
                                      "duration of use, reason for removal, imaging findings, number of removal "
                                      "attempts. Exact insertion, removal and hysteroscopy dates are turned into "
                                      "the duration of use and the removal-to-hysteroscopy interval at "
                                      "extraction; only the year is kept.",
            "consent/sought": "waiver",
            "consent/waiver/whyIdentifiable": "Eligibility can only be confirmed by reading each chart in Epic, "
                                              "found by MRN from the procedure codes. The MRN is deleted from "
                                              "REDCap once a record is abstracted.",
            "consent/waiver/welfare": "no",
            "consent/waiver/impracticable": ["lost", "cohortSize"],
            "sensitivity/categories": ["reproductive"],
        },
        "protocol": "NCT07351084_Prot_SAP_001.pdf",
    },
}

# What reviewers already wrote on studies they started on, as comments: private ones, to themselves, and the
# conversations they used to have by email, with all the reviewers or with their own group. (author, text, replies)
ACTIVITY = {
    "NCT04088747": {
        "notes": {"reb-reviewer": ["Waiting on Digital about the classifier before I write anything up."]},
        "discussion": [("reb-reviewer", "Priya, the form says no AI, but the whole study is an elastic-net classifier "
                        "trained on the ultrasound images. Does Digital need to see it?",
                        [("digital-reviewer", "Yes, that is model development on imaging. I have flagged it and will "
                          "ask them for the AI Hub intake.")])],
    },
    "NCT07570901": {
        "discussion": [("reb-reviewer-2", "The overlap answer mentions a combined paper with the Jena group. If any "
                        "record-level data goes to Germany this needs a DSA and Privacy. Has anyone asked the team?",
                        [])],
        "group": [("reb-reviewer-2", "Before I write the letter: do we still accept a waiver of consent when the "
                   "linked cohort includes paediatric records? I would like the Chair's view.", [])],
    },
    "NCT06821139": {
        "notes": {"reb-reviewer": ["Sent back for the linkage and waiver. Check how the PHN is handled when it "
                                   "comes back."]},
    },
    "NCT05018104": {
        "notes": {"reb-reviewer": ["The waiver rests on coordinator time only. Ask for a real impracticability "
                                   "argument."]},
    },
    "NCT07430618": {
        "discussion": [("digital-reviewer", "Key to Health's backend runs in their own cloud. I need the hosting "
                        "region before Digital can sign off.",
                        [("reb-reviewer-2", "They are also evaluating their own product, and no conflict is declared. "
                          "I will raise it on our side.")])],
    },
}

# What reviewers raised in their open reviews and have not sent yet, under one of their risks, by approval and topic:
# required changes, with a severity, suggestions and questions, the last as consulting groups mostly ask.
# (reviewer, approval/topic, nature, severity, text)
ISSUES = {
    "NCT05018104": [
        ("reb-reviewer", "reb/waiver", "question", None,
         "The waiver rests on coordinator time alone. How many patients would need contacting, and how many of them "
         "could still be reached?"),
        ("reb-reviewer", "reb/safeguards", "required-change", "medium",
         "The retention period is not stated. Please give it, and say how the data is destroyed at the end."),
        ("reb-reviewer", "reb/rigour", "suggestion", None,
         "Consider reporting the model's calibration as well as its discrimination."),
        ("rqi-reviewer", "rqi/gcp", "question", None,
         "Please confirm that the principal investigator's TCPS 2 training is current, with its completion date."),
    ],
    "NCT07430618": [
        ("digital-reviewer", "digitalReview/externalSoftware", "required-change", "major",
         "The program's backend runs in Key to Health's own cloud. Please name the hosting region and confirm that a "
         "data sharing agreement covers it."),
        ("digital-reviewer", "digitalReview/data", "question", None,
         "Do participants' breath recordings leave the device, and if so, in what form?"),
        ("rqi-reviewer", "rqi/gcp", "question", None,
         "The co-investigators' GCP training isn't listed. Who on the team has completed it?"),
    ],
    "NCT04088747": [
        ("rqi-reviewer", "rqi/gcp", "question", None,
         "Please confirm that the principal investigator's TCPS 2 training is current, with its completion date."),
    ],
}

# How long ago each study was sent, in days, and anything else about where it stands. The order of the queue
# (by deadline) follows from these.
STAGES = {
    "NCT07570901": {"age": 9},
    "NCT05188001": {"age": 6},
    "NCT07430618": {"age": 3, "fastTrack": True},
    "NCT07351084": {"age": 12},
    "NCT04120324": {"age": 2},
    "NCT06821139": {"age": 11, "paused": 4},
    "NCT04088747": {"age": 17},
    "NCT05018104": {"age": 14},
    "NCT05150548": {"age": 8},
    "NCT07162909": {"age": 5},
    "NCT05735561": {"age": 1, "fastTrack": True},
    "NCT06239441": {"age": 13},
    "NCT06638242": {"age": 7},
    "NCT06561217": {"age": 4},
}


class Instance:
    def __init__(self, url, user):
        self.url = url.rstrip("/")
        self.session = requests.Session()
        response = self.session.post(f"{self.url}/j_security_check",
                                     data={"j_username": user, "j_password": user, "j_validate": "true"})
        response.raise_for_status()

    def get(self, path):
        response = self.session.get(f"{self.url}{path}")
        response.raise_for_status()
        return response.json()

    def post(self, path, data=None, files=None, expect=(200, 201, 302)):
        response = self.session.post(f"{self.url}{path}", data=data, files=files, allow_redirects=False)
        if response.status_code not in expect:
            raise RuntimeError(f"POST {path}: {response.status_code} {response.text[:500]}")
        return response

    def delete(self, path):
        self.session.delete(f"{self.url}{path}", params={"permanent": "true"})


def form(fields):
    """Sling POST fields, as a list of pairs so that repeated names make multi-valued properties."""
    pairs = []
    for name, value in fields.items():
        for one in value if isinstance(value, list) else [value]:
            pairs.append((name, one))
    return pairs


def iso(when):
    return when.isoformat(timespec="milliseconds")


def dated(when):
    """When something the seed writes for a study's past happened, which the review screen reads before the date
    the repository gives it as it is written. PRETOTYPE."""
    return {"dated": iso(when), "dated@TypeHint": "Date"} if when else {}


def sent_at(setting, now):
    """When a study was sent for review, as its stage says."""
    return now - datetime.timedelta(days=setting["age"], hours=3)


def rounds(setting, now):
    """When a study's AI pre-review was read, before the team sent it, and, for one sent back, when the REB sent it back and when its team
    answered: days apart, so the versions it went through are told apart by their day."""
    sent = sent_at(setting, now)
    sent_back = now - datetime.timedelta(days=setting["paused"]) if setting.get("paused") \
        else sent + datetime.timedelta(days=max(1, setting["age"] // 4))
    answered = min(sent + datetime.timedelta(days=max(2, setting["age"] * 3 // 5)), now - datetime.timedelta(days=1))
    return {"read": sent - datetime.timedelta(hours=2), "sent_back": sent_back, "answered": answered}


def pdf_from_html(body, title, out):
    page = f"""<!doctype html><html><head><meta charset="utf-8"><title>{html.escape(title)}</title><style>
      body {{ font: 11pt/1.4 "Liberation Sans", Arial, sans-serif; margin: 2cm; color: #111; }}
      h1 {{ font-size: 16pt; }} h2 {{ font-size: 12pt; margin: 1.2em 0 0.3em; }} table {{ border-collapse: collapse; width: 100%; }}
      th, td {{ border: 1px solid #999; padding: 4pt 6pt; text-align: left; vertical-align: top; }}
      th {{ background: #eee; }} .note {{ color: #555; font-size: 9pt; margin-top: 1.5em; }}
    </style></head><body>{body}</body></html>"""
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as source:
        source.write(page)
    subprocess.run([str(CHROME), "--headless", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={out}", source.name], check=True, capture_output=True)


def variable_list_pdf(study, out):
    rows = "".join(
        f"<tr><td>{html.escape(v['field'])}</td><td>{html.escape(v.get('source', ''))}</td>"
        f"<td>{'Yes' if v.get('identifying') else 'No'}</td><td>{html.escape(v.get('why', ''))}</td></tr>"
        for v in study["variableList"])
    body = (f"<h1>Variable list</h1><p><b>{html.escape(study['title'])}</b><br>"
            f"Principal investigator: {html.escape(study['answers'].get('study/pi', ''))}</p>"
            "<table><tr><th>Field</th><th>Source</th><th>Identifying</th><th>Why it is needed</th></tr>"
            f"{rows}</table>")
    pdf_from_html(body, "Variable list", out)


def consent_form_pdf(study, out):
    """A placeholder for the consent form a study relying on prior consent names, when its own is not public."""
    answers = study["answers"]
    original = answers.get("consent/priorConsentCapcr", "the original study")
    sections = [
        ("Why you are being asked", "You are being asked to take part in a research study at University Health "
         "Network because you receive care in this clinic. Taking part is voluntary."),
        ("What happens if you take part", "The study team records information from your health record and from the "
         "tests you have as part of your usual care. No extra visits are needed."),
        ("Future use of your information", "With your permission, your information may be kept and used in future "
         "research about your condition, once a Research Ethics Board approves that research. Information that "
         "names you directly is removed or replaced with a study code before it is shared."),
        ("Confidentiality", "Your information is stored on secure University Health Network systems. Only the "
         "study team and those who oversee research may see it."),
        ("Your choice", "You may say no, or change your mind at any time, without any effect on your care."),
    ]
    body = (f"<h1>Participant information and consent form</h1><p>Study: <b>{html.escape(original)}</b><br>"
            f"Principal investigator: {html.escape(answers.get('study/pi', ''))}</p>"
            "<p class=\"note\">Placeholder written for the demonstration. It is not the study's real consent form.</p>"
            + "".join(f"<h2>{html.escape(title)}</h2><p>{html.escape(text)}</p>" for title, text in sections)
            + "<h2>Consent</h2><p>I have read this form, my questions were answered, and I agree to take part. "
            "I agree that my information may be used in future research approved by a Research Ethics Board.</p>"
            "<table><tr><th>Participant's name</th><th>Signature</th><th>Date</th></tr>"
            "<tr><td>&nbsp;</td><td></td><td></td></tr></table>")
    pdf_from_html(body, "Consent form", out)


def consent_file(content, study):
    """The study's own consent form where it is public, beside its protocol; a placeholder made once otherwise."""
    public = sorted((content / "protocols" / study["nct"]).glob("*ICF*.pdf"))
    if public:
        return public[0]
    placeholder = content / "consent" / f"{study['nct']}.pdf"
    if not placeholder.exists():
        placeholder.parent.mkdir(exist_ok=True)
        consent_form_pdf(study, placeholder)
    return placeholder


def protocol_file(content, nct):
    files = sorted((content / "protocols" / nct).glob("*Prot*.pdf"))
    return files[0]


def answer_payload(answers):
    payload = []
    for path, value in answers.items():
        values = value if isinstance(value, list) else [value]
        for one in values:
            payload.append((path, str(one).lower() if isinstance(one, bool) else str(one)))
    return payload


def file_study(researcher, admin, content, study):
    created = researcher.post("/Submissions.json", {"title": study["title"], "schemaVersion": SCHEMA}).json()
    path = created["path"]
    researcher.post(f"{path}.save.json", answer_payload(study["answers"]))
    with open(protocol_file(content, study["nct"]), "rb") as protocol:
        researcher.post(f"{path}.attachDocument.json", {"requirement": "protocol"},
                        files={"file": (f"{study['nct']} protocol.pdf", protocol, "application/pdf")})
    # Made once and kept with the seed, so seeding needs no browser; made afresh only when missing
    variables = content / "variables" / f"{study['nct']}.pdf"
    if not variables.exists():
        variable_list_pdf(study, variables)
    with open(variables, "rb") as listing:
        researcher.post(f"{path}.attachDocument.json", {"requirement": "variables"},
                        files={"file": ("Variable list.pdf", listing, "application/pdf")})
    if study["answers"].get("consent/priorConsent"):
        with open(consent_file(content, study), "rb") as consent:
            researcher.post(f"{path}.attachDocument.json", {"requirement": "priorConsentForm"},
                            files={"file": (f"{study['nct']} consent form.pdf", consent, "application/pdf")})
    return path


def open_task(admin, path, element):
    """The open task of an element, by path; one reached again is named after it with a number, as rebTask2."""
    instances = admin.get(f"{path}/wf:instances.2.json")
    for name, instance in instances.items():
        for task_name, task in (instance.items() if isinstance(instance, dict) else []):
            if re.fullmatch(rf"{element}\d*", task_name) and isinstance(task, dict) \
                    and task.get("jcr:primaryType") == "wf:TaskInstance" and task.get("status") in ("created", "active"):
                return f"{path}/wf:instances/{name}/{task_name}"
    raise RuntimeError(f"No open {element} task on {path}")


def send(researcher, admin, path):
    researcher.post(open_task(admin, path, "fillIn") + ".json", {})


def uuid(admin, path):
    return admin.get(f"{path}.json")["jcr:uuid"]


def children(admin, path, resource_type):
    return {name: node for name, node in admin.get(f"{path}.1.json").items()
            if isinstance(node, dict) and node.get("sling:resourceType") == resource_type}


def create(admin, path, fields):
    admin.post(path, form(fields))


def schema_parts(admin):
    """Paths, relative to the schema version, of its questions, requirements and topics, to their UUIDs."""
    out = {}

    def walk(node, prefix):
        for name, child in node.items():
            if not isinstance(child, dict):
                continue
            here = f"{prefix}/{name}" if prefix else name
            if "jcr:uuid" in child:
                out[here] = child["jcr:uuid"]
            walk(child, here)
    walk(admin.get(f"{SCHEMA}.infinity.json"), "")
    return out


def ref(value):
    """A reference as the serialization gives it, a UUID, a path or the node it points at, as a schema part."""
    if isinstance(value, dict):
        value = value.get("@path", "")
    return value[len(SCHEMA) + 1:] if isinstance(value, str) and value.startswith(SCHEMA + "/") else value


def submission_parts(admin, path, schema):
    by_uuid = {uuid: part for part, uuid in schema.items()}
    by_uuid.update({part: part for part in schema})
    answers = {by_uuid.get(ref(node["question"])): (f"{path}/{name}", node["jcr:uuid"])
               for name, node in children(admin, path, "sub/Answer").items()}
    documents = {}
    for name, node in children(admin, path, "sub/Document").items():
        versions = children(admin, f"{path}/{name}", "sub/DocumentVersion")
        if versions:
            latest = sorted(versions.items(), key=lambda kv: kv[1]["jcr:created"])[-1][1]
            documents[by_uuid.get(ref(node["fulfills"]))] = (node["jcr:uuid"], latest["jcr:uuid"])
    return answers, documents


def context_fields(source, quote, page):
    fields = {"jcr:primaryType": "sub:Context", "source": source, "source@TypeHint": "WeakReference",
              "quote": quote}
    if page:
        fields.update({"page": str(page), "page@TypeHint": "Long"})
    return fields


def as_text(value):
    values = value if isinstance(value, list) else [value]
    return "; ".join(str(v).lower() if isinstance(v, bool) else str(v) for v in values)


# How far the submitter's answer is from what the AI read, as the platform records once they keep or change it: the
# characters changed, and those as a percentage
def distance(given, extracted):
    a, b = as_text(given).strip().lower(), as_text(extracted).strip().lower()
    if a == b:
        return 0, 0.0
    ratio = difflib.SequenceMatcher(None, a, b).ratio()
    return round(max(len(a), len(b)) * (1 - ratio)), round((1 - ratio) * 100, 1)


def add_extractions(admin, study, answers, documents, when=None):
    protocol = documents["protocol"][1]
    for index, extraction in enumerate(study.get("extractions", [])):
        answer = answers.get(extraction["question"])
        if not answer:
            continue
        node = f"{answer[0]}/extraction{index}"
        edits, percentage = distance(study["answers"].get(extraction["question"], ""), extraction["extractedAnswer"])
        create(admin, node, {
            "editDistance": str(edits), "editDistance@TypeHint": "Long",
            "percentageDistance": str(percentage), "percentageDistance@TypeHint": "Double",
            "jcr:primaryType": "sub:Extraction", "sources": protocol, "sources@TypeHint": "Reference[]",
            "extractedAnswer": as_text(extraction["extractedAnswer"]), "reasoning": extraction["reasoning"],
            "confidence": str(extraction["confidence"]), "confidence@TypeHint": "Double", **dated(when)})
        create(admin, f"{node}/context", context_fields(protocol, extraction["quote"], extraction["page"]))


def add_comment(admin, node, comment, author, answers, documents, tags=None, when=None, extra=None):
    subjects = [answers[s][1] if s in answers else documents[s][0]
                for s in comment.get("subjects", []) if s in answers or s in documents]
    fields = {"jcr:primaryType": "sub:Comment", "text": comment["text"], "author": author,
              "kind": comment.get("kind", ""), "tags": tags or [comment["severity"]], "tags@TypeHint": "String[]",
              **dated(when)}
    if comment.get("suggestion"):
        fields["suggestion"] = comment["suggestion"]
    fields.update(extra or {})
    if subjects:
        fields.update({"subjects": subjects, "subjects@TypeHint": "WeakReference[]"})
    create(admin, node, fields)
    if comment.get("quote") and "protocol" in documents:
        create(admin, f"{node}/context", context_fields(documents["protocol"][1], comment["quote"], comment.get("page")))


def add_screening(admin, path, study, schema, answers, documents, when=None, fixed=()):
    """The AI pre-review, without the comments named in `fixed` by how they start, which the team fixed before the
    AI read the submission again. A comment keeps its number either way."""
    screening = study["screening"]
    node = f"{path}/screening"
    create(admin, node, {"jcr:primaryType": "sub:Screening", "summary": screening["summary"]})
    for assessment in screening["assessments"]:
        topic = schema[f"{assessment['approval']}/{assessment['topic']}"]
        here = f"{node}/{assessment['approval']}-{assessment['topic']}"
        create(admin, here, {"jcr:primaryType": "sub:Assessment", "topic": topic, "topic@TypeHint": "Reference",
                             "summary": assessment["summary"]})
        for index, comment in enumerate(assessment["comments"]):
            if not any(comment["text"].startswith(start) for start in fixed):
                # PRETOTYPE: the REB's standard question it raised, if any, and the policy that question rests on
                standard = match(assessment["topic"], comment["text"]) if assessment["approval"] == "reb" else None
                extra = {"standard": f"{SCHEMA_PATH}/reb/{assessment['topic']}/{standard}",
                         "citation": citation_of(assessment["topic"], standard)} if standard else None
                add_comment(admin, f"{here}/comment{index}", comment, ASSISTANT, answers, documents, when=when,
                            extra=extra)


# PRETOTYPE: what each study team did with the AI pre-review before sending, finding by finding, named by its risk and
# how its text starts: changed the answers it is about, so that the AI's second read no longer finds it, or said why
# they leave it as it is. The others they left.
TEAM_ANSWERS = {
    "NCT05018104": [
        {"risk": "reb/reporting", "starts": "Cohort characteristics",
         "change": {"handling/results/reporting": "suppressed", "handling/results/threshold": 5}},
        {"risk": "reb/identifiability", "starts": "The operation is exported",
         "response": "The database lead screens the operation text before export, and only the surgery group leaves "
                     "REDCap in the analysis dataset. The free text never leaves the hospital."},
    ],
    "NCT07430618": [
        {"risk": "reb/classification", "starts": "The original purpose",
         "change": {"classification/sources/originalPurpose": "administration"}},
        {"risk": "reb/rigour", "starts": "As written, the formula",
         "response": "Weight change is follow-up minus baseline over baseline, so a loss comes out negative in the "
                     "analysis. The results will report loss as a positive percentage, and the next protocol version "
                     "will say so."},
        {"risk": "reb/equity", "starts": "Paying users",
         "response": "Agreed. Table 1 gives age and sex, and the discussion presents the cohort as self-selected paying "
                     "users of a commercial program."},
    ],
}

# PRETOTYPE: studies the REB approves, with how many days its approval holds: one for a year, one for a short time, so
# the dashboard shows an approval nearing its end
APPROVED = {"NCT05735561": 365, "NCT05150548": 45}
# The documents the REB approves, as the schema says
REB_APPROVES = {"protocol": "Study protocol", "priorConsentForm": "Original consent form"}

# PRETOTYPE: studies also filed as a draft the AI has read, not sent, for the study team's side of the AI pre-review
DRAFTS = ["NCT06561217"]

def fix_for_ai(researcher, path, plan):
    """The answers the study team changed after the AI's first read, through the real workflow. Returns how the
    findings they fixed start, for the second read to leave out."""
    for one in plan:
        if "change" in one:
            researcher.post(f"{path}.save.json", answer_payload(one["change"]))
    return [one["starts"] for one in plan if "change" in one]


def respond_to_ai(researcher, path, study, plan):
    """The study team's responses to the findings they leave as they are, through the real workflow."""
    for one in plan:
        if "response" not in one:
            continue
        approval, topic = one["risk"].split("/")
        assessment = next(a for a in study["screening"]["assessments"]
                          if a["approval"] == approval and a["topic"] == topic)
        index = next(i for i, c in enumerate(assessment["comments"]) if c["text"].startswith(one["starts"]))
        researcher.post(f"{path}.aiResponse.json",
                        {"comment": f"{path}/screening/{approval}-{topic}/comment{index}", "text": one["response"]})


def to_chair(url, admin, path, recommends):
    """The REB coordinator's review sent to the Chair, who alone decides it, recommending changes or approval."""
    Instance(url, "reb-reviewer").post(open_task(admin, path, "rebTask") + ".json",
                                       {"outcome": "chair-review", "recommends": recommends})


def approve_by_reb(url, admin, path, study, documents, days, now):
    """The REB's approval, through the real workflow: its coordinator recommends it, and the Chair approves, with the
    decision letter, the documents it approves, each in its latest version, and until when, which the workflow
    records on them and on the submission."""
    until = (now + datetime.timedelta(days=days)).date()
    approved = [name for name in REB_APPROVES if name in documents]
    letter = "\n\n".join([
        f"Dear {study['answers'].get('study/pi', 'Investigator')},",
        f"Re: {study['title']}\nEthics approval",
        "The REB has reviewed this submission via delegated review, and approves the documents listed below, each in "
        "the version listed. The approval covers these versions only.",
        "Documents approved\n" + "\n".join(f"- {REB_APPROVES[name]}, latest version" for name in approved),
        f"Approval\n- Valid until {until.strftime('%d %B %Y')}\n- Review type: delegated",
        "Sincerely,\nDr. Elena Varga\nChair, Research Ethics Board"])
    to_chair(url, admin, path, "approved")
    Instance(url, "reb-chair").post(open_task(admin, path, "chairReview") + ".json", form({
        "outcome": "approved", "outcomeNote": letter, "validUntil": until.isoformat(),
        "approvedVersions": [documents[name][1] for name in approved]}))


def file_draft(researcher, admin, content, schema, nct):
    """A study the AI has read and the team has not sent yet."""
    study = json.loads((content / "content" / f"{nct}.json").read_text())
    path = file_study(researcher, admin, content, study)
    answers, documents = submission_parts(admin, path, schema)
    add_extractions(admin, study, answers, documents)
    add_screening(admin, path, study, schema, answers, documents)
    print(nct, path, "draft")


# The reviewer group each reviewer reviews for, kept on their review so other reviewers can say whose issues they read
GROUPS = {"reb-reviewer": "reb-reviewers", "reb-reviewer-2": "reb-reviewers", "digital-reviewer": "digital-reviewers",
          "rqi-reviewer": "rqi-reviewers"}


def open_review(admin, path, schema, reviewer, requirement):
    create(admin, f"{path}/review-{reviewer}", {
        "jcr:primaryType": "sub:Review", "reviewer": reviewer, "group": GROUPS[reviewer],
        "requirement": schema[requirement],
        "requirement@TypeHint": "Reference", "tags": ["in-progress"], "tags@TypeHint": "String[]"})


# The letter that went with the request for changes, as the reviewer would have sent it
def letter(issues):
    points = [f"{index + 1}. {issue['text']}" for index, issue in enumerate(issues)]
    return "\n".join(["Thank you for your submission. The research ethics review asks that you respond to the "
                      "points below, revise the submission where it applies, and send it back.", "", *points, "",
                      "Sincerely,", "", "Sam Okafor", "On behalf of the research ethics review"])


def send_back(admin, path, answers, documents, issues, url, when=None):
    """The REB's issues, then its request for changes with its letter, which its coordinator sends the Chair and the
    Chair sends the study team; dated, when given, as when it was sent back, the issues a little before."""
    review = f"{path}/review-reb-reviewer"
    for index, issue in enumerate(issues):
        add_comment(admin, f"{review}/issue{index}", issue, "reb-reviewer", answers, documents,
                    when=when and when - datetime.timedelta(hours=2))
    to_chair(url, admin, path, "changes-requested")
    Instance(url, "reb-chair").post(open_task(admin, path, "chairReview") + ".json",
                                    {"outcome": "send", "outcomeNote": letter(issues)})
    if when:
        # As an administrator, past the workflow, as the stage is set
        admin.post(f"{review}.import", form({"decidedAt": iso(when), "decidedAt@TypeHint": "Date"}))
        for name, node in children(admin, review, "sub/Comment").items():
            if node.get("decision"):
                admin.post(f"{review}/{name}.import", form(dated(when)))
        # The points as the study team got them, each a conversation with them, sent then
        for thread_path, thread in threads(admin, path, "team"):
            first = min(messages(thread), key=lambda kv: kv[1]["jcr:created"], default=None)
            if first:
                admin.post(f"{thread_path}/{first[0]}.import", form({**dated(when), "sentAt": iso(when),
                                                                      "sentAt@TypeHint": "Date"}))


def resubmit(admin, researcher, path, content, nct, plan, answers, documents, url, when=None):
    """The REB sends the study back, the workflow keeping a copy of it as it was, and its team answers: changes the
    answers, uploads the revised protocol and sends it back into review. Dated, when given, as the study's rounds
    say."""
    send_back(admin, path, answers, documents, plan["issues"], url, when and when["sent_back"])
    researcher.post(f"{path}.save.json", answer_payload(plan["answers"]))
    # The team's answer to each point, held until it sends the study back
    for index, response in enumerate(plan.get("responses", [])):
        researcher.post(f"{path}.teamAnswer.json", {"issue": f"{path}/review-reb-reviewer/issue{index}",
                                                    "text": response, "status": "answered"})
    with open(content / "protocols" / nct / plan["protocol"], "rb") as protocol:
        researcher.post(f"{path}.attachDocument.json", {"requirement": "protocol"},
                        files={"file": (f"{nct} protocol.pdf", protocol, "application/pdf")})
    researcher.post(open_task(admin, path, "respond") + ".json", {})
    for index, user, remark in plan.get("remarks", []):
        Instance(url, user).post(f"{path}.reviewComment.json", {"replyTo": f"{path}/review-reb-reviewer/issue{index}",
                                                                 "text": remark})
    if when:
        admin.post(f"{path}.import", form({"resubmittedAt": iso(when["answered"]), "resubmittedAt@TypeHint": "Date"}))
        # The team's answers went with the study, and the reviewers spoke of them after
        for thread_path, thread in threads(admin, path, "team"):
            for name, message in messages(thread):
                if message.get("side") == "team":
                    admin.post(f"{thread_path}/{name}.import", form({**dated(when["answered"]),
                                                                     "sentAt": iso(when["answered"]),
                                                                     "sentAt@TypeHint": "Date"}))
        for index, _, _ in plan.get("remarks", []):
            point = f"{path}/review-reb-reviewer/issue{index}"
            for name in children(admin, point, "sub/Reply"):
                admin.post(f"{point}/{name}.import", form(dated(when["answered"] + datetime.timedelta(hours=20))))
        # The protocol's versions, the first uploaded before the study was sent, the revised one as its team answered
        for name in children(admin, path, "sub/Document"):
            versions = sorted(children(admin, f"{path}/{name}", "sub/DocumentVersion").items(),
                              key=lambda kv: kv[1]["jcr:created"])
            if len(versions) > 1:
                for (version, _), at in zip(versions, [when["read"] - datetime.timedelta(hours=2), when["answered"]]):
                    admin.post(f"{path}/{name}/{version}.import", form(dated(at)))


def newest(admin, path):
    """The latest message or reviewers' reply written about a submission, as (path, node)."""
    written = [(f"{thread_path}/{name}", node) for thread_path, thread in threads(admin, path)
               for name, node in messages(thread)]
    review = f"{path}/review-reb-reviewer"
    for issue in children(admin, review, "sub/Comment"):
        written += [(f"{review}/{issue}/{name}", node)
                    for name, node in children(admin, f"{review}/{issue}", "sub/Reply").items()]
    return max(written, key=lambda kv: kv[1]["jcr:created"])


def converse(url, admin, path, plan, sent_back):
    """The conversations a study's team and reviewers had while it was back with the team, each step through the real
    workflow, then dated as the plan says. PRETOTYPE."""
    people = {}
    asked = next((thread_path for thread_path, thread in threads(admin, path, "team")
                  if thread.get("raisedBy") == "team"), None)
    if asked:
        first = min(messages(admin.get(f"{asked}.1.json")), key=lambda kv: kv[1]["jcr:created"])
        when = sent_back + datetime.timedelta(days=0.8)
        admin.post(f"{asked}/{first[0]}.import", form({**dated(when), "sentAt": iso(when), "sentAt@TypeHint": "Date"}))
    for user, action, about, text, days in plan:
        person = people.setdefault(user, Instance(url, user))
        target = asked if about == "asked" else f"{path}/review-reb-reviewer/issue{about}"
        if action == "ask":
            person.post(f"{path}.teamAnswer.json", {"ask": text, "issue": target})
        elif action == "draft":
            person.post(f"{path}.teamAnswer.json", {"issue": target, "text": text, "status": "answered"})
        elif action == "answer":
            person.post(f"{path}.reviewComment.json", {"replyTo": target, "text": text, "followUp": "true"})
        else:
            person.post(f"{path}.reviewComment.json", {"replyTo": target, "text": text})
        if days is not None:
            written, node = newest(admin, path)
            when = sent_back + datetime.timedelta(days=days)
            sent = {"sentAt": iso(when), "sentAt@TypeHint": "Date"} if node.get("sentAt") else {}
            admin.post(f"{written}.import", form({**dated(when), **sent}))


def find_submission(admin, title):
    def walk(path, depth):
        for name, child in admin.get(f"{path}.1.json").items():
            if isinstance(child, dict):
                if child.get("jcr:primaryType") == "sub:Submission":
                    yield f"{path}/{name}", child
                elif depth < 3:
                    yield from walk(f"{path}/{name}", depth + 1)
    return next((path for path, node in walk("/Submissions", 0) if node.get("title") == title), None)


def threads(admin, path, lane=None):
    """The conversations about a submission, (path, node) pairs, of one lane or all of them."""
    conversations = admin.get(f"{path}/conversations.3.json") if admin.get(f"{path}.1.json").get("conversations") else {}
    for lane_name, lane_node in conversations.items():
        if isinstance(lane_node, dict) and (lane is None or lane_name == lane):
            for name, node in lane_node.items():
                if isinstance(node, dict) and node.get("jcr:primaryType") == "sub:Thread":
                    yield f"{path}/conversations/{lane_name}/{name}", node


def messages(thread):
    return [(name, node) for name, node in thread.items()
            if isinstance(node, dict) and node.get("jcr:primaryType") == "sub:Message"]


def add_activity(url, path, activity):
    people = {}

    def person(user):
        people.setdefault(user, Instance(url, user))
        return people[user]
    for user, notes in activity.get("notes", {}).items():
        for text in notes:
            person(user).post(f"{path}.reviewComment.json", {"kind": "comment", "visibility": "private",
                                                             "group": GROUPS[user], "text": text})
    shared = [(entry, "reviewers") for entry in activity.get("discussion", [])] \
        + [(entry, "group") for entry in activity.get("group", [])]
    for (user, text, replies), visibility in shared:
        person(user).post(f"{path}.reviewComment.json", {"kind": "comment", "visibility": visibility,
                                                         "group": GROUPS[user], "text": text})
        latest = max(threads(admin_view(url), path), key=lambda kv: kv[1]["jcr:created"])[0]
        for reply_user, reply in replies:
            person(reply_user).post(f"{path}.reviewComment.json", {"replyTo": latest, "text": reply})


def add_issues(url, path, issues):
    for user, topic, nature, severity, text in issues:
        Instance(url, user).post(f"{path}.reviewComment.json", {
            "kind": "issue", "text": text, "nature": nature, "topic": f"{SCHEMA}/{topic}", "group": GROUPS[user],
            **({"severity": severity} if severity else {})})


_ADMIN = {}


def admin_view(url):
    _ADMIN.setdefault(url, Instance(url, "admin"))
    return _ADMIN[url]


def stage(admin, path, study, setting, now):
    """Back-dates when the study was sent, and each reviewer group's clock the workflow started then: due a window
    after it was sent, paused, for a group that sent it back, some days ago."""
    sent = sent_at(setting, now)
    window = 5 if setting.get("fastTrack") else 15
    fields = {"submittedAt": iso(sent), "submittedAt@TypeHint": "Date"}
    clocks = admin.get(f"{path}.json")
    for key in clocks:
        if key.endswith("ReviewDue"):
            fields.update({key: iso(sent + datetime.timedelta(days=window)), f"{key}@TypeHint": "Date"})
        elif key.endswith("ReviewPausedAt") and setting.get("paused"):
            fields.update({key: iso(now - datetime.timedelta(days=setting["paused"])), f"{key}@TypeHint": "Date"})
    if setting.get("fastTrack"):
        tags = admin.get(f"{path}.json").get("tags", [])
        fields["tags"] = sorted(set(tags) | {"fast-track"})
        fields["tags@TypeHint"] = "String[]"
    admin.post(f"{path}.import", form(fields))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8083")
    parser.add_argument("--content", default=str(pathlib.Path(__file__).resolve().parent.parent / "seed"))
    parser.add_argument("--only", nargs="*")
    parser.add_argument("--clear", action="store_true", help="delete every submission and notification first, to start over")
    parser.add_argument("--drafts", action="store_true",
                        help="only file the drafts the AI has read, leaving every other study as it is")
    parser.add_argument("--converse", action="store_true",
                        help="only add the conversations in CONVERSATIONS to the studies already seeded")
    parser.add_argument("--resubmit", action="store_true",
                        help="only put the studies in RESUBMITTED, already seeded and in review, through their round")
    args = parser.parse_args()
    if args.clear:
        subprocess.run([sys.executable, str(pathlib.Path(__file__).resolve().parent / "clear_submissions.py"),
                        args.url], check=True)
    content = pathlib.Path(args.content)
    admin = Instance(args.url, "admin")
    researcher = Instance(args.url, "researcher")
    now = datetime.datetime.now().astimezone()
    schema = schema_parts(admin)
    upload_policies(args.url)
    if args.drafts:
        for nct in DRAFTS:
            file_draft(researcher, admin, content, schema, nct)
        return 0
    if args.converse:
        for nct, plan in CONVERSATIONS.items():
            study = json.loads((content / "content" / f"{nct}.json").read_text())
            path = find_submission(admin, study["title"])
            converse(args.url, admin, path, plan, rounds(STAGES[nct], now)["sent_back"])
            print(nct, path, "conversed")
        return 0
    if args.resubmit:
        for nct, plan in RESUBMITTED.items():
            study = json.loads((content / "content" / f"{nct}.json").read_text())
            path = find_submission(admin, study["title"])
            answers, documents = submission_parts(admin, path, schema)
            resubmit(admin, researcher, path, content, nct, plan, answers, documents, args.url,
                     rounds(STAGES[nct], now))
            print(nct, path, "resubmitted")
        return 0
    # Oldest first, so identifiers follow the order studies were sent in
    for nct, setting in sorted(STAGES.items(), key=lambda item: -item[1]["age"]):
        if args.only and nct not in args.only:
            continue
        study = json.loads((content / "content" / f"{nct}.json").read_text())
        path = file_study(researcher, admin, content, study)
        when = rounds(setting, now)
        # The AI reads it before the team sends it; what they fix, its second read no longer finds, and they answer
        # what they leave
        plan = TEAM_ANSWERS.get(nct, [])
        fixed = fix_for_ai(researcher, path, plan)
        answers, documents = submission_parts(admin, path, schema)
        add_extractions(admin, study, answers, documents, when["read"])
        add_screening(admin, path, study, schema, answers, documents, when["read"], fixed)
        respond_to_ai(researcher, path, study, plan)
        send(researcher, admin, path)
        open_review(admin, path, schema, "reb-reviewer", "reb")
        if nct in SENT_BACK:
            send_back(admin, path, answers, documents, SENT_BACK[nct], args.url, when["sent_back"])
        for group, question, text in TEAM_QUESTIONS.get(nct, []):
            researcher.post(f"{path}.teamAnswer.json", {"start": text, "owner": group, "question": question,
                                                        "subjects": answers.get(question, ("", ""))[1]})
        if nct in CONVERSATIONS:
            converse(args.url, admin, path, CONVERSATIONS[nct], when["sent_back"])
        if nct in RESUBMITTED:
            resubmit(admin, researcher, path, content, nct, RESUBMITTED[nct], answers, documents, args.url, when)
        add_activity(args.url, path, ACTIVITY.get(nct, {}))
        # Last: sending a study back pauses the clock now, and this dates everything as the stage says
        stage(admin, path, study, setting, now)
        open_review(admin, path, schema, "digital-reviewer", "digitalReview")
        # PRETOTYPE: a group consulting for the approving ones
        open_review(admin, path, schema, "rqi-reviewer", "rqi")
        add_issues(args.url, path, ISSUES.get(nct, []))
        if nct in APPROVED:
            approve_by_reb(args.url, admin, path, study, submission_parts(admin, path, schema)[1], APPROVED[nct], now)
        print(nct, path, admin.get(f"{path}.json").get("identifier"))
    for nct in DRAFTS:
        if not args.only or nct in args.only:
            file_draft(researcher, admin, content, schema, nct)


if __name__ == "__main__":
    sys.exit(main())
