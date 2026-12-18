# Categories

**Module:** `modules/categories` · **Bundle:** `iap-categories` (start-order 28) ·
**Models:** `io.uhndata.iap.categories.models`

Submitters choose from a tree of categories worded in their own terms, instead of
naming a schema. The leaf they choose names the schema for their submission. Filing
picks the schema's active version, which names the workflow, and the submission keeps
that version. A new schema version therefore needs no change to the tree.

The module contributes node types, two models, and the administrative UI. It ships no
categories: the tree is a deployment's own content. `test-data` loads a sample one.

## Data model

`/Categories` is a `cat:CategoriesHomepage` (`data:EntityHomepage` +
`doc:Documented`). Everything below it is a `cat:Category` (`data:Entity`), nested to
any depth. Both are `orderable`: sibling order is the JCR child order, which
administrators arrange.

| Property | Type | Notes |
|---|---|---|
| `label` | String | **Mandatory.** Shown to submitters; the node name is the technical name. |
| `description` | String | What belongs in the category, as prose for whoever chooses one. |
| `schema` | Reference | The `sch:Schema` that submissions filed here follow. |

**The leaf rule.** A category with no subcategories is a leaf. Submissions are filed
under leaves, and only leaves are expected to carry a `schema`. A node type cannot
express "only when it has no children of this type", so the UI upholds the rule.
`CategoryDialog` hides the schema picker on a category with children,
and warns before a bound parent gains its first one. Saving then removes the parent's
binding with an `update` event, before it creates or moves the child.

**Labels are unique among siblings.** The workflows refuse a label a sibling already
has, as written. The dialog also refuses one that differs only in case or surrounding
spaces.

## Retirement

Retiring a category closes it, and everything under it, to new submissions. The
catalogue leaves it out. Retirement is the inheritable `retired` tag, not a property.
The tags module copies an inheritable tag onto the whole subtree at commit time, so
finding every retired category is a query. The tag's definition ships with
`modules/lifecycle` (`content/Tags/retired.json`).

The property the tag arrives in tells the two states apart, in Java
(`hasTag`/`hasOwnTag`) and in the frontend (`carriesTag`/`isTagged`):

```java
public boolean isRetired()     { return as(Taggable.class).hasTag(RETIRED_TAG); }
public boolean isRetiredHere() { return as(Taggable.class).hasOwnTag(RETIRED_TAG); }
```

Only the category that carries the tag can have it lifted, and only while no ancestor
carries it too.

## Java API

```java
// CategoriesHomepage extends EntityHomepage implements AutoDocumentable
@NotNull  List<Category> getCategories();        // top-level, stored order
@NotNull  List<Category> getDocumentedItems();   // live leaves only

// Category extends Entity implements DocumentedItem
@NotNull  String getLabel();
@Nullable String getDescription();
@Nullable Schema getSchema();                    // resolved, null if unset/unresolvable
@NotNull  List<Category> getSubcategories();     // stored order, filtered by resource type
          boolean isLeaf();  isRetired();  isRetiredHere();
```

## Reading over HTTP

| Request | Returns |
|---|---|
| `.deep.json` | The tree in stored order, with bound schemas inlined by `dereference` |
| `.deep.simple.json` | The same, with each schema cut to its own properties |
| `.deep.simple.events.order.json` | The same, with each category's `@events` and `@order` |
| `.paginate.json` | A flat listing, with the standard filtering and sorting parameters |
| `.doc.md` / `.doc.json` | The autodoc catalogue, not the tree |

The manager reads `.deep.simple.events.order.json`. Without `simple`, each inlined
schema brings all its versions, with their requirements and workflows. `events` lists
what the current user may send each category, and the manager enables only those
actions. `order` lists the children in stored order, which a JavaScript object cannot
keep for a name that looks like a number.

The catalogue is a flat list of the **live leaves**: the categories a submission may be
filed under now. `collectLiveLeaves()` stops at a retired category instead of checking
each leaf below it. `Category` overrides `toMarkdown()`, for a level 2 heading with the
label only. It also overrides `documentationJsonBuilder()`, which adds `path` and `id`,
since a node name is unique only among its siblings. The catalogue's title and
introduction are the homepage's autocreated `title` and `description`.

## Writes

Every change is a workflow event, a POST to `<path>.<event>.json`. The
module ships one system workflow for each, built from the generic content steps, and
each admits `iap-administrators` only. `useCategoryTree` reloads the whole tree after
every write.

| Workflow | Target | Event | Does | Refused when |
|---|---|---|---|---|
| `createCategory` | `/Categories` | `create` | Adds a top-level category, named after its label | |
| `createSubcategory` | a category | `create` | Adds a subcategory, named after its label | |
| `updateCategory` | a category | `update` | Writes `label`, `description`, `schema` from `patch` | |
| `moveCategory` | a category | `move` | Moves it to `parent`, before `before`, within the tree | |
| `retireCategory` | a category | `retire` | Places the `retired` tag | it is retired |
| `reopenCategory` | a category | `activate` | Removes the `retired` tag | not retired by itself, or a parent is |
| `deleteCategory` | a category | `delete` | Moves it, with its subtree, to the archive | |

`create` and `update` refuse a label a sibling already has. `schema` must name an
`sch:Schema` under `/Schemas`, and `null` removes the binding. The picker offers the
schemas that have an active version, and names it.

Editing or moving a category checks it out and leaves it checked out. Retiring and
reopening change only its tags, which a checked-in category still accepts.

A deletion is refused with **409** when something still references the category or a
deletion guard objects, and the reason is in the response. The UI then offers to retire
the category instead, when it can be retired.

## Frontend

`categoryModel.ts` parses and computes, and neither renders nor fetches:
`parseCategoryTree`, `flattenTree`/`flattenForParentPicker` (with `excludePath`, so a
category cannot be moved under itself), `findNode`, `childrenOf`, `isDescendantPath`,
`hasDuplicateLabel`.

`useCategoryTree.ts` does all the reading and writing, and exposes `create`, `update`,
`move`, `retire`, `reopen`, `remove` and `reload`. `update` writes only the fields it
is given.

The manager is at `/admin/categories`, through two extensions: `iap/coreUI/view` →
`CategoryManager.js` (lazy), and `iap/adminDashboard/entry` → `CategoriesWidget.js`.

## Access

The module's repoinit (service ranking 300) creates the homepage and grants `everyone`
`jcr:read` on `/Categories`, since submitters browse it to choose. Anonymous users still
cannot read it: `sling.auth.requirements` requires a login everywhere except a few
paths, such as `/libs`, `/apps` and the login page, whatever the ACLs say.

## Known gaps

- **Nothing references a category yet.** `sub:Submission` has no `category` property.
  Filing would pick the schema's active version as the submission's own mandatory
  `schemaVersion`.
- **Only the UI upholds the leaf rule.** No workflow clears a parent's binding when it
  gains a child, or refuses a binding on a category with children.
- **Creating a top-level category and a subcategory are two definitions**, identical
  but for their target, because a workflow version targets one resource type.
- **No `oak:index`** for querying categories.
