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

A dossier stores nothing about its submissions: each submission names the dossier it
belongs to. Its one property is `dossierType`, the [dossier type](#dossier-types) it is,
which says what it is called.

| Property on `sub:Submission` | Type | Notes |
|---|---|---|
| `dossier` | Reference | The `sub:Dossier` it belongs to. Unset on a submission that stands alone. |
| `follows` | Reference | The `sub:Submission` this one follows, such as the study an amendment changes. |
| `followUpKind` | String | What kind of follow-up it is, such as `Amendment`, as the schema that offered it names it. |

## Java API

```java
// Dossier extends Entity
@NotNull  List<Submission> getSubmissions();       // oldest first, readable ones only
@Nullable DossierType getDossierType();            // null when it names none

// Submission
@Nullable Dossier getDossier();                    // null when it stands alone
@Nullable Submission getFollows();                 // null unless it is a follow-up
@Nullable String getFollowUpKind();
@NotNull  List<Submission> getRelatedSubmissions(); // the dossier's, or just itself
```

Readers ask `getRelatedSubmissions()` rather than for the dossier, so a submission that
stands alone needs no special case. `getSubmissions()` finds a dossier's submissions by
the reverse lookup of their `dossier` references, through
`Content.getReferrers(property, type)`, which any model can use the same way. The
lookup is a query, so it sees only saved content: a submission given its `dossier` in
an unsaved session is not yet among the dossier's submissions. A deleted submission
keeps its reference in the archive, and is left out.

## Dossier types

A dossier type is a kind of dossier, such as a study. It names what such a dossier is
called and when a submission gets one. The schemas module keeps the types under
`/DossierTypes`, a `sch:DossierTypesHomepage`, and ships none: they are a deployment's
content. The homepage serves their catalogue at `/DossierTypes.doc.json` and
`.doc.md`, under its own `title` and `description`, which a deployment can change.

| Property on `sch:DossierType` | Type | Notes |
|---|---|---|
| `label` | String | **Mandatory.** What a dossier of this type is called, such as `Study`. |
| `description` | String | What such dossiers hold, for whoever picks the type. |
| `creation` | String | `always`: as soon as the submission is created. `whenNeeded`: once a follow-up of it is started. Anything else, or nothing, reads as `always`. |

A schema version names the type its submissions are filed in, in `dossierType`. A
version naming none files them in no dossier, as a time-off request is.

```java
@Nullable DossierType getDossierType();       // SchemaVersion: null means no dossier
@NotNull  DossierCreation getCreation();      // DossierType: ALWAYS or WHEN_NEEDED
@NotNull  List<DossierType> getDossierTypes(); // DossierTypesHomepage, stored order
```

## Follow-up link types

A follow-up is filed against a schema of its own. Links between the two schemas, and
between their parts, say how it relates to the original. The schemas module ships
these types under `/LinkTypes`. Nothing reads them yet.

| Type | From | To | Behaviour |
|---|---|---|---|
| `followUp` | a `sch:SchemaVersion` | the `sch:Schema` whose active version a follow-up of one kind is filed against; the link's label names the kind | Hard, removed when the target is deleted, which withdraws the kind |
| `carriesOver` | any `sch:SchemaPart` of the follow-up's schema version, such as a question or a requirement | the part of the original's version whose answer it starts with | Weak, ignored on delete: the original's version may be discarded |

A link points at one part of one version, so a new version of either schema needs its
links made again.

## Access

The module's repoinit creates `/Dossiers` and grants `everyone` `jcr:read` on the
homepage node only, as it does for `/Submissions`. Who may read a dossier is the
workflow's to grant. The schemas module's repoinit creates `/DossierTypes`, which
`everyone` may read, as `/Schemas`.
