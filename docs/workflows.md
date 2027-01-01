# Workflows

**Module:** `modules/workflows` · **Bundle:** `iap-workflows` · **API:**
`io.uhndata.iap.workflows.api` (`WorkflowEngine`, `WorkflowEvent`, `WorkflowResult`) ·
**SPI:** `io.uhndata.iap.workflows.spi` (`ServiceTaskHandler`, `WorkflowTaskContext`,
`ExecutionHost`, `Payloads`, `AbstractPropertiesHandler`, `EntityRefresher`) · **Models:**
`io.uhndata.iap.workflows.models`

A workflow is the process a piece of content is put through: who has to look at a
submission, in what order, what may happen while they do, and when it is finished.
Workflows are authored as BPMN 2.0 diagrams, stored in the repository as a graph of
nodes, and executed by creating an *instance* of one and moving tokens through that
graph.

There are two kinds. A **content workflow** is the rules governing what people may do to
a piece of content and when; it persists as an instance while they work through it. A
**system workflow** is the platform's own behavior, with no person waiting in the middle
of it. This page covers the data model, the Sling Models, the administration console
workflows are authored in, and the engine that runs them.

## The four trees

| Path                | Holds                                                                         |
|---------------------|-------------------------------------------------------------------------------|
| `/Workflows`        | Content workflows: the business processes content is put through, as definitions, their versions, and the parsed graphs |
| `/SystemWorkflows`  | The workflows that are the platform's own behavior, not a user process        |
| `/WorkflowTypes`    | The vocabulary: what kinds of node exist at all                               |
| inside the resource | Runtime instances, in the `wf:instances` container of whatever they drive     |

### Definitions and versions

```
/Workflows                         wf:WorkflowsHomepage
└── timeOffRequest                 wf:WorkflowDefinition   title
    └── v1                         wf:WorkflowVersion      version, tags, bpmnXmlParsedHash,
                                                           targetResourceType
        ├── bpmn.xml               nt:file                 the BPMN 2.0 source
        ├── start_1                wf:StartEvent           elementId, label, flowNodeType
        │   └── flow_1             wf:SequenceFlow         elementId, targetRef
        ├── approve                wf:Activity
        │   ├── flow_2             wf:SequenceFlow
        │   └── timeout            wf:IntermediateCatchingEvent  elementId, cancelActivity
        └── end_1                  wf:EndEvent             terminate
```

A definition holds versions, and everything that runs, runs against a specific version.
Where a version stands is its tag in the `lifecycle` category:

| Tag | What it means | Editable | Moves to |
|---|---|---|---|
| `draft` | Still being authored, and never instantiated | yes | `trial`, `active` |
| `trial` | Being tried out before the workflow commits to it; still not what instances are created from | no | `draft`, `active` |
| `active` | The one version new instances are created from | no | `retired` (withdrawn, or by a promotion in its place) |
| `retired` | Superseded or withdrawn: the instances already running carry on, no new ones start | no | `active` (retiring whichever version is active) |

Each move is a system workflow whose start event is guarded on the version's tags, and
which retags it with `addTag` and `replaceExisting`, so a version is never in two states
at once. Only a draft may be edited, since every later state is one a submission may
already be following. A trial that needs changes returns to being a draft; an active or
retired version is carried forward by drafting a copy of it. A version with no lifecycle
tag, or an unknown one, is in no state: it cannot be edited, promoted or instantiated,
and only **View** and **New draft from this** are offered on it.

Versions are numbered by `VersionNumbers` (`java-utils`, and `versionNumbers` in
`frontend-commons`): one past the largest number a version's node name starts with, so a
number freed by discarding a version is never reused. The node is named `v` and that
number. Readers see the `version` label, free text the author chooses, which defaults to
the next number (`3.0` after `v2`) — suggested by the console, and applied by the server
when a request names none.

At most one version of a definition is active: promoting a version retires the one it
supersedes in the same commit. The engine reads the `active` tag from a version's stored
`tags` rather than through the tags service, so which version runs never depends on that
service. **A definition has no `active` flag of its own**: it runs if one of its
versions is active, and is retired if one is retired and none is active. A stored flag
could disagree with its versions.

A version keeps both representations of its graph: the `bpmn.xml` it was authored as,
which the visual editor loads and saves, and the flow nodes it was parsed into, which
the engine reads. `bpmnXmlParsedHash` records the source of the last parse, so a graph
that has fallen behind its diagram can be spotted. A malformed diagram keeps it, so the
same bytes are not parsed again. It is absent when the diagram was deleted, and when it
has to be parsed again: after a parse that failed for any other reason, such as bytes
that could not be read, or because the vocabulary changed. `bpmnXmlElements` and
`bpmnXmlVocabulary` record the kinds of elements that parse matched, and the vocabulary
entries it consulted for them, none for a parse that throws. Saving the same bytes again
changes nothing in the repository, so it parses nothing. A change to the vocabulary
reparses the versions it affects; see [Managing workflows](#managing-workflows).

A parse skips what it cannot store and carries on, since a commit editor that throws
aborts the whole commit. Each thing it complains about is a line of the version's
`parseProblems`, which the editor shows after a save. `InvalidVersionCheck` refuses to
activate or trial a version while the list holds anything, and lists it. The parse tags
the version `invalid` while the list holds anything, so the state shows as a chip; the
check reads the list, not the tag. Initial content reloaded with `overwriteProperties`
replaces the tags, and the editor then puts `invalid` back. Saving is never blocked. The lines go away on the
next parse that finds nothing. A problem in the workflow vocabulary, which only an
administrator can fix, ends with "Please contact an administrator", and only those are
recorded as errors. A diagram that could not be read, or holds no process, records one
line, and the version keeps the nodes it had. BPMN artifacts such as text annotations,
groups and data objects document a diagram and are skipped.

The parse writes the flow nodes straight into the commit, where nothing autocreates.
Once they are written, it gives each node what its node type autocreates:
`sling:resourceType`, `jcr:created`, and any declared default, such as an operand's
`source` of `literal`. A diagram states only what differs from those defaults.

The source is an `nt:file` child served at the version's own path,
`/Workflows/timeOffRequest/v1/bpmn.xml`, so a diagram can be downloaded and re-uploaded
as a document and does not weigh on every serialization of the version. It is written by
an event rather than a repository write: a multipart part named `bpmn.xml` on a `save`
or `createVersion` event, so a version and its diagram arrive in one commit. A
`createVersion` naming a `source` carries no diagram, since the new version is a copy of
the source, diagram included; see [Managing workflows](#managing-workflows). Its
on-parent-version is `COPY`, so checking a version in captures the diagram.
`WorkflowVersion.getBpmnFile()` hands back the file rather than its contents, leaving
the caller to decide how to read a document of unknown size.

The graph that XML parses into is stored alongside it, as flow nodes under the version:

- **Arcs are stored inside the node they leave**, so walking forwards never needs a
  query. Walking backwards, which a join gateway does, is a scan of the version by
  `FlowNode.getIncomingFlows()` — cheap at the size of a workflow, and it keeps a single
  representation of each arc.
- **Arcs name their target by `elementId`**, as BPMN does, so a version's graph is
  self-contained and can be copied, exported or re-parsed without rewriting identifiers.
  `WorkflowVersion.getFlowNode(elementId)` resolves them, boundary events included.

A **boundary event** is a `wf:IntermediateCatchingEvent` stored *inside* the activity it
watches; the same node type directly under the version is an ordinary mid-process catch,
and `IntermediateCatchingEvent.getActivity()` tells the two apart. Its `cancelActivity`
flag, read from BPMN's attribute of that name and true by default, decides whether it
cancels the activity or [runs beside it](#more-than-one-branch-at-once); a free-standing
event ignores it.

### What an executable graph carries

Several things exist for the engine rather than for the diagram. Where a version's BPMN
is authoritative, they are parsed from the diagram, most of them through the typed
parameters each vocabulary entry declares. Elsewhere they are set by hand:

- **`messageName` on an event** is the domain event name it catches or throws, resolved
  from the BPMN `messageRef`. A catching event is reached by an incoming event of that
  name; a throwing event names the notification it announces.
- **`recipients`, `template` and `urgency` on a message throw or end event** say who to
  tell and how; see [message events](#message-events-tell-people-what-happened).
- **`subject` on a service task or a message event** chooses the resource it acts on:
  `created`, the default, or `target`; see `ExecutionHost` below.
- **`targetResourceType` on a version**, e.g. `wf/WorkflowsHomepage`, is the resource
  type whose events a system workflow handles. Content workflows need none: they are
  reached through the schema version that references them.
- **A `cond:condition` on a start event** guards it: the workflow starts only when the
  [condition](conditions.md) holds for the event's target. This is how several system
  workflows answer the same message in different states, e.g. `activate` on a draft and
  on a retired version. At most one guard may hold at a time: two holding is a
  contradiction between definitions, none is a 409.
- **`performers` on a flow node** names the principals allowed to make execution pass
  through it: who may fire an event, and who may complete a user task. It corresponds to
  BPMN's `potentialOwner` resource role; see [Who is
  allowed](#who-is-allowed-the-workflow-decides).
- **`handler` on an activity** names the service task handler that performs it. An
  activity naming none is a user task, which waits for a person.
- **`outcomeOptions` on an activity** lists the decisions its task may be completed
  with, which a gateway downstream routes on, so that a task list knows what to offer.
  An empty list means there is nothing to decide, only something to do.
- **`actionLabel` on a user task** names what completing it does, for the button that
  completes it: a task named "Describe the study" is completed by "Send for review". The
  name says what the person is doing while the task waits; the action label says what
  finishing it does. Without one, the button shows the name.

### The vocabulary

`/WorkflowTypes` is the translation table between BPMN and the repository. Each
`wf:FlowNodeType` says that a given XML element means a given kind of node, and is
shipped as a file named after the entry — `MessageStartEvent.json`:

```json
{
  "jcr:primaryType": "wf:CatchingEventType",
  "label": "Message Start Event",
  "category": ["Start Event"],
  "priority": 10,
  "xmlElement": "bpmn:startEvent",
  "xmlChildElement": "bpmn:messageEventDefinition",
  "jcrNodeType": "wf:StartEvent"
}
```

Parsing a document matches each element's local name against every entry sharing it,
from highest to lowest `priority`. It keeps the first candidate that also satisfies what
that entry further requires. An `xmlChildElement` must be a direct BPMN child of that
name: it stops a start event carrying a message definition from being read as a plain
one. An `xmlExtensionElement` must be an IAP-namespaced child of the element's own
`extensionElements`: it tells one service task handler's configuration from another's on
the same `bpmn:serviceTask`. An entry requiring neither always matches. Entries of equal
priority are tried in the order of their node names. `/WorkflowTypes` is not orderable,
and which entry a diagram is read as must not depend on the order the repository lists
them in. An entry is a node of type `wf:FlowNodeType` or a subtype. A matching one
missing its `jcrNodeType` or its identity is reported and passed over for the next
candidate.

**IAP markup the winning entry does not read is reported**, since nothing in the diagram
shows that it was dropped. That is:
- an IAP extension element other than the entry's own. A misspelled handler element, or
  one from a module this instance does not have installed, otherwise falls back on the
  generic entry and parks as a task nobody can complete;
- a second copy of the entry's own element, of which only the first is read;
- an IAP attribute of the element that no `attribute` parameter names;
- an attribute or child of the extension element that no other parameter names, and an
  attribute written there with the `iap:` prefix, which the parser reads only
  unprefixed.

Between them these catch a value written in the wrong one of the two places IAP markup
can live, and an `iap:handler` attribute beside a handler element, which the element
overrules.

**So is BPMN's own markup that nothing reads**, since the engine would run something
simpler than what was drawn: a timer firing on a `timeCycle`, a task with a
`multiInstanceLoopCharacteristics`, a signal event definition on a plain event. Every
BPMN attribute and child of the element is checked, and so is every element on a
parameter's `xmlPath` and the `xmlChildElement` the entry matched on. Whatever no
parameter of the entry reads is reported, unless the parse reads it itself, for the
label or the graph's structure, or it says nothing to the engine: `id`, `name`,
`sourceRef`, `targetRef`, `attachedToRef`, `default`, `incoming`, `outgoing`,
`documentation` and `extensionElements`. A message event definition and its `messageRef`
are exempt too, on any event, since the parse resolves the message to `messageName`
itself. A second element of one name along a path is reported, since only the first is
read. A `conditionExpression` has its own refusal (see [Known gaps](#known-gaps)).
Markup in any other namespace is left alone.

`jcrProperties` sets fixed properties on the stored node, which is how a terminate end
event and an ordinary one share `wf:EndEvent`. It is only for what varies between
entries sharing a node type: what the node type already determines, such as whether an
event is `catching`, is autocreated and protected there instead, so the two cannot
disagree.

**What varies between one occurrence of a kind of node and the next is a `wf:Parameter`
child of the entry, not a hardcoded field.** Each one declares a `label` and
`description` for the properties panel. Its `dataType` says what may be put in it:
`text`, `boolean`, `long`, `reference`, `principal` or `structure`. `minValues` and
`maxValues` say how many values it takes: one at most unless `maxValues` says otherwise,
`0` meaning unbounded. A `reference` also names the `referenceType` a value must be of.
A parameter may also offer a fixed set of values as `wf:ParameterOption` children. A
child is a parameter or an option by its node type, subtypes included, for the parser
and the catalogue alike. A node carrying only the resource type of one is read by
neither, and each parse of an element of that entry's kind reports such a parameter.
`CopyContent.json`, the entry behind the `copyContent` handler:

```json
{
  "jcr:primaryType": "wf:ActivityType",
  "label": "Copy Content",
  "category": ["Service Task", "Content"],
  "priority": 10,
  "xmlElement": "bpmn:serviceTask",
  "xmlExtensionElement": "copyContent",
  "jcrNodeType": "wf:Activity",
  "jcrProperties": "{\"handler\": \"copyContent\"}",
  "sourceType": {
    "jcr:primaryType": "wf:Parameter",
    "label": "Source type"
  },
  "skipProperties": {
    "jcr:primaryType": "wf:Parameter",
    "label": "Properties not copied",
    "maxValues": 0
  }
}
```

**Where a parameter's value is written is its own choice, its `xmlLocation`, because the
cases differ.** A user task's `performers` is `xmlLocation: "attribute"`. The node
*kind* declares it, so it is an IAP-namespaced attribute of the flow node's own element,
whether or not that element carries an extension: `iap:performers="reviewers, editors"`,
a list comma-joined. `sourceType` and `skipProperties` keep the default,
`extensionElement`. They live inside `copyContent`'s own extension element, where one
handler's configuration cannot be confused with another's on the same
`bpmn:serviceTask`. There a single value is an unprefixed attribute of that element, and
a list is one IAP-namespaced child per value:

```xml
<bpmn:serviceTask id="copy" name="Copy the source version, if one is named">
  <bpmn:extensionElements>
    <iap:copyContent sourceType="wf/WorkflowVersion">
      <iap:skipProperties>version</iap:skipProperties>
    </iap:copyContent>
  </bpmn:extensionElements>
</bpmn:serviceTask>
```

An entry with no `xmlExtensionElement` has nowhere else to put a parameter, so one
declared there anyway is read as an attribute. It is logged as a problem rather than
silently accepted, since the alternative is a field the properties panel offers and
nothing can store.

**A value BPMN has its own markup for stays in that markup**, under BPMN's name.
`xmlLocation: "bpmnAttribute"` is one of BPMN's unprefixed attributes, and
`"bpmnElement"` is the trimmed text of each of BPMN's child elements of the parameter's
name; an expression's body is plain text, so a `bpmn:FormalExpression` reads the same
way. An optional `xmlPath` names the BPMN children leading from the flow node's element
to the one holding the value, separated by slashes; where a step is missing there is no
value. The shipped entries declare two of these. The timer entries take `timeDuration`,
at `xmlPath: "timerEventDefinition"`:

```xml
<bpmn:boundaryEvent id="deadline" attachedToRef="approve" cancelActivity="false">
  <bpmn:timerEventDefinition>
    <bpmn:timeDuration xsi:type="bpmn:tFormalExpression">P5D</bpmn:timeDuration>
  </bpmn:timerEventDefinition>
</bpmn:boundaryEvent>
```

The boundary event entries take `cancelActivity`, a boolean BPMN attribute. The
properties panel shows one a diagram leaves out as BPMN's default, true, since saving
never writes a value equal to that default. The parser then stores nothing, and the node
type defaults it to true as well. BPMN types its boolean attributes as XML Schema
booleans, so `1` and `0` are valid too. bpmn-moddle reads only `true` as true, so the
editor rewrites `1` and `0` as `true` and `false` before importing a diagram, and reads
it as the parser does. `SequenceFlow`, a `wf:SequenceFlowType` entry, declares no
parameters yet: an arc's guard is a `cond:condition` subtree, which no parameter type
can hold (see [Known gaps](#known-gaps)). An arc is stored as a `wf:SequenceFlow` inside
the node it leaves whichever entry it matches, so its entry only adds parameters;
`elementId`, `targetRef`, `label` and `isDefault` come from the arc itself. A message
event's `messageName` is not a parameter: it is the name of the message its `messageRef`
points at, which the parse looks up.

**A parameter whose configuration is a record, or a list of records, is a `structure`.**
Its fields are the `wf:Parameter` nodes under its `parameters` child, a `wf:Parameters`
node, in the order they are declared, and they may be structures in turn. Held apart
from the structure's own properties, a field may take any name, `label` and `dataType`
included. A parameter declared directly under another one is read by neither the parser
nor the properties panel, and each parse of an element of that entry's kind reports it
by its path:

```json
"fields": {
  "jcr:primaryType": "wf:Parameter",
  "label": "Field",
  "dataType": "structure",
  "maxValues": 0,
  "keyParameter": "name",
  "parameters": {
    "jcr:primaryType": "wf:Parameters",
    "name": { "jcr:primaryType": "wf:Parameter", "label": "Name", "minValues": 1 },
    "label": { "jcr:primaryType": "wf:Parameter", "label": "Label" },
    "referenceType": { "jcr:primaryType": "wf:Parameter", "label": "Reference type" },
    "referenceRoot": { "jcr:primaryType": "wf:Parameter", "label": "Reference root" },
    "choices": {
      "jcr:primaryType": "wf:Parameter", "label": "Choice", "dataType": "structure", "maxValues": 0,
      "keyParameter": "value",
      "parameters": {
        "jcr:primaryType": "wf:Parameters",
        "value": { "jcr:primaryType": "wf:Parameter", "label": "Value", "minValues": 1 },
        "label": { "jcr:primaryType": "wf:Parameter", "label": "Label" }
      }
    },
    "appliesWhen": {
      "jcr:primaryType": "wf:Parameter", "label": "Applies when", "dataType": "structure",
      "parameters": {
        "jcr:primaryType": "wf:Parameters",
        "property": { "jcr:primaryType": "wf:Parameter", "label": "Property", "minValues": 1 },
        "values": { "jcr:primaryType": "wf:Parameter", "label": "Values", "maxValues": 0 }
      }
    }
  }
}
```

This is a shortened form of the `fields` parameter `UpdateContent.json` declares.

A structure is only read from inside the entry's extension element, one IAP-namespaced
element per record named after the parameter. Each record holds its fields the way an
extension element holds its parameters: a single value as an unprefixed attribute, a
list as one child per value, a structure as one child per record. A repeated structure
names its `keyParameter`, the single-valued field that names each record:

```xml
<iap:updateContent>
  <iap:fields name="workflow" label="Workflow" referenceType="wf/WorkflowVersion" referenceRoot="/Workflows">
    <iap:choices value="a" label="A"/>
    <iap:appliesWhen property="dataType"><iap:values>long</iap:values></iap:appliesWhen>
  </iap:fields>
</iap:updateContent>
```

A single structure is stored as a child node named after the parameter. A repeated one
is a container node of that name, `nt:unstructured`, holding one node per record in
diagram order. A record is named after its key, escaped where a node name cannot hold it
as written, and does not hold it again as a property. A field keyed `jcr:title` is
stored at `fields/jcr%3Atitle`, and a reader unescapes the name to get the key back. The
records are of the structure's `jcrNodeType`, `nt:unstructured` when it names none. The
example stores `fields/workflow`, holding `label`, `referenceType`, `referenceRoot`,
`choices/a` and `appliesWhen`. Every check a parameter gets applies to each field at
every level, and a problem names the field by its path, `fields/workflow/label`. A
record's attributes and children that no field reads are reported as well.

The properties panel edits a structure in `StructureParameterField`, the one field given
records rather than strings: each record holds the values of each field by name,
recursively (`StructureRecord` in `parameterValues.ts`). A single structure is a group
of its fields. A repeated one is a list of records titled by their key, which can be
added, removed and moved. Each field is rendered through `ParameterField`, as a
parameter of the entry is. A finished edit is written on the deepest element it changes:
one field of one record is set on that record's element, and adding, removing or moving
records rewrites the list, keeping the element of every record left unchanged.

A typed value is written when its field is left or Enter is pressed, so that each
finished edit is one step to undo. One still being typed when the panel goes away, as
when another element is selected, is written then, unless its canvas was destroyed or
the element is gone. The editor counts as having unsaved changes from the first
keystroke, so leaving the page asks first even before the value is written. An edit is
only written for the entry the element still means: after an undo removed the entry's
extension element, nothing brings it back. Each field flags a value its type cannot
store: a `long` that is no whole number, a `boolean` that is neither `true`, `false`,
`1` nor `0`. Once it has been left, it also flags a required parameter with no value it
can store. The parser reads a `boolean` as XML Schema writes one, `true`, `false`, `1`
or `0` in lower case, the rule BPMN gives its own boolean attributes, and reports and
drops anything else. A `long` is ASCII digits with an optional sign. A repeated
structure flags a record whose trimmed key an earlier record already has, which the
parser drops. Save sends the diagram whatever the fields flag, and the parser reports
what it drops, as for any other problem. A repeated structure whose `keyParameter` names
no single-valued field is shown read-only, with a warning: the parser stores none of it.
The panel matches element names exactly, as the parser does: a vocabulary's
`bpmn:serviceTask` matches, `bpmn:ServiceTask` does not.

Each parameter is stored in the JCR type its `dataType` says: text, a reference or a
principal as STRING(S), a boolean as BOOLEAN(S), a whole number as LONG(S). The parser
validates as it stores, and reports each of these problems:

| Problem | When | Stored? |
|---|---|---|
| Required parameter missing | `minValues` is at least one and the diagram gives nothing | No; the node type's default stands |
| Required parameter unstorable | `minValues` is at least one and every value given is dropped | No; the node type's default stands |
| Too many values | More values than `maxValues` allows | Yes; a single-valued parameter keeps the first |
| Too few values | Fewer values than `minValues`, but at least one | Yes |
| Value not offered | A value outside the parameter's `wf:ParameterOption`s | Yes |
| Wrong shape | A `boolean` other than `true`, `false`, `1` or `0`; a `long` that is not ASCII digits with an optional sign, or does not fit | No; that value is dropped |
| Written in the other place | Inside an extension element, a single value written as child elements, or a list or a structure written as an attribute | No; it is not read |
| Missing reference | A `reference` names no node that exists | Yes |
| Reference of the wrong type | A `reference` names a node whose primary type and mixins are none of them the declared `referenceType` or a subtype | Yes |
| Misplaced structure | A `structure` declared at an `xmlLocation` other than `extensionElement`, or on an element with no extension element | No |
| Keyless repeated structure | A repeated `structure` whose `keyParameter` names no single-valued field | No |
| Record without a unique key | A record of a repeated structure with no key, or with the trimmed key of an earlier record | No; that record is dropped |
| Property declared differently | The holding node's type declares a property of the parameter's name in another type or cardinality, which Oak would accept through the residual definitions every flow node has | No |
| Property not allowed | The holding node's type allows no such property, named or residual, as a strict record type may not allow its key; Oak would refuse the whole save | No |
| Record type unwritable | A structure's `jcrNodeType` is not registered, is abstract or a mixin, or has a mandatory child node or property besides its primary type that it does not autocreate | No |
| Structure not allowed | The holding node's type declares no child of the structure's name and type, by name or residually | No |

A mandatory item the type autocreates, as every `data:EntityPart` subtype does
`sling:resourceType`, does not count. Every one of these is reported through the same
problem log as a bad element, naming the parameter and the element. Parsing then carries
on. A diagram that says something impossible costs at most the values it got wrong,
never the save. **Fixed `jcrProperties` are applied after parameters and win over
them**, so a handler's own `handler` property is never something a diagram could
overwrite by declaring a parameter of the same name.

**A per-handler vocabulary entry ships with the handler's own module**, matched on the
extension element named after the handler, at `priority: 10` over the generic
`ServiceTask` entry's `0`. `RecordReview.json` is under `modules/submissions`,
`CopyContent.json` under `modules/workflows`, and so on. The generic entry declares
`handler` and `subject`, both `attribute`s, and is what a service task falls back on
when it carries no extension element that a per-handler entry matches. Matching never
reads `iap:handler`: a task that names `recordReview` there without an
`<iap:recordReview>` element is a generic service task, so none of RecordReview's
parameters are read or checked. The parse reports such a task, since a handler with an
entry of its own would run unconfigured, and reports any other IAP attribute it carries
as one no parameter reads. A call activity is a BPMN element of its own rather than a
configured service task, so its `CallActivity` entry fixes the `callActivity` handler
and carries `message` as an attribute.

**Adding a kind of node is normally a vocabulary entry, not a node type.** A user task
and a service task are both plain `wf:Activity` nodes, told apart by the entry they
point at. Only distinctions the engine has to make structurally get a node type of their
own:

| Distinction | Where it lives | Why |
|---|---|---|
| User task vs. service task | Vocabulary | Both are work to be done; only the doer differs |
| Timer vs. message start event | Vocabulary | Both start the workflow; only the trigger differs |
| Exclusive vs. parallel gateway | Node type | The engine routes one token or all of them |
| Event-based gateway | Node type | It waits instead of evaluating, unlike every other gateway |
| Boundary vs. free-standing catch | Containment | Same event; only where it is stored differs |
| Terminate vs. ordinary end | Property | Same node, but it ends the instance rather than a branch |

### Self-documentation

`/WorkflowTypes` carries `doc:Documented`, so its catalogue is served at
`/WorkflowTypes.doc.json` and `/WorkflowTypes.doc.md` ([autodoc](autodoc.md)). The
visual BPMN editor's properties panel reads that JSON to tell what a selected element is
and which fields to offer for it, grouped by each entry's `category`. Each item carries
the `xmlElement`/`xmlChildElement`/`xmlExtensionElement` it stands for, the
`jcrNodeType` it is stored as, and its `parameters`, each with the `label`,
`description`, `dataType`, cardinality and options a field needs, and the `xmlLocation`
and `xmlPath` it is written at. A structure also carries its `keyParameter`, and its
fields as `parameters` of its own. **The shape of that output is a contract** the editor
depends on.

An entry's `category` is `[element type, group]`. The catalogue lists the entry once,
under its element type, and serves the group as `group`. An entry declaring no category
falls under the element type its `xmlElement` names, so `bpmn:serviceTask` gives Service
Task. The panel's **Type** field holds the entry the element means. Opened, it lists every
entry the element can be changed to, under the entry's group, or its element type when
it has none. Service tasks are grouped by domain, such as Content or Workflows. Events
and gateways have no group: their label names what tells them apart, such as Message or
Timer. The list offers only entries of the element's family: activities, start events,
intermediate events, end events or gateways. It leaves out an entry that another always
outranks, since an element changed to it would read as the other. An entry flagged
`abstract` is offered nowhere: not in this list, the step picker, the palette or the
replace menu. It stands for an element that does nothing until it is given another type:
the plain Task, the generic Service Task, and the plain intermediate catch and throw
events. An element already drawn as one still reads as it.

Picking an entry of another element type replaces the BPMN element, in one undo step.
Replacing an element keeps its IAP attributes and the extension elements of other
namespaces, such as a start condition, and an event's `cancelActivity` or
`isInterrupting`. A boundary event or a sequence flow keeps its element type, though a
boundary event's Type field can swap the event definition it carries. An element no
entry describes says that the process cannot be activated with it; a note, group, data
object or lane is named plainly, since the parse skips those. A parameter with more than
eight options is a search. [`/WorkflowTypes.doc.json`](#self-documentation) lists what
the running system offers.

### Runtime

A workflow lives **inside the thing it drives**, so it is found, secured and deleted
along with it:

```
/Submissions/ab/cd/ef/abcdef12-…    sub:Submission        (wf:WorkflowAttachable)
└── wf:instances                    wf:WorkflowInstances  autocreated, IGNORE
    └── review                      wf:WorkflowInstance   workflowVersion, status, startTime, endTime
        ├── t1                      wf:WorkflowToken      currentNodeId
        ├── requestedDays           wf:Variable           dataType, longValue
        └── approve_1               wf:TaskInstance       taskDefinitionId, label, assignee, status,
                                                          outcome, outcomeOptions, actionLabel,
                                                          performers
```

A **token** is one branch of an execution and where it has got to. Tokens are the whole
of a workflow's runtime state: an incoming event is only acceptable when a token rests
on a node that catches it.

A **variable** is named by its node name, so looking one up is a child lookup, and its
value lives in the typed property its `dataType` names, so the repository indexes it as
what it is.

An instance is a **part** of what it drives, and a task a part of its instance: neither
exists without its owner, and nothing references, versions or identifies one. That is
what lets a guard read the host, since a condition walks from an instance or a task to
its enclosing entity. A **task instance** still has a node type of its own, because
"what is on my desk" is a query over task instances, not a walk of every running
workflow. Its `status` says the task is over and its `outcome` says how; gateways route
on the outcome.

Anything workflows can run over carries the `wf:WorkflowAttachable` mixin, which
autocreates the container:

```
[sub:Submission] > data:Entity, wf:WorkflowAttachable

[wf:WorkflowAttachable]
  mixin
  + wf:instances (wf:WorkflowInstances) = wf:WorkflowInstances AUTOCREATED IGNORE
```

which gives `Submission.getWorkflowInstances()` — a list, since one thing may have
several workflows running over it at once.

**`IGNORE` is load-bearing.** Every `data:Entity` is `mix:versionable`, and a workflow
lives inside one. Under the default on-parent-version setting, checking in a submission
would copy its live workflow into version storage, and restoring an earlier revision
would roll the workflow back with it: an editor reverting a typo would quietly
un-approve a proposal.

Living inside the resource has three consequences:

- **One ACL surface.** Workflow state inherits the submission's permissions. Hiding
  assignees, variables or deadlines from the submitter needs a restriction on the
  container, which is `rep:AccessControllable` for that purpose.
- **The engine writes as the `workflows` service user**, since it moves tokens for
  people who often have only read access to the submission.
- **Deleting the submission deletes its workflows.** A record that must outlive it
  belongs in [history](history.md).

### Events over HTTP

A `POST` to a resource under workflow control is a domain event, with the request
parameters as its payload (`:`-prefixed ones excluded). The event is the target's
default — `create` on a homepage, `save` on an entity, `complete` on a user task —
unless a selector names one: `POST /Schemas/x/1.0.activate.json` sends `activate`. The
default follows the resource type hierarchy rather than a list of paths, so a homepage a
later module adds is covered without the servlet learning about it. A POST carrying a
Sling `:operation` is refused with a 400, since it would otherwise arrive as an empty
event. Such a resource is removed by its `delete` event, where its workflows take one.

The types under workflow control are the `targetResourceType` of every system workflow
version, active or not, plus `wf/TaskInstance`. `WorkflowEventServlet` is bound to
exactly those, with any extension, and `WorkflowEventServletRegistrar` rebinds it
whenever `/SystemWorkflows` changes, so a module brings a type under control by shipping
a system workflow for it.

**An unbound type is open to direct writes, silently.** A POST to a type the servlet is
not bound to does not 404: it reaches the Sling POST servlet, which does what it is told
— a `title` sent to an unbound homepage sets that property on the homepage. A bound type
with no definition waiting answers a clean 409 instead, so anything a workflow is meant
to manage needs a system workflow for its type whether or not its real definitions exist
yet.

The `.import` extension bypasses the engine, forwarding the request to the Sling POST
servlet. The repository still decides who may write, and on content the engine manages
only an administrator can, so it serves for importing content by hand, as
`tools/dev/test-data/generate-test-data.sh` does with `POST /Schemas.import`.

### Asking without sending

The engine answers two questions about an event without it being sent, deciding exactly
as sending it would:

- **`getAvailableEvents(resource)`** — which events the asking user could send to the
  resource in its current state. On a task, the event that completes it while it is open
  and its `performers` admit the user: `complete`, or the message a catching event waits
  for. Anywhere else, the message of every system start event for the resource's type
  whose guard holds and whose `performers` admit them, and each message a task on the
  resource waits for from the user, with its `message.` prefix. Over HTTP it is the
  `events` serialization processor, off by default: `GET
  /Schemas.1.simple.events.json` adds `@events` to the homepage and to each schema, so a
  listing learns its rows' actions in one request.
- **`findApplicableWorkflow(resource, event)`** — which system workflow would handle an
  event, to read what sending it would do. It is chosen through the engine's own
  session, since a guard may read content the user cannot, and returned through the
  user's. `null` means nothing would take the event from this user.

Available means the engine would take the event, not that it will succeed: the payload
can still be invalid, and a step can still refuse. Two workflows competing for one event
make either question fail with a `WorkflowDefinitionException`.

### Built-in service tasks

A few handlers are the engine's own, because what they do is generic. Each acts on what
the execution has created, once it has created something, and on the target otherwise.

| `handler` | Configuration | Does |
| --- | --- | --- |
| `createEntity` | `entityType` | Creates an entity of that type under the target, named by camel-casing the event's `title` with a numeric suffix on collision, and reports its path in `createdPath`, which the servlet answers with a `201` naming it |
| `callActivity` | `message` | Runs the system workflow waiting for that event on the host, before carrying on |
| `startWorkflow` | `workflowFrom`, `replaceActive` | Starts the content workflow a chain of references leads to, and runs it to its first wait; with `replaceActive`, after cancelling any instance of it still active on the host |
| `addTag` | `tag`, `replaceExisting` | Places the tag; with `replaceExisting`, in place of the host's own tags sharing any of its categories |
| `removeTag` | `tag` | Removes the tag |
| `checkValid` | — | Refuses the event with every problem the applicable `ValidityCheck`s report |
| `updateContent` | `fields` | Applies the event's `patch` to the listed fields |
| `createContent` | `types`, `nameFrom`, `namePattern`, `nameHint` | Creates content of the event's `type` in the target |
| `moveContent` | `within` | Moves the target into the event's `parent`, or reorders it within its own |
| `renameContent` | `namePattern` | Renames the target to the event's `name` |
| `replaceContent` | `child`, `nodeTypes` | Replaces a child with the tree the event gives as `content` |
| `copyContent` | `sourceType`, `skipProperties`, `dropTagCategories` | Copies what the event's `source` holds |
| `addLink` | `linkType`, `to`, `linkLabel`, `labelFrom`, `uniqueLabel` | Links to the content the event names in its `to` entry |
| `removeLinkByLabel` | `linkType`, `labelFrom` | Removes the links of that type with the label the event gives |
| `assignSerialNumber` | `series`, `prefix`, `digits`, `property` | Gives the host a serial number such as `IA-00042`, in `serialNumber` or the `property` named: the prefix, if any, then the next number of the series, zero-padded to `digits`; a host with a value there keeps it |

`assignSerialNumber` takes its numbers from the series the activity names, through the
[counters](counters.md) module. The series names the count and the prefix only formats
the number, so workflows sharing a series share one count whatever their prefixes. Two
deliveries numbering at once conflict when committed, and the engine runs the loser
again on the winner's count.

A call activity, BPMN's `bpmn:callActivity`, hands work on to another workflow and waits
for it to finish, by sending the event named in its `message` to the host with the
triggering event's payload. That is how system workflows build on each other:
`createSchema` creates a schema and sends it `createVersion`, whose own workflow creates
the first version and tags it. The called workflow runs in the same JCR session and
commit, so either both happen or neither does. Its event is matched, guarded and
authorized as if the user had sent it, and the caller is still answered with what the
calling workflow created. Calls nest at most `MAX_SENT_EVENTS_DEPTH` (10) deep.

`startWorkflow` is the equivalent for content workflows. It starts an instance on a
newly created host, inside the calling workflow, and runs it until it first has to wait:
at a user task, at a catching event waiting for a message, or at an end event if nothing
needs anyone. `workflowFrom` names the workflow version as a chain of reference
properties from the host — for a submission, `schemaVersion/workflow`, its schema
version and then that version's workflow. Naming the chain rather than hard-coding it
keeps the workflows module from knowing what a submission is. A chain that breaks off or
does not end on a workflow version starts nothing, which is not an error; a missing
`workflowFrom`, an inactive version, or one without exactly one start event is a
definition error. With `replaceActive` set to `true`, any instance of the same workflow
still active on the host, whatever its version, is cancelled first: its tokens go, its
open tasks are cancelled, and it stays on the host with the status `cancelled`. A
version that cannot start cancels nothing.

The tag tasks make a lifecycle content: a transition is a guarded event followed by an
`addTag` with `replaceExisting`. They may place and remove `system` tags, and touch only
tags placed on the host itself, never inherited or computed ones.

`checkValid` asks every `ValidityCheck` (`io.uhndata.iap.validation.spi`) that applies to
the target what would stop it moving on, and refuses with all of it at once. Activating
or trialling a workflow version runs it, and so does publishing a schema version. The
workflow checks require exactly one start event, no parse problems, and of a system
workflow a `targetResourceType`, a named message start and no user task. A module
protects what it adds by registering another check.

### Editing content

`updateContent` changes content from the JSON object in the event's `patch`: a key left
out is left alone, `null` or blank removes the property, and anything else is its new
value — a list for a field holding several, and the path of the target node for a
reference. Only fields the activity lists may change, and of those only fields the
target's node type declares by name, not through a residual definition. The declaration
says whether a field is mandatory, single or multiple, and whether it holds text, a
whole number, a number, a boolean or a reference; the patch must match, and a field of
any other type cannot be edited. One activity can therefore serve several types, each
keeping to its own fields.

Each listed field may carry a `label`, a short `help`, `multiline`, and for a reference
the `referenceType` it must point at and the `referenceRoot` it must be under, plus
three rules the patch is held to:

- **`choices`**: the values the field may take, as child nodes named by their value (or
  giving it as `value`), each with an optional `label`.
- **`appliesWhen`**: `{ "property": "dataType", "values": ["long", "double"] }`, the
  field applying only while that other property holds one of those values, as the patch
  leaves it. Setting a field that does not apply is refused, and a field that stops
  applying loses its value unless it is mandatory.
- **`unique`**: no two siblings of the same type may hold the same value in the field.

```json
"fields": {
  "jcr:primaryType": "nt:unstructured",
  "dataType": {
    "label": "Answer type",
    "choices": { "text": { "label": "Text" }, "long": { "label": "Whole number" } }
  },
  "minValue": {
    "label": "Lowest value",
    "appliesWhen": { "property": "dataType", "values": ["long", "double"] }
  }
}
```

The whole patch is checked before anything is written. The `fields` serialization adds
`@fields` to content an update would change: the fields the requesting user's `update`
would accept there, with everything the activity says about them and what their
declarations say (`kind`, `multiple`, `mandatory`, `default`), read from the activity of
the workflow that would run. `FieldsDialog` (`frontend-commons`) is the editor built on
it, applying the same `appliesWhen` as values change.

A workflow version may carry a `notice` for the people who send it events, as its
`description` is for whoever maintains it. The `fields` serialization adds the notice of
the update that would run as `@notice`, so where guarded updates split a lifecycle a
page shows whichever applies without knowing the states:

```json
"v1": {
  "jcr:primaryType": "wf:WorkflowVersion",
  "notice": "Only the wording of this version can be corrected. Anything else needs a new version.",
  ...
}
```

`createContent` adds content of the event's `type` inside the target. The type must be
one the activity lists and one the target's type declares it holds, through a child
definition naming that type (`+ * (sch:FormItem)`); the catch-alls every `sling:Folder`
inherits, and definitions requiring no more than `nt:base`, only tolerate children. The
new node takes the `name` the event asks for, which must be free and allowed, and is
otherwise named from the first words, without accents, of the first `nameFrom` field the
patch gives, falling back on its type's name. `namePattern` is the rule a name must
match and `nameHint` says it in words; a listed type may give its own of each, and one
listed with `named` false refuses any name asked for. A listed type with no `nodeType`,
or one that does not exist, is offered nowhere and recorded as an error. New content
starts with only what its type sets itself; an `updateContent` after it fills it in from
the same patch, and refuses a patch leaving out a mandatory field its type gives no
default.

The `creatable` serialization adds `@creatable` to content a `create` would add to: each
type the requesting user could create there, with its `label`, its `fields` as in
`@fields` including their defaults, the `defaultName` it takes when nothing else names
it, whether it is `named`, and its `namePattern` and `nameHint`. The frontend's
`suggestName` makes names from text the way `createContent` does.

`moveContent` moves the target, with everything under it, into the event's `parent`, or
within its own parent when there is none, so the same task moves and reorders. It takes
a free name when its own is taken at the destination. It refuses a parent that does not
hold the target's type (by the same rule as `createContent`), a move into itself, and,
with `within` naming a resource type, a move out of the nearest ancestor of that type,
such as the schema version a question belongs to.

`renameContent` gives the target the event's `name`, keeping its place among its
siblings. The name must be valid and match `namePattern` when there is one, and a name a
sibling already has is refused rather than replaced by a free one. Both moves and
renames go through the `ContentMover` service (`java-utils`), which first lets each
`MoveParticipant` update whatever names the content by path: the conditions module turns
`answer` operands naming a moved question by path into ones naming it by identifier. The
new path is what later steps act on, and what the event is answered with.

Creates and moves place content before the sibling named in `before`, or else last.
`before` names a sibling, never a path; the order is the parent's, reported by the
`order` serialization (see [json-serialization.md](json-serialization.md)).

`replaceContent` writes a structured child, such as a condition, in one step. The
event's `content` is a JSON tree — properties as keys, children as objects named by
their keys, each node's type in `jcr:primaryType` — and `null` removes the child. Each
node's type must be concrete and listed in `nodeTypes`, or a subtype of a listed one,
and its parent must be able to hold that type under that name, by the parent's child
definitions for that name, or else for any name. The tree must give every mandatory
property and child its types do not create themselves; a child a type creates, such as a
condition's `operandB`, is replaced by the tree's when it gives one. Values are stored
as JSON gives them — text, whole numbers, decimals, booleans, or a list of one kind —
and converted when a declaration requires another type, such as a date. The whole tree
is checked before it replaces what was there.

`copyContent` starts something as a copy of something else, e.g. a schema version from
another, through the `ContentCopier` service (`java-utils`) in the engine's commit.
Names, types, order and binaries are kept; references inside the copy point at the
copies and references outside are kept; protected properties and modification stamps are
left out. `sourceType` refuses any other kind of source, `skipProperties` leaves out
properties of the source node itself, and `dropTagCategories` leaves out its tags in
those categories. A module leaves out what does not belong in a copy, or adjusts it,
with a `CopyParticipant`: the tags module leaves out computed tags, the
links module the links whose type is not `copied` ([links](links.md#copies)), and the
conditions module repoints `answer` operands naming a question by UUID at its copy.
Without a `source`, it does nothing.

`addLink` links what the execution acts on to the content the event names in its `to`
entry, with a link of `linkType`. An event naming nothing links nothing, unless it has
to give the link's label. That is how a copy says where it came from:
`createSchemaVersion` links a version made as a copy to its source with a `copiedFrom`
link, a type the [links](links.md) module ships. That type is not `copied`, so a copy of
the copy names only its own source.

The link's label is what the event gives in the entry `labelFrom` names, or else the
fixed `linkLabel`, if any. With `uniqueLabel`, a second link of the type with the same
label is refused, whatever its case. Nothing can be linked to itself.

`removeLinkByLabel` removes the links of its type with the label the event gives in the
entry `labelFrom` names, wherever they lead, and refuses the event when there are none.
The label is compared exactly. `offerSchemaFollowUp` and `withdrawSchemaFollowUp` use
the two to keep the [follow-ups](dossiers.md#follow-up-link-types) a schema offers.

## Managing workflows

Workflows are authored in the administration console, under `/admin/workflows`. A URL
there carries the repository path of what is being looked at, so one set of pages serves
the workflows of any homepage:

| URL | Page |
|---|---|
| `/admin/workflows` | Redirects to `/admin/workflows/Workflows`, the default homepage's listing |
| `/admin/workflows/SystemWorkflows` | The workflows stored in one homepage, a tab per homepage beside it |
| `/admin/workflows/Workflows/review` | One workflow: its properties, and its versions with their actions |
| `/admin/workflows/Workflows/review/v2` | That version's diagram, editable on a draft and read-only otherwise |

**Every prefix down to the homepage is a page**, so dropping a segment moves up to what
contained it. Since homepages are found by node type at any depth, a path's meaning is
counted from its homepage — below one it is always homepage, workflow, version — so
resolving a URL needs the list of homepages, which `GET /Workflows.homepages.json` gives
and the console fetches once per page load. Nothing below a homepage is a reserved name,
and a URL that places nowhere names nothing.

The console registers a single view, `/admin/workflows/*`, whose page works out what a
URL addresses and names its breadcrumbs with `usePageCrumbs`: a workflow's trail reads
`Administration / Workflows`. A workflow's page is headed by its title and whether it
runs. A version's page is headed by its workflow's title, under a line with the
version's label and lifecycle. Its description is under "More details", and a draft's is
edited in its row of the workflow's version list, or through its Edit properties action.

**A version's page edits it where the server offers its `save` event**, which is on a
draft, and shows it read-only otherwise. The page is a [workspace
page](ui-extensions.md#page-shell): its heading, with the lifecycle chip, the
description and the version's actions, is in the app bar, and a back arrow to the
workflow stands in for the breadcrumb trail. The read-only view is a different bpmn-js
class, a `NavigatedViewer` rather than a `Modeler`: it pans and zooms with no palette,
context pad or editing behaviour, and has no controls. In the editor, **Save** sits in
the canvas's bottom left corner, under the palette, and Ctrl+S (Cmd+S) also saves.
Leaving with unsaved changes asks first. The version's actions are disabled while there
are unsaved changes, because a lifecycle change rebuilds the canvas.

**The properties panel** opens when an element is selected. From the `lg` breakpoint it
sits beside the canvas, as tall as it, and scrolls on its own. On a narrower screen it
lies over the canvas's right edge, stopping above the bpmn.io logo, and a tab folds it
away. Its **Type** field changes what the element means, as [the
vocabulary](#the-vocabulary) describes, and the fields below it hold that entry's
parameters.

**The modeler offers to add only what the vocabulary gives a meaning**, plus text
annotations, and never an `abstract` entry. The palette holds the hand, lasso and
connect tools and a start event. Every other step is added from one already drawn: the
**+** beside a selected step appends after it, and the one beside a selected sequence
flow inserts between the two steps it joins. Both open a searchable list of the
vocabulary's entries under their groups. Inserting moves what lies beyond the flow along
when the step would not fit. The list leaves out what cannot go there, such as an end
event inside a flow, or anything but a wait after an event-based gateway. A selected
task also has **Attach event**, which opens the same list cut to the boundary events,
such as a timer deadline. The event goes on the task's bottom edge, in the first free
place from the right.

The replace menu drops every element without a meaning. An event counts only in the
kinds an entry names, such as a timer start event. A conditional flow is never offered,
since the server refuses a `conditionExpression`.

The buttons are extensions, not part of the pages: a workflow's own on
**`WorkflowActions`** (`wf/workflow/actions`), beside its title, and each version's on
**`WorkflowVersionActions`** (`wf/workflowVersion/actions`), in its row and beside its
title on its own page. Six ship with the module: edit properties, start trial, activate,
return to draft, retire, and draft a copy. Each is offered exactly where the server
offers its event. Another needs an `ext:Extension` and an asset built by its own
module's `assets.config`; an extension naming an asset that was never built is dropped
without a word.

**Every action is a system workflow, not a write.** Each is a domain event posted at the
thing it concerns and run to an end event in one commit, so the console writes no node
itself:

| Request | Event | Definition |
|---|---|---|
| `POST /Workflows.create.json` | `create` | `createWorkflow` |
| `POST /SystemWorkflows.create.json` | `create` | `createSystemWorkflow` |
| `POST <workflow>` | `save` | `saveWorkflow` |
| `POST <workflow>.createVersion.json` | `createVersion` | `createWorkflowVersion` |
| `POST <version>` | `save` | `saveWorkflowDiagram` |
| `POST <version>.saveProperties.json` | `saveProperties` | `saveWorkflowVersion` |
| `POST <version>.activate.json` | `activate` | `activateWorkflowVersion` |
| `POST <version>.startTrial.json` | `startTrial` | `startWorkflowVersionTrial` |
| `POST <version>.returnToDraft.json` | `returnToDraft` | `returnWorkflowVersionToDraft` |
| `POST <version>.retire.json` | `retire` | `retireWorkflowVersion` |

Drafting a copy is `createVersion` on the workflow with the version's path as `source`:
`createWorkflowVersion` creates the version, `copyContent` copies the source into it,
keeping the new version's own label, and it is tagged a draft.

Below a homepage, everything is reached by node type — `wf/WorkflowDefinition` and
`wf/WorkflowVersion` — so the same requests manage system and content workflows. The two
homepages differ only in having their own `create` definition, since a version's
`targetResourceType` names one type and the only type both homepages share is shared by
every entity homepage, `/Submissions` included.

Doing this through definitions buys three things:

- **Who may do each action is `performers` on its start event**, editable per
  deployment. That is why the lifecycle has four definitions rather than one: separate
  ones can let an author return their own trial to draft while only an administrator
  activates.
- **The lifecycle is content.** Each move's guard says which tags it applies to, and its
  `addTag` what the version becomes; a new state is a new definition, not Java. A move a
  version is past is not offered, and refused with a 409 if sent anyway.
- **Each action can grow without touching the platform**: a validation step or another
  service task on the definition, or a message event that tells people.

Three actions are more than one write, which is why a run commits once:

- **Activating** is `checkValid`, `retireActiveVersions`, then `addTag active`, so no
  moment exists at which two versions both claim to be current.
  `activateWorkflowVersion`'s own version lists `retire` in `protectedFrom`, which
  `retireWorkflowVersion`'s guard excludes: retired, it would leave nothing able to
  activate anything again.
- **Creating a workflow** is `createEntity`, then a `callActivity` sending
  `createVersion` to it, so a first version is made exactly as every later one, and the
  workflow and its first draft arrive together or not at all. The request carries the
  title and the first version's label, description and diagram; it is answered with the
  workflow.
- **Opening or drafting a version** stores its diagram in the same run, as a `bpmn.xml`
  payload part or copied from the source. A direct POST could not: Sling creates the
  node a file part's path implies before applying `jcr:primaryType`, so a combined write
  leaves a `sling:Folder` behind.

**A diagram is parsed wherever it is saved.** `BpmnXmlSyncEditor` recognizes a workflow
tree by what its root holds rather than by its name: every workflow homepage autocreates
a protected `childNodeType = wf:WorkflowDefinition`, so `/SystemWorkflows` and any
homepage a deployment adds are covered. `GET /Workflows.homepages.json` asks the same
question to choose the console's tabs, so a tree that can be listed is exactly a tree
whose diagrams are parsed.

`bpmnAuthoritative` says whether a version's diagram owns its flow nodes, and defaults
to true. The editor reparses an authoritative version's diagram whenever its bytes
change, replacing the graph. A version set to false keeps its hand-written graph
whatever diagram arrives, because BPMN cannot yet carry everything such a graph holds.
A copy takes the flag and the record of the last parse from its source, so a copied
graph is left as it is rather than reparsed, and a hand-written graph stays hand-written.

**A diagram saved while the editor is not running is parsed later.** Initial content can
load before the editor registers, since the order varies from one start to the next, and
a bundle update can stop the editor while content reloads. `BpmnXmlReconciler` looks for
authoritative versions whose `bpmnXmlParsedHash` is missing or does not match their
`bpmn.xml`. It scans two seconds after the editor is registered, and again after the
framework has started. In one commit it clears each one's `bpmnXmlParsedHash` and gives
it a new `revision`, which makes the editor parse its diagram. A new `revision` alone
parses nothing while the hash matches. A checked-in version is checked out for that
commit and checked back in after it, whether the commit succeeds or not, so it stays
read-only and its history records the flow nodes the parse derived. A version that
cannot be read is recorded in the error log and skipped.

Oak adds the editor to its commit hook when it hears that the editor's provider is
registered. The framework tells Oak and the reconciler in no fixed order, so the
reconciler's first commits can miss the editor. A commit can also fail, as when a
workflow event changes the same version first. Versions left unparsed are looked for
again ten seconds later, up to six times.

**A vocabulary change reparses the versions it affects.** A parse can run before an entry
it needs has loaded, since each module ships its own, and an administrator can edit an
entry later. The reconciler therefore also scans two seconds after any change under
`/WorkflowTypes`, so that a module loading its entries one by one causes one scan. For
each element kind in a version's `bpmnXmlElements` it works out which entries a parse
would consult now. The version is stale when those differ from its `bpmnXmlVocabulary`:

- an entry it uses was changed. Any edit counts, a new description included, since an
  entry is recorded with a hash of its content. Oak refuses to remove an entry while a
  flow node refers to it.
- an entry now matches an element that had none, or matches it better than the one used.
- an entry passed over as unusable was changed or removed. An entry is unusable without
  a `jcr:uuid`, or a `jcrNodeType` that a flow node or sequence flow can have.
- the entry of a handler that a generic task names in `iap:handler` was added, changed
  or removed, since the parse reports such a task.

A version the change does not affect is left alone, even one tagged `invalid`, since
parsing it again would find the same problems. A version whose last parse threw
consulted no entries, so the vocabulary has no bearing on it; unless its diagram is
malformed, every scan has it parsed again. The comparison needs no memory of the change
itself, so the scans at startup also find what changed while the reconciler was not
running. A parse also depends on the registered node types, and a reference parameter
resolves against content outside `/WorkflowTypes`. A change to either reparses nothing.

Saving a workflow's title, or a draft version's description, goes through the
`saveProperties` handler, which writes only what
the activity's `editable` list names and refuses what its `required` list says must
arrive with a value. That listing is the whole of its safety: without it the handler
would write whatever a caller named, `jcr:primaryType` included.

`GET /Workflows.homepages.json` lists every entity homepage holding
`wf:WorkflowDefinition` entities **that the caller can read**, and the console gives
each a tab, listing one at a time — so each listing is a plain paged query over one
tree, and nothing hardcodes which trees a deployment has. The open tab is part of the
URL. The list is fetched once and kept while the page lives, so a homepage added
meanwhile appears after a reload; a failed fetch is not kept, the default homepage
stands in, and the console offers to retry.

The dashboard widget shows one count per homepage, read from `GET
/Workflows.adminSummary.json` — the generic entity homepage summary, which answers for
every readable peer of the homepage asked — with a "Manage workflows" action leading to
the listing.

## Sling Models

Everything above is reachable as Sling Models in `io.uhndata.iap.workflows.models`, so
callers never touch the repository directly:

```java
WorkflowVersion version = resource.adaptTo(WorkflowVersion.class);
for (StartEvent start : version.getStartEvents()) {
    FlowNode next = start.getOutgoingFlows().get(0).getTarget();
}

FlowNode resting = token.getCurrentNode();   // instance → version → node
FlowNode raisedFrom = task.getDefinition();  // a user task, or a catching event
```

The abstract bases — `FlowNode`, `Event`, `IntermediateEvent`, `Gateway`, `FlowNodeType`
— are not registered models. Each concrete subtype lists the bases it answers for in the
`adapters` of its own `@Model`, so `adaptTo(FlowNode.class)` yields the actual subtype.
That dispatch runs on the Sling resource type hierarchy, so **a new `wf:` node type
needs a `/libs/wf/<Type>/ROOT.json`** naming its parent, or it quietly stops matching.

## The engine, and system workflows

A *system workflow* is ordinary workflow content stored under `/SystemWorkflows`, and
that location is what makes it one: it describes something the platform does on its own
behalf, like turning a POST to `/Workflows` into a new workflow definition.

A module ships each system workflow as a descriptor and a `bpmn.xml` beside each
version. The descriptor holds the definition's and its versions' own properties. The
flow nodes come from the diagram, parsed as for any authoritative version. Surefire tests
read them the same way, through the `ShippedWorkflows` fixture.

```
HTTP POST /Workflows ──▶ WorkflowEventServlet ──▶ WorkflowEngine.receiveEvent(target, event)
                          (a deliberately dumb        │  find the one system workflow whose message
                           translator: builds the     │  start event catches this event on this target
                           event a selector names,    │  walk it: start ─ service tasks ─ end
                           or the target's default)   ▼  one commit at the end
                                     201 Location: /Workflows/<created>
                                     {"status": "created", "path": "/Workflows/<created>"}
```

An event that created an entity is answered with `201 Created`, naming the entity both in
the `Location` header and in the body's `path`, and any other event with `200` and
`{"status": "completed"}`. The answer is not a redirect, since a browser's `fetch` would
follow one and download the new entity's page only to learn its address.

Everything goes through the engine's single entry point, whatever channel the event
arrived on:

```java
@NotNull WorkflowResult receiveEvent(Resource target, WorkflowEvent event)
    throws WorkflowException;
```

Receiving an event answers four questions in order, each failure its own exception,
which the servlet maps to a status:

| Question | Failure | Status |
|---|---|---|
| Is anything waiting for this event here? | `NoApplicableWorkflowException` | **409** |
| May this user fire it? | `NotAuthorizedException` | **403** |
| Does the target's state allow it now? Also: it lost more races than the engine retries, or the target was deleted meanwhile | `InvalidStateException` | **409** |
| Is what it carries usable? | `InvalidPayloadException` | **400** |
| — | `WorkflowDefinitionException`, `WorkflowFailedException` | **500** |

### Who is allowed: the workflow decides

**Nobody holds rights on the content workflows manage.** There is no ACL granting users
write access to `/Workflows` or `/Submissions`: the engine reads and writes as its own
service user, and what a user may do is what the definitions say, through one mechanism
only.

A flow node names the principals it admits in `performers`:

```json
"requested": {
  "jcr:primaryType": "wf:StartEvent",
  "messageName": "create",
  "performers": ["iap-administrators"]
}
```

That is the whole answer to "who can create a workflow", editable per deployment. The
shipped bootstraps admit `iap-administrators` for `/Workflows` and `everyone` for
`/Submissions`. The rules:

- **An empty or absent list admits nobody.** Silence is never permission. The one
  exception is a boundary timer, whose empty list admits the `iap-timer` service user.
- **`everyone` means any authenticated user**, matched by name since it is a dynamic
  principal.
- **`@creator` means whoever raised the resource being worked on** — the event's target,
  or the host of the task being completed — as recorded in `createdBy`. Where nothing
  recorded one, such as on a homepage, it falls back to `jcr:createdBy`, the account
  that wrote the node.
- **`@entityCreator` means whoever raised the entity that resource belongs to**: the
  resource itself when it is an entity, or the entity above it, such as the submission a
  review was written on.
- **Every other name is resolved by the principals service**, so a group admits its
  members transitively however a deployment stores it, including a role an identity
  provider synchronises with no group node.
- **Administrators pass regardless**, as they bypass access control in the repository,
  so one bad definition cannot lock out the people who could repair it.

Because the engine is privileged, *nothing downstream refuses an actor who passed the
check*: a handler that wants to treat something as forbidden has to say so itself. An
access denial from the repository means the engine's own service user is short of rights
— a deployment fault, and a **500**.

`jcr:createdBy` on what the engine creates names the service user, so the human is
recorded separately, in `createdBy`.

Users get `jcr:read` on the homepage nodes `/Workflows` and `/Submissions` themselves,
restricted by node type so nothing below is included, because Sling resolves the
posted-to resource before dispatching: an invisible `/Submissions` would answer 404
before any workflow could decide. `/SystemWorkflows` gets no such grant.

**System workflows run to quiescence inside the request and persist no instance.** So a
system workflow must be *straight-through*: no user tasks, no mid-process catching
events, exactly one arc out of every node it passes. A definition that would have to
wait is rejected as broken (**500**). Everything a run changes lands in one commit, so
an event either fully happens or does not happen at all.

### Service tasks and the handler SPI

```java
// ServiceTaskHandler
@NotNull String getName();
        void   execute(WorkflowTaskContext context)
                   throws WorkflowException, PersistenceException;

// WorkflowTaskContext — what a handler is given
Resource         getTarget();
String           getActor();
WorkflowEvent    getEvent();
Activity         getActivity();
Object           getVariable(String name);
void             setVariable(String name, Object value);
ResourceResolver getResourceResolver();
void             sendEvent(Resource target, WorkflowEvent event);
void             startWorkflow(Resource host, WorkflowVersion version);
void             replaceWorkflow(Resource host, WorkflowVersion version);
void             recordRole(Resource resource, String role);
void             afterCommit(Runnable work);
void             onRollback(Runnable action);

// ExecutionHost, Payloads — reading a task's input the way the built-in handlers do
static Resource        ExecutionHost.of(WorkflowTaskContext context);
static String          Payloads.text(WorkflowEvent event, String name);
static String          Payloads.requireText(WorkflowEvent event, String name, String complaint);
static EventAttachment Payloads.attachment(WorkflowEvent event, String name);
```

Service tasks are implemented as a `ServiceTaskHandler`: the activity names its handler
in `handler`, and its other properties are the handler's configuration. The handler's
own vocabulary entry names, types and validates them, so a handler reads them off the
activity, `activity.get("name", Type.class)`, as any Sling Model reads a `ValueMap`.
This is how a project plugs its own behavior into a workflow without touching the
platform. Handlers write through the context's resolver and never commit — the engine
owns the transaction — and pass results through execution variables
(`context.setVariable(...)`), which is also how they reach the channel that fired the
event. `sendEvent` and `startWorkflow` ask the engine for more within the same execution
and commit; the built-in `callActivity` and `startWorkflow` handlers are thin over them.
`recordRole` names, for the [history](history.md), the part a resource played in the
step, such as `retired`; what changed is recorded without it. It also gives the
resource's entity a new `revision`, so a step that changes an entity other than its
target names it there. `afterCommit` leaves other work for once the delivery has
committed. It is for work that is low-risk, not critical and not expected to fail, and
that either needs the commit to have happened or cannot be undone. For example:

- incrementing a metric, which writes through a session of its own;
- sending an email or a chat message, which cannot be taken back. The engine sends a
  delivery's notifications this way;
- calling another system, such as a webhook, to tell it what changed;
- starting a background job that reads what the delivery wrote, which it cannot see
  before the commit.

Work left by a delivery that fails, or by an attempt retried after a conflict, never
runs. Work that fails is recorded against the step that left it, nothing retries it, and
the rest still runs. Work the workflow cannot do without belongs in the delivery itself.

`onRollback` is its twin. It registers an action that undoes a side effect of the step
when the delivery does not commit: after a delivery that fails, and after an attempt
lost to a conflict, before the retry. A delivery that commits never runs it. The action
runs after the delivery's writes are reverted, so it cannot rely on them. Only an effect
that persists without the commit needs one; Oak drops plain repository writes with the
rest. The actions run last registered first, including those of the workflows a sent
event ran. One that fails is recorded against its step, and the rest still run.

A checkout is such an effect. It takes effect at once and survives a revert, and a step
cannot check the node back in itself, since a check-in refuses pending changes.
The step registers one action calling `VersioningUtils.checkIn` with both `afterCommit`
and `onRollback`, so the node is checked back in whether the delivery commits or not.
It does so only for a node it checked out itself: `VersioningUtils.checkOut` returns
`null` for one that was writable already.

Two helpers keep a module's handlers consistent with the built-in ones in
`internal.handlers`. `ExecutionHost.of` is what a task acts on, as its activity answers
through `FlowNode.actsOn`: what an earlier step of the run created, or else the target, which is how `createEntity` followed by `addTag`
tags the entity it just made. A node whose `subject` is `target` acts on the target even
after a creation; `created` says the default out loud. Activation refuses any other value. `Payloads` reads one payload entry: text trimmed, with
blank counted as absent, or an uploaded file.

A handler that writes properties onto its target extends `AbstractPropertiesHandler`,
saying which properties the activity allows, what each may hold, and what the request
asks for. The base checks the whole request before writing anything, removes a property
sent empty unless it is mandatory, and stores a reference as a `REFERENCE`.
`saveProperties` works this way.

### Keeping what an entity derives up to date

Some values an entity holds are made from its own content, such as a submission's title
made from its answers. An `EntityRefresher` keeps one true: it says which entities it
handles, and the engine calls it on each of those that a delivery changed, after the
delivery's steps and before its commit, through the engine's session.

```java
@Component(service = EntityRefresher.class)
public class DerivedProperties implements EntityRefresher
{
    @Override
    public boolean handles(final Resource entity)
    {
        return entity.isResourceType("sub/Submission");
    }

    @Override
    public void refresh(final Resource entity) throws PersistenceException
    {
        // Read what the entity holds, and write what it derives from it
    }
}
```

| | |
|---|---|
| Which entities | The nearest entity at or above each resource the delivery changed, each once |
| What it writes | Commits with the delivery |
| A refresher that throws | Fails the delivery; one that can fail for a reason the delivery is not about records the problem and carries on |

Every content change goes through the engine, so a value kept this way is never stale,
whoever made the change. A refresher derives values and decides nothing: a rule about
what a process may do belongs in its workflow.

### Message events tell people what happened

```json
"requestApproved": {
  "jcr:primaryType": "wf:EndEvent",
  "jcr:reference:flowNodeType": "/WorkflowTypes/MessageEndEvent",
  "elementId": "requestApproved",
  "messageName": "approved",
  "template": "/libs/iap/notificationTemplates/submissionApproved",
  "recipients": [ "@creator" ],
  "urgency": "immediate"
}
```

A workflow announces what happened with a message event: a message intermediate throw
event a token passes, or a message end event it stops at. The engine turns it into a
[notification](notifications.md) about what the event acts on, as a service task would
(`subject` above), named after the message, from whoever the run acts for. A throwing
event with no message name is a milestone and announces nothing, and activation refuses
one that says who to tell without naming its message. Both kinds of workflow announce the
same way.

| Property | Meaning |
| --- | --- |
| `messageName` | What happened, which a person's notification settings key on |
| `recipients` | Who to tell, in the vocabulary `performers` uses; naming nobody tells nobody, and records a problem |
| `template` | The template folder, as [notifications](notifications.md#where-the-templates-live) describes |
| `urgency` | How soon: `immediate`, the default, `batched`, or a deployment's own |

The notification carries the delivered event's `outcome` and `outcomeNote` when it has
them, so a template can quote the reason a request was refused. Nothing is sent until the
delivery commits:

| The delivery | Notifications sent |
| --- | --- |
| commits | every one announced, in order |
| fails, or is refused | none |
| is retried after a conflict | those of the attempt that committed, once |
| sends an event to another system workflow | that workflow's as well |

A notification that cannot be sent is recorded, and never fails the delivery: what it
reports has already happened. How each person hears is the business of the deliveries the
notifications module offers it to, which is where a new channel plugs in.

### The bootstrap: creating workflows is itself a workflow

`/SystemWorkflows/createWorkflow` ships with the platform: a `create`-catching message
start event, a `createEntity` service task with `entityType = wf:WorkflowDefinition`, a
call activity sending the new workflow `createVersion` for its first draft, and an end
event, its version declaring `targetResourceType = wf/WorkflowsHomepage`. Because it is
content, a deployment can change what requesting a workflow does — add a validation
step, a notification — by editing it.

**Everything else that authors a workflow works the same way.** `createSystemWorkflow`,
`createWorkflowVersion`, `saveWorkflow`, `saveWorkflowDiagram`, `saveWorkflowVersion`,
`activateWorkflowVersion`, `startWorkflowVersionTrial`, `returnWorkflowVersionToDraft`
and `retireWorkflowVersion` ship beside it, over four handlers of their own —
`createWorkflowVersion`, `saveProperties`, `saveWorkflowDiagram` and
`retireActiveVersions` — plus the built-in ones. The workflows module manages its own
content the way it asks every other module to, and the console has no privileged path of
its own.

`/Submissions` works the same way: `/SystemWorkflows/createSubmission` and its
`createSubmission` handler ship with the *submissions* module, which contributes the
system workflows for its own homepage through the handler SPI exactly as a project
would. That handler refuses to create a submission from an inactive version, names it
by a UUID filed in the homepage's prefix tree, and sets its `schemaVersion` and `schema`
as real JCR REFERENCEs. `/Submissions/by-id/<uuid>` reaches a submission without knowing
its buckets. `/SystemWorkflows/followUpSubmission` raises a follow-up of a submission the
same way, through its `startFollowUp` handler, and its `carryOver` step then copies
into it what the submission holds for the parts their schemas link
([dossiers](dossiers.md)). In
`createSubmission`, the `fileInDossier` step after the handler opens the submission's
dossier when its dossier type says to.

`/SystemWorkflows/saveAnswers` targets `sub/Submission` itself, so filling a request in
— a `POST` to `<submission>.save.json` — is a workflow event like any other. Its handler
decides whose request it is and whether it is open to changes, and refuses a value for a
question the submitter is not shown, judged after the save's own answers are written: a
question the same save reveals is accepted, and clearing an answer always is.

The save then runs three more steps. `validateAnswers` asks every `AnswerValidator` (an
SPI in `submissions-api`) whether the answers, as they now stand, may be saved, and the
first to object refuses the whole save with a 400 carrying its reason. One of them
judges the constraints a question carries by asking every `AnswerConstraint`, another
SPI, in ascending `service.ranking`: the shipped ones check the answer count (10),
that a value is one the question offers (15), the data type of a number (20), its
bounds (30) and a pattern (40), so a bundle adding its own picks the ranking that puts
it where it belongs. `createParts`
asks every `PartCreator` to give each applicable item a part of its own — an answer for
every question shown, a document for every document requirement that applies — adding
what is missing and never removing, so an answer whose question stops applying keeps its
value. `markCompleteness` asks every `CompletenessEvaluator` to judge its own kind of
part, and places the aggregated `incomplete` system tag on the parts reported, removing
it from the rest, so the submission carries it while any part does. An answer is
incomplete while it holds fewer than `minAnswers` non-blank values, a required document
while nothing is uploaded into it; an approval never counts, since somebody else gives
it. An applicable item with no part is a fault: the evaluator records it and reports the
submission itself. The create, follow-up and attach workflows run the last two, so a new
submission starts with its parts and marks. Detaching removes every version of a document and
leaves it empty as its requirement's part, and the detach workflow marks the submission
again.

## Content workflows: the part that persists

A content workflow outlives the request, because the next thing to happen is a person
doing something. It persists as a `wf:WorkflowInstance` inside the resource it drives,
with a `wf:WorkflowToken` for each branch in progress and a `wf:TaskInstance` for each
thing somebody still owes.

Running one is always the same walk, from wherever a token rests through whatever can be
passed automatically, until it has to stop. A walk that has not settled within
`MAX_STEPS` (200) steps is taken to be going round a cycle with nowhere to wait, and
fails as a definition error:

```
POST /Submissions ──▶ createSubmission ──▶ startWorkflow ──▶ [instance created, walked to its first wait]
                                                                        │
                                             wf:instances/timeOffRequest │  token parked on fillIn
                                                                        ▼
POST …/fillIn ──▶ complete ──▶ [task closed, request marked submitted, token parked on approveRequest]
                                                                        │
                                                                        ▼
POST …/approveRequest {outcome} ──▶ complete ──▶ [task closed, gateway routed, end event reached]
```

**A user task is an activity with no handler.** The engine parks the token there and
raises a task, copying the activity's `outcomeOptions`, `actionLabel` and `performers`
onto it, with `@creator` already answered against the host, so whoever owes the decision
can see them without reading the definition. The copies describe the task; what makes a
completion lawful is still the definition. A task offering outcomes cannot be completed
without one of them, and a task offering none takes no outcome. A `complete` event aimed
at the task closes it, records the outcome, and carries the instance on.

**A catching event waits for a message.** A token reaching a catching event that
stands in the flow and names a `messageName` parks there on a task, as at a user task.
The task carries the event's `label` and its `performers`, who may send the message, and
it offers no outcomes. An event of that name aimed at the task closes it and carries the
instance on down the catching event's arc; any other event is refused. The performers
get read access with everyone else the process involves, so they can reach the task. A
catching event that names no message cannot be activated, since nothing could wake a
token there.

**A message can also be sent to the host,** for a sender that knows the resource a
workflow runs over but not where its task sits. Its name carries the `message.` prefix:
`POST <host>.message.assessmentReady.json` sends `assessmentReady`. An event without the
prefix is for the host's system workflows, so the two can never be confused. Of the open
tasks on the host waiting for the message, those admitting the sender are candidates.
Where several are, those whose `performers` name the sender come first, so an
administrator still finds the task meant for them.

| Candidates | Result |
| --- | --- |
| One | It takes the message |
| Several | Refused (409), naming the tasks to send it to instead |
| None, though tasks wait for it | Refused (403) |
| No task waits for it | Refused (409) |

A host lists a message among its available events, prefix included, only where sending
it would find exactly one task for the asking user.

**A decision can be written down as a review.** A `recordReview` service task placed
directly after the user task that decides records a `sub:Review` of the approval
requirement its `requirement` names: by whoever completed the task, tagged with the
task's `outcome`, with their `outcomeNote` as a comment. It reads the decision from that
completion, so nothing may come between the two, neither a join nor a timer. The outcome
has to name a state a review can be in, such as `approved` or `rejected`, and a
completion without one is refused.

**Submitting is a user task.** A process hands a request back to its author with a task
performed by `@creator`, and completing that task sends it on; there is no submit event
or endpoint. A submission's page shows a button for each task the reader may complete,
as `@events` lists them, labelled with the task's label, leaving out tasks that offer
outcomes.

**A task can be given a deadline.** A boundary timer's `timeDuration` is an ISO-8601
duration, years and months included, counted in the server's calendar from when the task
started. The timer is armed when the task is raised. The deadline is recorded on the
task, as `dueDate` with `dueEventId` naming the timer, so overdue work can be found
without the engine and the deadline survives a restart. A sweep every five minutes
(`DueTimers.DEFAULT_SCHEDULE`), on the cluster's leader only, hands each overdue task to
`receiveEvent` as an ordinary `timeout` event, delivered as the `iap-timer` service
user. An interrupting timer cancels the task, with no assignee and no outcome, and
execution leaves down the timer's own arc: that is how a process says what running out
of time means.

The timer, not the task, is asked who may fire it, since deciding the work is not the
same as declaring it late; a timer with no `performers` admits only `iap-timer`. A
`timeout` arriving before the deadline is refused as a conflict, whoever sends it. A
task closed since the sweep found it is skipped. A failed delivery is counted on the
task as `deliveryFailures`, and after `MAX_DELIVERY_FAILURES` (3) the sweep leaves the
task alone and records that it gave up.

**Reaching a state is a step of the process.** A process that should leave its host in a
new state says so with an `addTag` task before the end event the decision leads to; with
`replaceExisting` set it also removes whatever tag the host had in the same category.

**Read access is materialized when the instance starts.** Acting is authorized by the
definitions, but reading cannot be, since no engine can run a workflow per query row. So
the engine writes an ACL granting read to the person the instance runs for and to the
performers of every node a token waits on, user tasks and catching events alike. It is
derived from `performers`, so the two cannot disagree.

### More than one branch at once

An instance holds a token per branch in progress, so the walk is a queue of positions
rather than a single path.

**A parallel gateway forks and joins.** Leaving one takes every arc: the arriving token
moves onto the first and a new one is created for each of the rest. With several arcs
leading in it is a join, holding arriving tokens until one has come from every arc, then
merging one per arc into one. A token records the arc it arrived by as `arrivedBy`, so a
second token down the same arc waits for the next round instead of standing in for a
missing branch. A condition on one of its arcs is a definition error, since a parallel
gateway takes every arc regardless.

A parallel join placed after a fork that did *not* take every branch — an exclusive or
inclusive one — waits for a token that was never created, and the instance stays active
with nothing able to move it. Merge conditionally taken branches with an inclusive join
instead.

**An inclusive gateway forks as widely as applies:** every arc whose condition holds,
and every other arc with no condition, falling back on the default only when nothing
applies; with no default either, the diagram is in error. Its join cannot count
arrivals, since how many branches the fork took is recorded nowhere, so it asks whether
any other token in the instance can still reach it by following the graph, boundary
events included. The walk re-checks parked joins once every branch has stopped moving,
and because the answer comes from the graph rather than from the fork, it holds for an
instance resumed days later.

**An exclusive gateway takes one arc:** the first whose condition holds, else the
default. One with a single unconditioned way out is a merge, and passes a token straight
through.

**Two events on one instance cannot both commit.** An instance is a part of the entity
it runs over, and every event aimed at a task gives that entity a new `revision`, as
below. Two requests moving branches of one instance at once therefore conflict, and the
loser is reverted and run again on top of the winner. Without this, two branches
reaching a join in two requests would each see only itself arrive.

**Two events on one entity cannot both commit either.** Every event the engine commits
writes a fresh `revision` on each entity it changed: the one it is aimed at, any a step
sent an event to, and any a step names in `recordRole`. A part stands for the entity
enclosing it. Two events changing one submission at once therefore conflict, and
the loser is reverted, matched and admitted again on the winner's state, and run again.
It may then no longer apply, as a save does not once the request was submitted. Two
saves of the same answer keep the later one: the editor sends its saves one at a time,
so that takes two windows or two people. `revision` is `IGNORE`, so it is neither
content, nor history, nor a reason to move `jcr:lastModified`.

**An end event ends a branch, not the process.** The instance closes when its last token
is spent. A `terminate` end event discards every remaining token and cancels every task
still waiting.

**A non-interrupting boundary event runs beside the work.** With `cancelActivity` set to
`false`, it leaves the task where it was and starts a second branch: "remind them after
three days" as against "give up after five". Fired deadlines are recorded on the task as
`firedEvents`, so none is delivered twice. Arming picks the earliest unfired timer,
measured from when the task started: "remind after a day and a half, give up after five
days" means five days from the start.

Tokens are interchangeable, so two branches arriving at the same task mean two tasks,
each completed on its own.

## Known gaps

- **One `outcome` per instance.** Every completed task overwrites it, so a gateway after
  a join routes on whichever branch finished last.
- **Instance variables are not exposed to handlers.** `outcome` persists as a
  `wf:Variable`, but a service task inside an instance sees variables that last only for
  that delivery.
- **Event-based gateways are not executed,** a free-standing timer catch is refused, and
  a thrown message becomes a notification, never an event for another workflow.
- **An event a workflow sends never reaches a waiting task.** `sendEvent` and
  `callActivity` hand it to the target's system workflows only, so a message sent to a
  host that way is refused even when a task there waits for it.
- **A message's `outcome` is not checked.** A catching event's task offers no outcomes,
  yet one sent with the message is written to the history as the task's decision.
- **A message reaches a host only where its type is under workflow control.** The event
  servlet is registered for the types some system workflow targets, so a host with
  content workflows and no system workflow of its own takes messages only at its tasks.
- **Read access is never revoked.** It lasts for the life of the instance rather than
  while a task is open.
- **A BPMN `conditionExpression` is refused, not translated.** The arc is created
  without it and the problem is recorded; a guard is written as a `cond:condition` in
  the arc's `extensionElements`.
- **An extension node with no name or no primary type is left out.** It is recorded, and
  the element it belongs to is still created. A guard lost this way leaves its start
  event or arc unguarded rather than closed.
- **The properties panel cannot edit conditions.** No parameter type holds a
  `cond:condition` subtree, so an arc's guard, and a start event's, is written by hand
  in the diagram's XML. A `condition` parameter type built on the conditions module's
  `ConditionBuilder` would close this; its operand catalogue is keyed by content path,
  which a draft diagram does not have.
- **Only `timeDuration` timers.** A `timeCycle` or `timeDate` timer is reported and
  imported with no duration, so it never fires.
- **Widening `performers` on a workflow-authoring definition needs an ACL to match.**
  The only read granted under `/Workflows` is the homepage node itself, so a
  non-administrator named as a performer of `saveWorkflow` or `activateWorkflowVersion`
  would get a 404 from the resolver before the engine could answer. The shipped
  definitions admit only `iap-administrators`, who bypass access control. Widening one
  means granting `jcr:read` on `wf:WorkflowDefinition` and `wf:WorkflowVersion` nodes, a
  visibility decision deliberately left to deployments.
- **"At most one active version" is enforced by the workflow, not the repository.**
  Activating retires the outgoing version in the same commit, and the engine tolerates
  finding two actives. A service user, a repoinit script, or a definition that tags a
  version `active` without retiring the previous one could still create two; a commit
  editor, as `BpmnXmlSyncEditor` guards the parsed graph, would close that.
- **`performers` is a principal list, not a condition.** "Only if the schema they name
  belongs to their institution" would be a condition evaluated alongside the list, which
  stays enumerable for deciding which buttons to render.
- **No lanes.** `performers` is set per node rather than derived from a lane, and
  mapping lanes onto groups touches how `ApprovalRequirement.approverGroup` works.
- **No subprocesses or multi-instance markers.** "One review per assigned reviewer" is a
  multi-instance activity, the first of these likely to be wanted.
- **Signal, escalation, conditional and link events** are unmapped; the vocabulary
  covers timer, message, error and terminate.
- **No `oak:index` definitions.** The console's listings and homepage discovery both
  query without one.
