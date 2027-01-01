# Dossiers

**Module:** `modules/submissions` · **Bundle:** `iap-submissions-api` (start-order 28) ·
**Models:** `io.uhndata.iap.submissions.models`

A dossier groups related submissions, such as a study and its renewals, amendments,
repeats and expansions. A submission that stands alone, such as a time-off request,
belongs to no dossier.

A submission belongs to at most one dossier. A dossier is opened for an original
submission, and every later follow-up of it joins that dossier. It is opened with the
submission or with its first follow-up, as its [dossier type](#dossier-types) says.
[Opening a dossier](#opening-a-dossier) describes both.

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
these types under `/LinkTypes`. Starting a follow-up reads `followUp`, and
[carrying content over](#carrying-over) to it reads `carriesOver`.

| Type | From | To | Behaviour |
|---|---|---|---|
| `followUp` | a `sch:Schema` | the `sch:Schema` whose active version a follow-up of one kind is filed against; the link's label names the kind | Hard, removed when the target is deleted, which withdraws the kind |
| `carriesOver` | any `sch:SchemaPart` of the follow-up's schema version, such as a question or a requirement | the part of the original's version that it starts from | Weak, ignored on delete: the original's version may be discarded. Copied |

A schema offers its follow-ups to every submission filed on any of its versions, and
`Schema.getFollowUps()` lists them. A link without a label offers nothing, since no
request could name it. A new schema that starts as a copy of a version of another offers
none until it is given its own.

A version made as a [copy](links.md#copies) of another keeps its `carriesOver` links: its
parts start from the same parts of the original's version. A link points at one part of
one version, so a part holds one for each version of the original's schema that it can
start from.

Publishing or reactivating a version of the original's schema adds the links into it.
The `linkFollowUps` step (`LinkFollowUpsHandler`, `schemas/impl`) looks at every part,
in any version of any schema, that starts from another version of the same schema. It
links the part to the one at the same place in the version being published, by its path
within the version. Where a part starts from several versions, the newest of them
decides: what it starts from in an older one may be a choice that was replaced since. A
part is left as it is when:

- it already has a link into the version;
- nothing is at that place any more;
- its type does not [carry over](#choosing-what-a-part-starts-from);
- the part there takes another answer: it is of another type, a question with another
  `dataType`, or a data requirement on another catalogue. `SchemaPart.isCompatibleWith`
  decides this, here and when content is carried over.

Follow-up versions of every state are linked, active ones included: a link does not
change what a version asks. The older links stay, for submissions filed against the
older versions. An administrator can run the step again on an active version, with its
`linkFollowUps` event, to pick up links added since.

What stays unlinked no longer carries over. `GET <version>.followUpGaps.json`
(`FollowUpGapsServlet`) lists those parts, worked out when asked rather than stored. It
answers for a version from either side:

- An active version is an original. For each follow-up its schema offers, the active
  version of that follow-up's schema may have parts it does not fill. A retired schema is
  passed over, since no follow-up can be started on it.
- A draft or active version may be a follow-up. It may itself have parts that the active
  version of an original's schema does not fill. Only schemas that offer the follow-up
  count.

Each part is `linkable` when running `linkFollowUps` again would link it to a matching
part. The version's page in the admin console lists the same parts in a note, not a
warning, since a revised schema may have dropped or changed them on purpose. The
original's page offers to link what can be, and the follow-up's page leads there.

### Offering follow-ups

An administrator adds and removes a schema's follow-ups on its page in the admin
console. Both are events on the schema, whatever its state:

| Event | Parameters | What it does |
|---|---|---|
| `offerFollowUp` | `kind`, `schema` | Adds a `followUp` link labelled `kind` to the schema at the path `schema` |
| `withdrawFollowUp` | `kind` | Removes the `followUp` link with that label |

Two follow-ups of one schema cannot share a name, whatever its case, and a schema cannot
be its own follow-up. A schema with no active version can be offered while it is being
written: the page says that none can be started yet. The page does not list retired
schemas to choose from.

Withdrawing a kind only stops new follow-ups. Those already started stay as they are,
and so do the `carriesOver` links between the parts, which work again if the kind is
offered again.

### Choosing what a part starts from

On a follow-up's version, in the admin console, an administrator picks what each part
starts from in every schema that offers the follow-up. The part's card then says it.
Saving sends a `startFrom` event to the part, for each schema changed. A version in any
state accepts it, since links are not part of what publishing freezes.

| Parameter | What it says |
|---|---|
| `original` | **Required.** The path of the schema the part starts from |
| `source` | The path of a part of that schema's active version. Without it, the part starts from nothing in the schema |

The choice is for the whole schema, not for one version of it. The `setPartSource` task
(`SetPartSourceHandler`, `schemas/impl`) links the part to the one picked, and to the
one at the same place in each retired version, if it takes the same answer. Each link
replaces those the part had into that version. A version where nothing matches keeps its
links, so that submissions filed on it still carry over. Drafts are left alone, since
publishing one links it. Clearing removes the links into every version.

**Whether a part can start from another is a setting of its type.** A type turns it on
with `"carriesOver": true` in its own entry under `/libs`, such as
`/libs/sch/Question/ROOT.json`. A type that says nothing takes what the type it extends
says. `SchemaPart.mayCarryOver()` reads it. Questions, document requirements and data
requirements turn it on. Another type needs two things besides. Its nodes must be
`mix:referenceable`, which a requirement always is and a section is not, or no link can
point at them. And for its content to be carried, a module has to register a
[`PartCarrier`](#carrying-over) for it.

`GET <version>.partSources.json` (`PartSourcesServlet`) answers for a whole version. It
lists the schemas that offer the follow-up and have an active version, with the parts of
that version whose type can carry over. For each part of the follow-up, it says what it
can start from, and what it has links to now.

## Opening a dossier

The `createSubmission` system workflow files each submission it creates with its
`fileInDossier` step, between creating the submission and giving it its parts. When the
`creation` of its schema version's dossier type is `always`, or unset, the step opens a
dossier of that type and files the submission in it. A `whenNeeded` type leaves the
submission in no dossier until its first follow-up opens one, as [Starting a
follow-up](#starting-a-follow-up) describes. A submission `createSubmission` raises
against a version that names no dossier type belongs to none.

A new dossier's `createdBy` names the person who sent the event, and the event's history
names the dossier as `opened`.

## Starting a follow-up

A `followUp` event on a submission, a `POST` to `<submission>.followUp.json`, starts a
follow-up of it through the `followUpSubmission` system workflow. The submission's
creator and the administrators may send it.

| Parameter | Notes |
|---|---|
| `kind` | **Required.** The kind of follow-up, as a `followUp` link from the submission's schema labels it, such as `Amendment`. |
| `title` | The follow-up's title; the submission's own when not given. |

The `startFollowUp` service task raises the follow-up against the active version of the
schema the `followUp` link points at. The follow-up records the submission it `follows`
and its `followUpKind`. It joins the submission's dossier: the original's dossier is the
one all its follow-ups go into, and no submission is in two. When the submission has
none yet and its schema version names a dossier type, a dossier of that type is opened
for both, whatever type the follow-up's own version names. Only when the submission's
version names no dossier type does the follow-up's own type count. The follow-up is then
filed as `fileInDossier` files a new submission, in a dossier of its own when that type
is `always`. The workflow then [carries the submission's content over](#carrying-over)
to the follow-up, gives it its other parts, marks what is missing, and starts the
workflow its schema version names, as `createSubmission` does.

The event is refused, with the reason, when the schema offers no follow-up of that
kind, when no version of the follow-up's schema is active, or when that schema is
retired.

`follows` is a hard reference, so a submission that has a follow-up cannot be deleted
until the follow-up is.

## Carrying over

The `carryOver` step copies into a follow-up what the submission it follows holds, before
`createParts` gives it its other parts. It finds the `carriesOver` links from the
follow-up's version into the original's, and passes over a link into any other version.
Each registered `PartCarrier` (`io.uhndata.iap.submissions.spi`) then carries one kind of
part between the linked ones:

```java
void carryOver(@NotNull Resource followUp, @NotNull Submission original,
    @NotNull List<PartLink> links) throws PersistenceException;
```

| Carrier | Carries |
|---|---|
| `AnswerCarrier` | For each question of the follow-up's version with a `carriesOver` link to a question of the original's version, the original's answer: its values, never its extraction runs |
| `DocumentCarrier` | For each document requirement linked to one of the original's version, the newest file the original holds there, with the document's title. Older versions stay behind, and so does whatever parsing made of the file |
| `SelectionCarrier` (`data-requirement`) | For each [data requirement](data-requirements.md) linked to one of the original's version, the fields chosen there |

Every linked question, document requirement and data requirement is carried, whether or
not it applies yet, since the follow-up's conditions may depend on what is carried. A
link on any other part, such as a form or a section, carries nothing. What the original
holds for a question or requirement it is not asked does not count there, so it is not
carried. Whatever the follow-up already holds stays.

What is carried is not checked against the follow-up's schema: an answer may break its
question's limits, a file may be of a type its requirement no longer accepts, and a
field may be gone from its version of the catalogue. The submitter puts those right.

A question, a document requirement or a data requirement carries nothing along a link to
a part of another kind. Neither does a question linked to one of another data type, nor
a data requirement linked to one on another catalogue. Each such link is logged and
recorded as a problem for an administrator.

## Access

The module's repoinit creates `/Dossiers` and grants `everyone` `jcr:read` on the
homepage node only, as it does for `/Submissions`. Who may read a dossier is the
workflow's to grant. The schemas module's repoinit creates `/DossierTypes`, which
`everyone` may read, as `/Schemas`.
