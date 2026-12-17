# Dossiers

**Module:** `modules/submissions` · **Bundle:** `iap-submissions-api` (start-order 28) ·
**Models:** `io.uhndata.iap.submissions.models`

A dossier groups related submissions, such as a study and its renewals, amendments,
repeats and expansions. A submission that stands alone, such as a time-off request,
belongs to no dossier.

Nothing creates a dossier yet. The node types and models are in place for the workflow
that will start a follow-up.

## Data model

`/Dossiers` is a `sub:DossiersHomepage` (`data:EntityHomepage`). Everything below it is
a `sub:Dossier` (`data:Entity`), filed in the `sling:Folder` buckets of a prefix tree,
as submissions are.

A dossier has no properties of its own. It stores nothing about its submissions.

## Access

The module's repoinit creates `/Dossiers` and grants `everyone` `jcr:read` on the
homepage node only, as it does for `/Submissions`. Who may read a dossier is the
workflow's to grant.
