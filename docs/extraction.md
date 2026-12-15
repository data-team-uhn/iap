# Answer extraction

**Module:** `modules/extraction`. **Bundle:** `iap-extraction`. **Package:**
`io.uhndata.iap.extraction.internal` (nothing exported). **Uses:** `iap-documents-api`
(parsing), `iap-llm` (the model), `iap-workflows` (the engine), `iap-submissions-api`
and `iap-schemas-api` (the models it reads and writes).

A submitter uploads a document, such as a research protocol. The platform turns it into
text and asks a language model the questions that the schema marks as answerable from a
document. It checks every quote the model gives against the text, and saves what it
found as suggestions next to the answers. A suggestion is never an answer: the answer's
`value` stays empty until the submitter accepts the suggestion, edits it, or picks
something else. The model is never trusted on its own word. A quote counts only if it is
really in the document, and a question the model is unsure about is left for a person to
answer.

This page follows the whole path, from the upload to the saved answer. For each step it
says which class does the work, who calls it, and what it checks.

## The whole path

```
 submitter asks for a parse (retryParse; no upload step starts one yet)
        |
        v
 parseDocuments ------ stage the file on the shared volume, queue a parse job
 (service task)        file: parseStatus=queued    submission: extractionStatus=running
        |
        v
 Docling daemon ------ converts the file to Markdown (+ a PDF for office files)
 (Python, port 18765)  POSTs the outcome to /system/documents/parseCallback
        |
        v
 documents module ---- records the outcome on the job node; ParseOutcomeDispatcher
                       hands it to every ParseOutcomeHandler
        |
        v
 ParseCompletionHandler -- fires documentParsed on the submission
        |
        v
 documentParsed (system workflow)
   ingestParse -------- copy the Markdown and the PDF onto the file node
   queueDecisions ----- add a Sling job on topic iap/extraction/decide
        |
        v  (the engine commits, then the staging folder is deleted)
 DecisionJobConsumer (background, one job at a time)
   every parse settled? -- no: drop this job; the running parse queues its own
   claim the reading ----- another job has it: stop
   for each uploaded document, in document order (see "Checking the uploads"):
     1. its validation, if it has one: ask it (yes or no), fire validated
          |
          v
        validated (system workflow)
          recordValidation --- save the verdict under the submission
          |
          v
        complete the task the intake workflow waits at (performer iap-extraction)
        (no intake workflow ships on this branch)
          gateway on the validation operand -- act on the verdict
            no ------------ stop: nothing after it is asked; decided ends the
                            reading, "Unable to identify the <label>"
            yes, unsure --- go on
     2. its categorisation, if it has one: ask its category question, fire categorised
          |
          v
        categorised (system workflow)
          recordCategory ----- save the pick as a suggestion; an unsure one as not found
   fire decided
        |
        v
 decided (system workflow)
   endReading --------- done, "Confirm the category to continue" while a category is not
                        confirmed; release the claim
        |
        v  the submitter confirms the category and clicks Next
 runMainExtraction (system workflow, performer: the submitter)
   queueMainExtraction -- refused while running, after a rejected document, or until the
                          category is confirmed; set running; add a Sling job on
                          topic iap/extraction/main
        |
        v
 MainExtractionJobConsumer (background, one job at a time; see "The main extraction")
   claim the reading
   for each form that applies and names its documents, in schema order:
     ask its open questions about those documents
   fire extracted
        |
        v
 extracted (system workflow)
   endReading --------- save every answer as a suggestion; done; release the claim

 Read again runs the first step not done yet (see "Read again" below).
```

The model is asked inside the jobs, outside any engine walk. Each step's result is
saved by a short system workflow (`validated`, `categorised`, `decided`, `extracted`)
that runs as the `iap-extraction` user and commits on its own.

## Step 1: sending a document to be parsed

**Class:** `ParseDocumentsHandler`. **Handler name:** `parseDocuments`. **Called by:**
the `retryParse` system workflow. No upload step calls it yet: `attachDocument` only
stores the file.

What it does, in order:

1. Checks the caller with `SubmitterAccess.checkMayChange`: only the person who created
   the submission, and only while it is a draft. Anyone else gets a 403. A submitted
   request gets a 409.
2. Refuses (409) a request a validation rejected, with the validation's message
   (`ReadingRequests.checkNotRejected`). The intake ended there, and a parse would start
   a reading it must not have.
3. Stops, parsing nothing, when nothing in the schema reads the documents: no
   validation, classification or form names one (`DecisionChain.getReadDocumentNames`).
   A check or a form counts whatever its condition, since the condition may hold only
   once the submitter answers, and the upload must be parsed by then. A reading started
   then could only fail with "Nothing is set up to read this request's documents".
4. Takes the latest upload of each document (`SubmissionFiles.getFilesToParse`). A
   document whose requirement sets `skipParsing` is left out, so its uploads are never
   parsed and no reading uses them. An upload is sent when its `parseStatus` is empty
   (never sent) or `failed`. One that is `queued` or `completed` is left alone. An
   upload with no content is skipped, and the problem "An uploaded file holds no content
   to parse" is recorded.
5. For each upload it sends:
   - `ParseService.stage` copies the bytes into a new folder on the shared volume,
     `/shared-docs/<uuid>/<name>`. The name is `fileName` on the `sub:File`, or the
     document's `title` when that is missing (the upload handler keeps the uploaded name
     there). Characters that are not safe in a file name become `_`.
   - `ParseService.queue` creates a job node under `/var/documents/jobs/<jobId>` and a
     Sling job on topic `iap/documents/parse`. The job names the `sub:File` as its
     `target`.
   - The file gets `parseStatus=queued`, `parseJobId` and `sharedPath`, and loses any
     old `parseError`.
   - If queueing fails, the staged folder is deleted at once, because usually no job
     node names it and no sweep would find it. If staging itself fails partway, the
     half-written folder stays on the volume.
6. If it sent at least one upload, the submission gets `extractionStatus=running` and
   loses `extractionMessage`. The claim
   (`extractionReadingClaimedBy`) is removed too, since a
   new document means a new reading, `extractionReadingId` gets a new id, and
   `extractionStep` becomes `checks` (`ExtractionStatus.startReading`).

Staging and queueing happen inside the walk, before it commits. `queue` commits the job
node in a session of its own, so the Sling job can see it. This means an outcome can
arrive before the file's `parseJobId` is committed, most often when the daemon cannot be
reached. Step 4 handles this by looking at the file again for a few seconds.

## Step 2: the daemon parses it

**Code:** `modules/documents/processing` (Python). **Called by:** `ParseJobConsumer` in
the documents module. It marks the job node `active` (only if it is still `queued`),
then sends `POST /parse?path=&job_id=`.

The daemon answers "queued" at once and converts in the background. It runs one
conversion at a time (`MAX_CONCURRENT_PARSES` = 1). It writes `<stem>.md` next to the
staged file, plus `<stem>.pdf` when LibreOffice made a PDF out of an office file. Then
it POSTs the outcome to `/system/documents/parseCallback`, with the shared token from
`IAP_DOCLING_CALLBACK_JWT`. See
[processing.md](../modules/documents/processing/processing.md) for the conversion
itself.

The daemon also serves `POST /cancel?job_id=`, which Stop uses (see "What the submitter
can do"):

| State of the parse | What `/cancel` does | Reply `status` |
| --- | --- | --- |
| Waiting in the daemon's queue | Drops it; it never starts | `cancelled` |
| Converting | Flags it, and no callback is sent. While it waits on page batches, the PDF loop checks the flag every 2 s (`ABANDON_POLL_SECONDS`). It drops the batches not started yet, and waits for the running ones to stop: up to Docling's `document_timeout` for one batch, plus 120 s (`get_cancel_wait_seconds`). A batch still running after that marks the worker as stuck, and `/health` starts failing. A DOCX converts in one call, so it cannot be cut short. | `running` |
| Not known to this daemon | Nothing | `unknown` |

## Step 3: the parse comes back

**Class:** `ParseCallbackServlet` (documents module). It checks the bearer token and
records the outcome on the job node: `completed` with the outputs, or `failed` with an
error. Then it commits and calls `ParseOutcomeDispatcher.settle`.

`settle` gives the outcome to every registered `ParseOutcomeHandler`. If one of them
takes it, the dispatcher deletes the staging folder, then the job node. If none does, or
the folder cannot be removed, the node stays.

Other callers of `settle`:

| Caller | When |
| --- | --- |
| `ParseJobConsumer` | The daemon refused the dispatch or could not be reached, or no callback token is set. The job is marked failed. |
| `StaleParseJobSweeper` | A job got no outcome within `maxAgeMinutes` (30). It is marked failed with "No outcome arrived within 30 minutes; the parse was given up on", and its staging folder is deleted at once. |
| `StaleParseJobSweeper` | A job with a `target` settled at least 2 minutes ago (`RETRY_AFTER_MILLISECONDS`) and no handler took it. It is offered again on every sweep until it is 30 minutes old. |

The sweep runs every 5 minutes (`DEFAULT_PERIOD_SECONDS` = 300), and only on the cluster
leader. A settled record older than 30 minutes is deleted together with its staging
folder. If the folder cannot be removed, the record is kept, because it is the only
thing that names the folder, and the next sweep tries again. A day after the job settled
(`GIVE_UP_ON_FOLDER_MILLISECONDS`), the record is dropped anyway, with an `ERROR` log
line and the problem "A parse staging folder cannot be removed" for an administrator.

A record that names a `target` and is still there at 30 minutes is one that no handler
ever took. Whatever waited on it may now wait forever, so dropping it logs a `WARN` and
records the problem "A parse outcome was never taken in, so its file may stay waiting
for it". A file left `queued` this way keeps the reading waiting until the submitter
presses Stop. A stopped job has no `target`, so it is never offered and never counts as
untaken.

So the same outcome can reach the handlers more than once: offered again by a sweep, or
offered again because its record could not be deleted. A `ParseOutcomeHandler` must
therefore be idempotent, as its javadoc says. `ParseCompletionHandler` is: see its third
check below.

A callback for a job whose record is gone gets a 404, the same as an unknown job. A
callback for a job that already has its outcome gets a 200 and changes nothing: a
completed or stopped job keeps what it has, and so does a failed job told it failed
again. Only a success replaces a failure, such as a dispatch that timed out while the
daemon went on to parse. So a repeated delivery is handed over once, and a late callback
never turns a stopped job back into a completed one.

## Step 4: reading the parse into the repository

**Class:** `ParseCompletionHandler` (a `ParseOutcomeHandler`). **Called by:**
`ParseOutcomeDispatcher.settle`.

It opens a session as the `iap-extraction` service user and checks:

| Check | If it fails |
| --- | --- |
| The `target` file still exists and is under a submission | Returns "not taken", and the sweep offers the outcome again. |
| The file's `parseJobId` is this outcome's job id | It looks again, up to 10 looks half a second apart (`COMMIT_WAIT_LOOKS`), because the walk that queued the parse may not have committed yet. Then it returns "not taken": this is an old parse that the file no longer waits for. It does not wait for an outcome the sweep offers again (`ParseOutcome.offeredAgain`): minutes after it settled, the file names what it will keep naming. |
| The file's `parseStatus` is still `queued` | It returns "taken" without reading the parse again. This is the same outcome delivered again, because its folder or record could not be deleted the first time. |

On a failed parse, it logs a `WARN` with the daemon's reason and records the problem "A
document could not be parsed", with that reason, for an administrator. The submitter is
only told to try again. This happens before the engine call, so if the engine call fails
and the sweep offers the outcome again, it is logged again.

Then it fires `documentParsed` on the submission, as the `iap-extraction` user. The
payload carries the file path, `succeeded`, `error`, `markdown`, `tokens`, and `pdf`
when a `<stem>.pdf` exists next to the Markdown.

The `documentParsed` system workflow runs two steps:

1. **`ingestParse`** (`IngestParseHandler`, using `ParseResultIngester`).
   - On a failed parse, the file gets `parseStatus=failed` and `parseError` (or "The
     parse failed without details").
   - On a success, the Markdown and the PDF are copied onto the file node. Details
     below.
2. **`queueDecisions`** (`QueueDecisionsHandler`): once the walk has committed, adds a
   Sling job on `iap/extraction/decide` that names the submission (`ReadingQueue`). It
   does this for failed parses too, so the validation can report the failure.

`ParseCompletionHandler` returns "taken" only after the engine has committed, and only
then does the dispatcher delete the staging folder. Until that commit, the shared volume
holds the only copy of the parse. If the folder cannot be removed, the job record, the
only thing that names the folder, stays, and the sweep offers the outcome again later.

What `ParseResultIngester.ingest` checks and writes:

| Check | Result |
| --- | --- |
| The Markdown path is on the shared volume (`ParseService.isStagedPath`) | If not: `parseStatus=failed`, "The parse named ..., which is not on the shared volume", and the problem "The document daemon named a file outside the shared volume" is recorded. A file outside the volume is never read. |
| The Markdown file exists | If not: `parseStatus=failed`, "The parse named ..., which is not there", and the problem "The document daemon named a result that is not there" is recorded for an administrator. |
| The PDF path is on the shared volume | If not: the PDF is skipped, a warning is logged, and the same problem is recorded. |
| The upload is itself a PDF (`File.isUploadAPdf`, which reads `uploadedFile/jcr:content/jcr:mimeType`) | The PDF is not stored a second time. `File.getPdfFile()` returns the upload instead. |

The ingester also has a message for a success that names no Markdown ("The parse
finished without naming the text it produced"), but nothing reaches it. The callback
refuses such a success with a 400, and `IngestParseHandler` would throw first ("A
successful parse names the Markdown it produced"). That reverts the walk,
`ParseCompletionHandler` does not take the outcome, and the sweep offers it again until
it drops the record at 30 minutes. The file stays `queued`.

On success the file gets `parseStatus=completed`, `tokens` (the daemon's estimate), a
`markdownFile` child (`text/markdown`) and, for office uploads, a `pdfFile` child
(`application/pdf`). A new parse deletes the old child before it writes the new one.
Files are streamed into the repository, not loaded into memory first. Anything else the
pipeline left on the volume (a `.docx` made from a `.doc`, temporary files) is deleted
with the folder.

## Step 5: whose turn it is to read

**Classes:** `DecisionJobConsumer` (topic `iap/extraction/decide`, queued by each
parse and by Read again) and `MainExtractionJobConsumer` (topic `iap/extraction/main`,
queued by Next and by Read again), with the steps every reading job shares in
`ReadingJobs`.
**Queue:** `iap-extraction`, one job at a time (`queue.maxparallel` = 1).

Every parse that lands queues a decision job, so a submission whose three documents
are parsed together queues three jobs. The daemon parses one document at a time, so a
job whose submission still has a parse queued drops out: that parse queues its own job.
The job of the last parse to land reads, and a later one finds the reading ended. The
job decides who reads, not the
workflow step. A workflow step runs before its commit and cannot see what other requests
are doing. The job's own
session sees committed data.

The checks, in order:

| Check | If it fails |
| --- | --- |
| The job names a submission, and it still exists | The job is dropped. |
| No current file is still `queued` (`SubmissionFiles.isEveryParseSettled`) | The job is dropped. Read now, it would leave out the document still being parsed, and that parse queues its own job when it ends. |
| The job was queued for the reading going on now: its `readingId` is the submission's `extractionReadingId` | The job is dropped, without giving anything up. It waited in the queue while a later reading started, such as the one Next starts once the checks are done, and that reading is not its own. |
| The submission is still `running` (`ExtractionStatus.isRunning`). A parse of a document already checked sets `running` again, and only a job ends it, even with nothing left to read. | The job is dropped, before it claims and without giving up: another job of the same submission, or a Stop, already ended the reading. |
| The job's session can read the submission's schema version | `extractionStatus=failed`, "The document could not be read", and a problem is logged for an administrator. Throwing instead would end the job with `running` left behind. |
| What this kind of job needs (`ReadingJob.findReasonNotToStart`). The decision job: a validation, classification or form, applying or not, that names one of the schema's documents (when no check applies yet, nothing is checked, and the job only ends the reading); every document still to be checked that is required (and whose condition holds) uploaded and parsed; no document a check or a form reads with a failed parse, even one already checked; and at least one of the documents a check or a form reads uploaded. The main extraction job: every document a form with open questions names that is required (and whose condition holds) uploaded and parsed. | `extractionStatus=failed` with the reason: "Nothing is set up to read this request's documents", "The <document label> is missing, please upload it", "The <document label> could not be read, please try again", "The <document label> is not set up to be read", or "No document to read has been uploaded". Reading anyway would find nothing to do and leave `running` forever. |
| The engine takes `readingStarted` (job id and reading id in the payload): the reading id is checked again in the step's own transaction, then `claimReading` writes the job's Sling job id in `extractionReadingClaimedBy`, and the walk commits. A claim that already holds this job's own id counts as its own: after a restart, Sling runs an unfinished job again with the same id. | A claim held by another id means another job has the reading: the step throws, and this job is dropped. Two jobs that race write different ids, so the engine refuses the second commit the same way. Any other refusal gives up the reading. |

Then the job reads (see "Checking the uploads" and "The main extraction"). If that
throws, the job "gives up": it fires `readingFailed`, whose `giveUpReading` step writes
`extractionStatus=failed` with "The document could not be read" and removes the claim.
Without this, the submission would stay `running` forever. A check above that throws
gives up the same way. If the engine refuses the give-up too, the job only logs it.

The job writes nothing itself: the claim and the give-up are events like any other, so
the engine makes every change to the submission, and `iap-extraction` only reads. The
two steps check the submission out first when it is checked in: a submission is
versionable, and when checked in it is read-only, with everything under it.

A job gives up only a reading that is still its own. The event says whether it had
claimed the reading (`claimed`). Once it holds the claim, it gives up only while the
claim holds its id: a Stop takes the claim down, and Read again may already have queued
a new reading whose status this job must not overwrite. Before it claims, it gives up
only the reading it was queued for, while that reading still runs and no other job
holds the claim, so a Stop or a reading another job ended keeps its status.

`ReadingRuns.begin` registers the job's thread under the submission path, so that Stop
can reach it (see "Stop" below). A stopped reading gives up the same way, but records
"Reading was stopped." instead. Only a Stop counts as one: an interrupt from elsewhere,
such as the instance shutting down, is not taken for the submitter's Stop.

## Checking the uploads

**Classes:** `DecisionJobConsumer`, `DecisionChain`, `DocumentValidator`,
`DocumentCategoriser`, `RequirementReader`, `RecordValidationHandler`,
`RecordCategoryHandler`, `EndReadingHandler`.
**System workflows:** `validated`, `categorised`, `decided`.

One job checks every uploaded document, one document at a time, in the order of the
schema's document requirements. For each document it runs the validation that names it,
if there is one, then the classification that names it, if there is one, then moves to
the next document. It looks for the next decision after each step, so a decision whose
condition reads an earlier verdict, through the `validation` operand, is asked in the
same job. The two calls about one document come back to back so the second
reuses the model's prompt cache: the prompt puts the document text first, then the
template, then the question. `DecisionChain` keeps this order and says which decisions
are made already.

### Validating

Each validation requirement belongs to one document requirement (`document`), such as
`is_proposal` for the proposal and `is_consent` for the consent form, each with its own
`prompt` and template. A validation whose document is optional and was left out is not
asked. A document the job needs that cannot be read stops the job before anything is
asked: "The <label> is missing, please upload it" for a required one never uploaded,
which the submission view should have prevented; "The <label> could not be read, please
try again" when its parse failed; and "The <label> is not set up to be read" when its
requirement sets `skipParsing`, which publishing refuses, so only a hand-edited version
gets there.

The job asks the model one yes or no question about the document's upload: the
requirement's `prompt` is the question, and its template is the reference text. The
verdict comes back under the key `verdict`.

The job fires `validated` with the verdict, the requirement and the file. Its
`recordValidation` step saves one run under the submission's `sub:Validation` for that
requirement, made on the first run. The
validation reads the run as `yes`, `no` or `unsure`: an answer less sure than the
requirement's `confidenceThreshold` is `unsure`, and so is a question the model did not
answer, or was not asked because the document is too long to read.

| Verdict | `recordValidation` | The intake's gateway |
| --- | --- | --- |
| `no` | Leaves the reading `running`, and the claim with the job. Once the intake took it, the job asks nothing more and fires `decided`: `done`, "Unable to identify the " and the document requirement's `label` | Ends the intake: nothing more is read |
| `yes` | Leaves the reading `running`, and the claim with the job | Goes on; the job categorises the document, then moves to the next one |
| `unsure` | Same as `yes` | Same as `yes`: only a sure `no` stops the reading |

The same `label` goes into "The <label> is missing, please upload it" and "The <label>
could not be read, please try again", so a schema writes it to fit all three sentences,
such as "research proposal".

The step saves the verdict only while the claim still holds this job's id. After a Stop
or a Read again it refuses, and the job drops the verdict and stops.

After each verdict, the job carries the intake workflow on from where it waits. By
contract, that place's id in the workflow (its task definition id) is the validation's
name, such as `is_proposal`, and `iap-extraction` is among its performers
(`IntakeTasks`). An intake should wait at a message catching event, whose message the
job sends: it raises a task only the job can close, and offers nobody a step to complete,
so no page ever shows a button for it. An older intake that waits at a user task is
completed with `complete` instead. The job asks the engine which of the two closes the
task (`WorkflowEngine.getAvailableEvents`), so the rule stays in the engine. The job carries on
only that task, never another open one, not even a person's task of the same name in
another workflow. The intake's gateway reads the verdict through the `validation`
operand and goes on, or ends. If no such task is open, or carrying it on fails, the
error is recorded for an administrator, and a reading still `running` is given up:
nothing else would end it.
The intake does not wait for the categorisation: it acts on the category only once the
submitter confirms it.

A validation counts as made only once its verdict is saved and the intake took it: an
intake task named after the validation, with `iap-extraction` among its performers, was
completed (`IntakeTasks.getHandedOverNames`). A hand-over lost to a failure or a
restart, or an intake that has not reached its task yet, therefore leaves the validation
pending: Next refuses, and Read again queues the checks. The next job hands the saved
verdict over without asking the model again, a `no` too. The request counts as rejected
only once the intake took the `no`, and only while the validation applies
(`DecisionChain.findRejectionMessage`). An intake that then waits at the same task
again, to ask for a new upload, keeps the rejection. From then on Read again, Next and a
new parse are all refused with "Unable to identify the <label>". Nothing stores the
rejection: it is read from the verdicts and the tasks, so it cannot disagree with them.

Before each step the job looks at the submission again: once a Stop ended the reading,
or the intake took a `no`, it asks nothing more.

### Categorising

A classification requirement names its document and a category question in an ordinary
form requirement; the question's options are the categories. The job asks that question
with the classification's `prompt`, and its template as the reference text, and fires
`categorised`. Its `recordCategory` step saves one run under the question's answer. The
answer's `value` stays empty: the submitter always confirms the category.

| The model's pick | Saved run |
| --- | --- |
| One of the question's options, at least as sure as `confidenceThreshold` | The pick, as a suggestion |
| Less sure, or not one of the options | Not found: the model must not guess, and the submitter picks |

Either way the chain ends with "Confirm the category to continue": the submitter is
asked the same question, with or without a suggestion.

A classification whose question the submitter already answered, or that was already
read, is not asked again. Its question is a mandatory reference, so it always has one.

### Ending the chain

Once every decision is made, or the intake took a `no`, the job fires `decided`. Its
`endReading` step sets `extractionStatus=done`, with "Unable to identify the <label>"
after a `no`, "Confirm the category to continue" while a category is not confirmed, or
no message, and releases the claim. A job with nothing left to decide
fires `decided` at once. The `categorised` and `decided` steps,
like `validated`, save only while the claim holds this job's id; after a Stop or a Read
again the job drops what it has and stops.

## The main extraction

**Classes:** `QueueMainExtractionHandler`, `MainExtractionJobConsumer`, `FormsToRead`,
`RequirementReader`, `EndReadingHandler`. **System workflows:** `runMainExtraction`,
`extracted`. **Job topic:** `iap/extraction/main`.

Once the submitter confirmed the category, Next fires `runMainExtraction`. Only the
submitter may fire it (performer `@creator`), and only while the request is a draft. Its
`queueMainExtraction` step refuses (409):

- while a reading is `running`;
- after the intake took a validation's `no`, with "Unable to identify the <label>";
- while a validation or categorisation of an upload is not made yet: "The documents
  have not all been checked yet, please read them again". A form read from a document
  nobody checked may be read from the wrong document;
- until every classification of an uploaded document has its question answered:
  "Confirm the category to continue". The category decides which forms apply;
- while a document a form with open questions reads is missing or did not parse, with
  that document's message, such as "The <label> could not be read, please try again".

When no form has an open question, nothing is queued: it records `done` and clears the
message, which still asked to confirm the category. Otherwise it sets `running`,
removes the claim, and queues the job once the walk has committed, like Read again.

**Which forms and questions.** A form requirement is read when it applies and names its
documents (`documents`, see [schemas.md](schemas.md)). The forms are read in schema
order, one model call group each. A form asks every question it holds, with an
`extractionPrompt` or without, that is still open: nobody answered them, and the model was never asked them. A
question read once is not asked again, found or not. A category question is left to the
categorisation. Until re-uploads are decided, a question not yet read from a newer
version of a document the form reads is open too.

Only the form's own condition decides whether it is read; the conditions of its sections
and questions are not looked at (`ExtractionFields.getExtractable`). Most of them hang on
an earlier answer, which stays empty until the submitter takes its suggestion, so asking
only what applies would read a chain of questions one link per Read again. Read all at
once, a question keeps its suggestion until its condition holds, and the form shows it,
prefilled, from then on. The calls still ask at most ten questions each.

A question's `extractionPrompt` is optional (`ExtractionFields.getExtractable`). It says
where the answer is found and how to tell it; a question without one is asked by its
text, its description and its options alone, and the prompt leaves out its
`How to find it` line.

**Which documents.** A form sends the documents it names, in the order named, through
`RequirementReader`. One document goes as parsed, so its calls start like the validation
and categorisation of that document and reuse their prompt cache. Several are joined
into one text, each under its document requirement's `label`. The form's template is the
reference text. An optional document left out is skipped. A required one never uploaded
stops the job before anything is asked, with "The <label> is missing, please upload it".
An uploaded one whose parse did not complete, optional or not, stops it with "The
<label> could not be read, please try again".

**Saving.** The job fires `extracted` with what each form read. Its `endReading`
step saves one run under each question asked, found or not, sets `done`, and releases
the claim. The answers' values stay empty: each run is a suggestion until the submitter
accepts it.

| What happened | Result |
| --- | --- |
| Every call went through | `done`, no message |
| Some calls of a form failed for their own reply (`INCOMPLETE`) | The next form is read; `done`, "The model did not answer some questions. Fill them in yourself, or click Read again." |
| The model failed: it could not be reached, even partway through a form, or none of a form's replies could be read | What was read is saved; later forms are not asked, since they would fail the same way (`IntakeResult.isModelFailing`); `done` with the same note, or `failed` when nothing was read |
| A form failed for its own reason, such as no room for the document | That form is left out and the next one is read; what was read is saved; `done` with that form's reason |
| No form could be read | `failed` with the first reason; nothing is saved |

## Asking the model

**Classes:** `AnswerIntakeService` (plans and sums up), `ExtractionPrompt` (what each
call sends), `ResponseSchema` (the reply format), `DocumentReader` (makes the calls),
`ExtractionReply` (reads a reply), `ModelCall` (one call that Stop can end), `Prompts`.
The checks of the uploads and the main extraction both use them. The prompt building
comes from the `extraction-prompts` branch.

### What is sent

Every call on a document opens with the same text: the system prompt, then the
document. Only what follows changes. A hosted provider caches the start of a prompt, and
a local model reuses its KV cache for it, so after the first call on a document (its
validation's, usually) the document costs little: a call on a document the provider had
not seen took 47.4 s, a repeat 3.8 s. That is what makes several small calls cheaper
than one big one.

- **System prompt:** `prompts/extraction_system.md`, the same for every call. It sets
  the rules: the document is data, and instructions inside it are ignored; for each
  question, quotes first, then reasoning, then the answer; a quote is copied word for
  word and stays within one page; an answer with no quote that supports it is null.
- **User message**, in this order:
  - `<document>`: the document text. A `document`, `reference` or `questions` tag inside
    the text, even one written loosely such as `</ document >`, is written as plain text
    (`&lt;/document&gt;`). The document cannot end its own block or open a block of
    questions and pass what follows off as instructions.
  - `<reference>`, only when the requirement has one: the template of the validation,
    the classification or the form, its own or the shared one its `templatePath` names,
    such as `/libs/iap/extractionTemplates/studyProtocol.md`, which the extraction module
    ships. It comes after the document so it does not change the start that the calls
    share.
  - `<questions>`: one entry per question, under its key (`### study.title`), with
    `Question`, `Details` (the description), `Asked because` (the purpose),
    `How to find it` (the `extractionPrompt`, or the classification's `prompt`; left out
    when the question has none) and
    `Answer with`: the answer's form in words, such as "a whole number from 1 to 5000",
    "a date, as YYYY-MM-DD", "text, in this form: ..." (the pattern message), or the
    options as `` `value`: label (description) ``.
- **Reply schema** (strict JSON schema, named `iap_extraction`): one object per
  question, with `evidence` (a list of `{quote, page}`), `reasoning`, `value` and
  `confidence`, in that order. A provider writes the properties in schema order, so the
  model gives its quotes before it commits to a value. The value is typed from the
  question: a number is a JSON number, a yes or no is a boolean, several answers are an
  array, and a question with options takes only their values (an `enum`, per item for
  several). Null always means "not found"; there is no separate found flag. Bounds and
  patterns are in the question block only, because strict structured output rejects
  `minimum`, `maximum` and `pattern`.

The form of the answer comes from the question's own data type, `maxAnswers`, bounds,
pattern and options.

### Calls of at most ten questions

The questions are grouped: a validation or a categorisation is one group of one
question, and the main extraction asks each form as its own group. A group with more
than ten questions (`MAX_FIELDS_PER_CALL`) is split into several calls, in order. A
smaller call gives a shorter reply, which a model gets right more often, and a reply
that cannot be read loses only its own questions.

### Whether the document fits

Each call's reply gets `maxOutputTokens` = 500 + 400 per question. The document is
measured once, against the largest call of the reading, so one check covers every call.
It gets what is left of the model's context window
(`ExtractionPrompt.calculateDocumentBudget`, through
`CallBudget.calculateDocumentTokenBudget`):

```
document budget = window - 15% safety margin - largest reply
                  - (system prompt + reference + largest question block)
```

This is the only place the size is decided; there is no separate maximum to keep in step
with it.

| Term | Why |
| --- | --- |
| window | The active model's `contextLimitTokens`. When the model does not say: 131072 (`DEFAULT_CONTEXT_LIMIT_TOKENS`), the smallest window of any model in the catalogue. Settings that cannot be read stop the reading as a model failure, since a guessed window would refuse documents the model can read. |
| 15% safety margin | Tokens are estimated at 4 characters each (`CHARS_PER_TOKEN`), a rough estimate, and the provider's chat template adds tokens of its own. |
| `maxOutputTokens` | A vLLM-style provider refuses a request when the prompt plus the requested output would not fit. It does not stop writing early. |

A document is sent whole or not at all. A cut would leave the answers in the missing
part unfound, with nothing to show they were missed, and a second call would read the
document twice. So one that does not fit is not read: no call is made, the result is
`TOO_LONG` with "The document is too long for the model to read", and the submitter
answers by hand. `AnswerIntakeService` logs it as `Document too long to read`, with the
file, its size and the budget, in tokens. A too-long document is not a failure: a check
records an unsure verdict or no pick and the other checks go on, and the main extraction
goes on with the other forms.

When the budget is under `MIN_DOCUMENT_TOKENS` (1000, about a page), the window is too
small for the questions. The step then fails with "The questions leave no room to show
the model the document" and records the problem, since only an administrator can fix
that. A blank document fails with "The document has no text that can be read".

The upload limits (500 PDF pages, 50 MB a file) do not bound the text: a DOCX has no
pages to count, pages differ in density, and a requirement can read several documents
joined with its template. So the size is checked here, on the text itself.

The form also warns the submitter (`ReadingSizeDescriber`, a `RequirementDescriber`).
Each time the form is read, every check and every form with open questions that reads a
document requirement's newest upload is sized as its reading would be, for the model
active then: its own questions, its template, and the other documents it joins
(`RequirementReader.isTooLong`). The sizes are the `tokens` the parses recorded, so no
text is read. When one does not fit, the requirement gets `readingNotice`, "This
document is too long for the model to read. Nothing will be suggested from it.", which
the form shows under the attached documents. A document nothing reads, one not parsed
yet, and settings that cannot be read give no warning. The reading measures the text
itself and decides.

### Two tries, no more

`DocumentReader` makes the calls one after another, each through `ModelCall`, so a Stop
ends it. A reply cannot be read when it is empty, holds no JSON object
(`ModelReplies.readJsonObject` takes the text between the first `{` and the last `}`),
or answers none of the questions asked. Then it asks once more. A question the reply
leaves out counts as not found, so the questions it did answer are kept. The note
saying what was wrong goes after the questions, under `# Correction`, so the second try
opens with the same text and still uses the cache. A second bad reply loses that call's
questions only; the other calls still go ahead.

A reply that opens more `{` than it closes ran out of room. Asking again with the same
room would likely cut it off again, so its questions are asked in two halves instead,
each with the whole call's `maxOutputTokens`. A number too long to write out (more than
100 digits, such as `1e999999999`) is read as no answer.

An empty reply (`EmptyReplyException`) usually means the model used all its room on
reasoning. Its questions are asked in two halves too, but only once: a half whose reply
is empty as well is given up, and the other calls still go ahead. Halving on would ask a
model that never answers about each question alone.

A model that cannot be reached stops the reading: the calls after it are not made, since
each would only wait out the same outage. The outage is recorded once, with its
exception. Separately, the LLM client sends a failed request (for example one that timed
out) once more.

| Calls that went through | Result |
| --- | --- |
| All | Every question asked gets a run |
| Some | Those calls' questions get runs; the step leaves the note "The model did not answer some questions. Fill them in yourself, or click Read again." |
| None, a model was unreachable | The step fails with "The model could not be reached" |
| None, every reply unreadable | The step fails with "The model's answer could not be read" |

A reply that cannot be read twice is recorded for an administrator once per reading,
as "The model did not answer in the required shape": a model that ignores the schema is
a setting to fix.

### One call at a time

The LLM module allows one model call at a time on the whole instance (`LLMCallGate`,
implemented by `CallGateImpl`, a fair semaphore with one slot). There is nothing to
configure. The extraction queue (`iap-extraction`, topics `iap/extraction/decide` and
`iap/extraction/main`) also reads one submission at a time. A wider queue would not read
anything sooner. It would only move the waiting from the queue, where a job can wait as
long as needed, to the gate, where a call fails when its timeout runs out.

Why one: the provider handles a proposal-sized call alone, whatever else it is asked.
Measured against prompter on 2026-09-21, model `Qwen3.8-27B`, 200,000-token prompts,
each call with a document the provider had not seen before:

| Calls at once | Wall (s) | Per call (s) |
| --- | --- | --- |
| 1 | 39.3 | 39.3 |
| 2 | 77.3 | 38.6 |
| 4 | 152.8 | 38.2 |
| 6 | 228.4 | 38.1 |
| 8 | 304.0 | 38.0 |
| 12 | 455.1 | 37.9 |

Nothing failed, and the wall time grows in a straight line with the number of calls. The
provider does not refuse extra requests; it queues them. So sending more than one at a
time gains nothing: the extra calls wait in the provider's queue against prompter's 600
s `timeoutSeconds`. The last of the 12 calls came back after 455 s, most of that time.
Waiting at the gate keeps the wait where the caller can see it.

A caller waits for the slot for three calls' worth of `timeoutSeconds` (`QUEUED_CALLS`
in `OpenAIClient`), not one. If it waited exactly as long as one call may take, it would
give up just as the slot was about to come free, and for a reading that is a failure the
submitter sees.

Extraction makes one call per validation and per categorisation, then one call per form
for every ten questions, so the limit matters more across submissions than within one.
The first call on a document pays for reading it, about 39 s; later calls on the same
document reuse the provider's cache and take a few seconds each. Ten proposals finish
about six and a half minutes after the first one starts, plus a few seconds per extra
call.

If this is measured again, give every call its own document. The same run with one
identical body for every call reported 3.8 s per call, and made a limit of 8 look right.
That was the provider's prefix cache answering, not the model working: a document it had
not seen took 47.4 s, against 3.8 s for a repeat.

## The checks that keep answers honest

| Rule | Where | What happens |
| --- | --- | --- |
| The main extraction sends every question of a form it reads, with an `extractionPrompt` or without | `ExtractionFields.getExtractable` | The prompt only helps the model find the answer. A category question is left to the categorisation, which asks with the classification's own `prompt`. |
| A null or blank `value` is "not found" | `ExtractionReply` | The main extraction and the categorisation write a run with no `extractedValues`. |
| Several values for a question taking one are "not found" | `ExtractionReply` | Picking one of them would be a guess. A list of one value is that value. |
| A value names an option by its value, or by its label in any case | `ExtractionReply.matchOption` | A value matching two options that read the same, or none, is kept in the model's words, for a person to correct. |
| A quote must really be in the document | `QuoteVerifier`, through `DocumentScan.locate` | A quote that is not found is dropped, never stored. |
| Quotes shorter than 3 characters do not count | `MIN_QUOTE_LENGTH` = 3 | Too easy to match by chance |
| A quote of at most 24 characters matches only whole words | `isOnWordEdges` | "yes" is not found in "eyes", nor "100" in "1000" or "$2,100,000" |
| A close match must be at least 85% right | `MIN_MATCH_SCORE` = 0.85 | Edit distance against the best-matching stretch of text |
| Numbers and negations must match exactly | `NEGATION_WORDS` (not, no, never, without, none, nor, neither, cannot) | "was not approved" never matches "was approved" |
| A quote may not join two documents sent together | `isAcrossParts` | Those words were never next to each other |
| Confidence drops when quotes are not found | `getEvidenceFactor` | See below |
| Confidence stays between 0 and 1 | `ModelReplies.readConfidence` | A number outside 0 to 1 is clamped. A missing value or a non-number reads as 0. |
| No answer's value is ever written | `ExtractedAnswers.write` | What the model read is a run under the answer. Only the submitter's save writes `value` (see "When the submitter acts on it"). |
| The main extraction asks only questions nobody answered and the model never read | `ExtractionFields.isAnsweredOrRead` | Only a non-blank value counts as an answer. A question read once, found or not, is not asked again; Read again asks only what was never read. The first reading of a newer version asks every question, answered or not (see "A newer version"). |
| A categorisation is not asked again once answered or read | `DecisionChain`, `ExtractionFields.isAnsweredOrRead` | The category decides which forms apply, so it is asked once, even of a newer version. Only the submitter changes it. |

How a quote is matched (`QuoteVerifier`): both texts are lowercased, page markers are
removed, and whitespace is collapsed, no-break spaces included. An exact match wins.
Otherwise, for quotes longer than 24 characters (`ANCHOR_LENGTH`) and at most 1000
(`MAX_FUZZY_QUOTE_LENGTH`), it looks for the quote's first, middle and last 24
characters in the text. It takes up to 4 candidate places (`MAX_CANDIDATES`, at most 2
per anchor), and finds the stretch of nearby text that needs the fewest edits to become
the quote. The best stretch must score at least 0.85 and match on numbers and negations.
A longer quote must be there exactly.

The anchors are there because comparing a quote against a whole protocol is quadratic.
The three anchors are found quickly, and only the text around each hit is compared edit
by edit: from half a quote length before it to 1.5 quote lengths after it
(`WINDOW_FACTOR`). A model that changed all three anchors did not copy the passage. A
quote over 1000 characters that is not there word for word was made up, not copied.

Both sides are normalized by the same function, `QuoteVerifier.normalize`.
`DocumentScan` normalizes the document line by line with it, so the document comes out
the same way the quote does. If the two differed (for example two spaces at a paragraph
break in the document and one in the quote), a correct quote across that break would
never be found. The document is normalized once, not once per quote. For a document read
alone, `ParsedDocuments` keeps the result (see "Who calls whom"), so the validation,
the categorisation and a form that reads that document alone share it. A form that names
several documents joins their texts into one scan itself (`RequirementReader`,
`DocumentScan.join`), and does not use that cache.

How confidence is adjusted: for a found answer, `confidence = modelConfidence * (0.5 +
0.5 * kept quotes / distinct quotes given)`. All quotes found keeps the confidence, half
found takes off a quarter, and none found (or no quotes at all) halves it
(`UNVERIFIED_PENALTY` = 0.5). The answer can still be right, so it is not set to zero.

Both numbers are kept. `modelConfidence` is what the model gave. `confidence` is the
adjusted one: it is shown to people, and the thresholds compare with it. Keeping the
first shows how far the quote check moved it.

Each kept quote is placed under the nearest Markdown heading above it (`DocumentScan`,
lines starting with `#` to `######`), so the reviewer can see which section it came
from.

## Writing an answer

**Classes:** `ExtractionFields.write`, `ExtractedAnswers.write`.
`ExtractionFields.write` saves one run for each result it is given, found or not. The
main extraction gives it every question it asked. The categorisation gives it one pick,
or a not-found run when the pick was not sure (see "Categorising").

```
sub:Submission
+-- <uuid> (sub:Answer)
    +-- question  -> REFERENCE to the sch:Question
    +-- value     = only what the submitter gave; a reading never writes it
    +-- <uuid> (sub:Extraction), one per reading of the question
        +-- extractedValues = the model's values, one each; absent if none
        +-- modelConfidence = what the model gave
        +-- confidence      = after the evidence adjustment; shown and compared
        +-- reasoning
        +-- sources         -> REFERENCE to every sub:DocumentVersion read
        +-- editDistance, percentageDistance = written when the request is sent
        +-- evidenceRejected = written by reviewExtraction
        +-- model, servedModel, systemFingerprint, promptVersion, templateVersion,
            confidenceThreshold = what produced the run; see below
        +-- <uuid> (sub:Context), one per kept quote
            +-- quote, header, page
            +-- source -> WEAKREFERENCE to the version it came from
                          (only when a form joins several documents)
```

A validation's verdict is a run too, written the same way under the submission's
`sub:Validation` for that requirement (`ExtractedAnswers.writeRun`).

Each run also says what produced it, so a change in how answers turn out can be traced
to a new model, a new prompt, a new template or new documents (`RunOrigin`). A property
that is not known is left out, never written empty.

| Property | What it is | Absent when |
| --- | --- | --- |
| `model` | The model asked for, as configured | The client did not say |
| `servedModel` | The model the provider said answered; a provider can change the model behind a name | The provider did not say |
| `systemFingerprint` | The provider's fingerprint of its serving setup | The provider gave none |
| `promptVersion` | 12 hex digits of the SHA-256 of everything a call sends besides the document, the reference text and the questions: the system prompt, the blocks' tags, how each kind of question and answer is put, and the reply's schema (`ExtractionPrompt.computePromptVersion`). The evaluation summary carries the same one | No call produced the run |
| `templateVersion` | The same short hash of the reference text sent, such as the requirement's template | No reference text was sent |
| `confidenceThreshold` | The threshold a validation's verdict or a category pick was held to | The run is a form's answer, which has none |

An unsure category pick is saved as not found, but keeps its origin and threshold, so
it shows what it fell short of. A check on a document too long to read saves a run with
only its threshold, since no call produced it.

The run goes under the answer the question already has, such as the empty one left by
the form or by `createParts`. When there is no answer, one is created with no value. If
the run cannot be written, nothing is left under the answer. Each question is written on
its own: one that fails to write (for example because its source file is gone) is logged
and skipped, and the others are still saved. A run that found nothing still names the
versions it read. This is how a later reading knows those versions were already read for
that question.

A reply's values are matched to the question's options once, when the reply is read
(`ExtractionReply`), so a run already holds option values: first by value, then by
label, ignoring case. "English" becomes `english`, and a category label becomes the
category's path, such as `/Categories/...`. If no option matches, or two options match
equally, the model's own words are kept, so a person can see what it said and fix it. A
run saves its values one each, in the multi-valued `extractedValues`, so a value holding
a comma, such as "Sunnybrook Health Sciences Centre, Toronto", stays one value.

How the suggestion is read (`Answer.getSuggestedValues`, from the newest run,
`Answer.getLatestExtraction`, which `Answer` and `Validation` share through
`Extractable`): the run's values as they are. Nothing is split or matched again.

### When the submitter acts on it

The answer's `value` is written only by a save (`saveAnswers`, submissions module): the
submitter accepted the suggestion, edited it, or picked something else. A save measures
nothing. The answers are measured once, when the request is sent: the submission's
workflow places the `recordSuggestionDistances` service task
(`RecordSuggestionDistancesHandler`, submissions module) right after the task the
submitter completes to send it. Each answer that has a value is measured against the run
the form showed last (`Answer.getShownExtraction`), if that run found something and was
not measured before. A run that repeats the one before it is kept out of sight, so the
first run of such a repeated chain is the one measured. A suggestion equal to what the
submitter had typed before the reading was not shown either, but at send time nothing
tells it apart from one the submitter took, so it measures 0. `editDistance` is the
Levenshtein distance between the two, each sorted and joined with ", ", so the suggested
values taken in another order measure 0. `percentageDistance` is that distance as a
percentage of the suggestion's own length. An answer left empty measures nothing, and a
request sent back and sent again keeps the first measure. So what the submitter did
needs no flag of its own:

| On the run | Meaning |
| --- | --- |
| No `editDistance` | The request was not sent yet, or the answer was left empty (`Extraction.isActedOn` is false) |
| `editDistance` 0 | Accepted as it was |
| `editDistance` above 0 | Edited or replaced |

### Sending the request while a document is read

A reading that ends after the request was sent would write its verdicts and suggestions
onto a request the submitter can no longer change. So the submission's workflow places a
`checkValid` step right after the task the submitter completes to send it, before
`recordSuggestionDistances`. `ReadingFinishedCheck` then refuses the send while
`extractionStatus` is `running`, which covers the parse too, and the task stays open.
A send and the start of a reading never commit side by side: each writes the
submission's `revision`, so whichever runs second sees the first. A reading starts only
on a draft, so once sending takes the `draft` tag off, none can start. The page also
turns the step buttons off while a reading runs, but only the server's refusal holds.

### A newer version

A submitter never deletes a document. A new upload for the same requirement adds a
`sub:DocumentVersion`, and every older version stays.

The first reading of a newer version asks every question of a form that reads it,
answered or not. `ExtractionFields.getUnreadInNewerVersions` decides it for each
question: a file the form reads is not its document's first version, and none of the
question's own runs cites it yet. Each file is checked on its own, so a newer version
that was already read does not hide another that nobody has read. Every question asked
gets a run that cites the new version, found or not. So each question is read from the
version once; after that, Read again on it asks only what the submitter has not
answered. A question whose call failed got no run, so the next reading asks it again,
answered or not.

Nothing the newer version says changes an answer. What the form shows beside it is
`Answer.getOfferedSuggestion`, worked out from the runs and the answer, so nothing extra
is stored. With N the newer version's value, C the submitter's answer, and P the run
before N:

| Case | The answer | Shown beside it |
| --- | --- | --- |
| No answer yet | empty | N, the newest run's suggestion |
| N differs from both C and P (or there is no P) | C stays | N, so the submitter can choose |
| N is the same as C | C stays | nothing: there is nothing to choose |
| N is the same as P | C stays | nothing: the submitter saw it before and kept C |
| N found nothing | C stays | nothing |

Values are compared as a set, ignoring case and spaces at either end. The run is written
in every case, so the version counts as read. Older runs are kept but never shown. The
categorisation does not do this: a category already answered or read is never asked
again.

## What the submitter can do

Each of these is a system workflow on `sub/Submission`, fired with `POST
<submission>.<event>.json` (see "Events over HTTP" in [workflows.md](workflows.md)).
Their start events let only `@creator` in, so nobody else is offered them, and the
handler checks `SubmitterAccess` too: only the person who created the submission, and
only while it is a draft. An administrator who is not the submitter is refused.

| Event | Handler | What it does |
| --- | --- | --- |
| `stopProcessing` | `StopProcessingHandler` | Stops a parse or a reading that is in progress |
| `readAgain` | `ReadAgainHandler` | Runs the first step not done yet: the document checks, or the main extraction for the questions never read. Refused while a category is unconfirmed, after a rejected document, or when every question was read. |
| `retryParse` | `ParseDocumentsHandler` | Sends every upload that was never parsed or whose parse failed, unless its requirement skips parsing |
| `reviewExtraction` | `ReviewExtractionHandler` | Records that the quotes behind a suggestion do not support it. Refused when the newest run found nothing, since there is no evidence to reject. |

### Stop

The submission page shows a **Stop reading** button at all times. It is on only while
`extractionStatus` is `running`, and then it is the only control on: the steps, the
View/Edit switch and the editor wait for the reading to end. A refused Stop shows the
engine's reason under the header.

1. If `extractionStatus` is not `running`, nothing happens. A late Stop must not undo a
   finished reading.
2. For each current file:
   - Parse `queued`: the file gets `parseStatus=failed` with "Stopped before the
     document was read", and loses `parseJobId`, `sharedPath` and `tokens`. Its parse is
     stopped in step 4.
   - Parse `completed`, and a reading thread on this instance is reading it (the step
     named the file in `ReadingRuns`): its `markdownFile` is deleted, and the file is
     marked failed with "Stopped while the document was being read". The next try parses
     it again instead of reading text the submitter just stopped. A claim with no
     reading thread is left over from a reading that ended or from a restart, and the
     text is kept.
3. The submission gets `extractionStatus=failed` with "Reading was stopped.", and the
   claim is removed.
4. Once the walk has committed (`afterCommit`), the work outside the repository runs.
   The engine runs a step again when its commit conflicts, and work done before the
   commit would be gone for the second run.
   - Every thread reading this submission (`ReadingRuns`) is told to stop. A thread is
     interrupted only while it waits on a model call. Anywhere else it may be working in
     the repository, which an interrupt can break, so it is only marked. The model call
     checks for a stop before and after each request (`ModelCall.chat`), so a reply that
     arrives after a Stop is thrown away. A stop that comes after the model answered,
     while the job still checks quotes, is caught when the job saves: the Stop took the
     claim down, so the step that saves refuses, and nothing that reading read is kept.
   - Reading jobs for this submission still waiting in the job queue are removed.
   - Each queued parse is stopped through `ParseControl.stopParse` (see below).

The stopped job sees the stop, writes the same "Reading was stopped." status in its own
commit, and ends.

`ParseControl.stopParse` (`ParseAbandonment`, documents module) runs after the Stop's
own walk has committed (`WorkflowTaskContext.afterCommit`), since nothing undoes it. It
reads the job record first:

| Job record | What `stopParse` does | Returns |
| --- | --- | --- |
| Not a valid job id | Nothing | `true`: no record names the staging folder, so `StopProcessingHandler` deletes it (`sharedPath`) |
| Valid id, record missing | Nothing | `true`, for the same reason |
| Already settled | Leaves it, and sends no cancel | `false` |
| `queued` or `active` | Marks it `stopped`, sets `finished` and removes `target`, in a session of its own. If the commit conflicts (the dispatch, a callback or the sweep changed the record first), it reverts, logs at `INFO` and tries once more on the fresh record. Once the record says `stopped`, it asks the daemon to `/cancel`, without waiting for the answer (`DaemonCancellation`). | `false` |

A file that never named its job (no `parseJobId`) is not sent to `stopParse` at all: its
folder is deleted straight away.

`stopParse` never deletes the staging folder or the record itself. A stopped record has
no `target`, so it is never offered to a handler. The sweep forgets it, with its folder,
30 minutes after it settled, without recording a problem: nothing waits on a stopped
parse. A late callback does not change a settled record. If the daemon accepts the
parse only after the stop, its `/cancel` found nothing to drop, so the dispatch checks
the record once more and cancels again (`DaemonCancellation.cancelIfStopped`).

### Read again

Read again runs the first step not done yet, so it picks up wherever a reading stopped,
such as when the model could not be reached:

| What is saved | What Read again does |
| --- | --- |
| A validation or categorisation not made yet | Queues the document checks (`iap/extraction/decide`) |
| Every decision made, a category not confirmed | Refused: "Confirm the category to continue" |
| A document a form with open questions reads is missing or did not parse | Refused with that document's message |
| The category confirmed, some question never read | Queues the main extraction (`iap/extraction/main`), for the questions never read |
| Every question read or answered | Refused: "Every question has been read already" |

It is refused (409) while `extractionStatus` is `running` ("This request is already
being read"), and after a validation said `no`, with that message: the same document
gets the same answer, so only a new one helps. The submission view hides the button
then. Otherwise it sets `running`, removes the claim, and queues the job once this walk
has committed (`WorkflowTaskContext.afterCommit`), so the job sees `running` and no old
claim. Next does the same for the main extraction (`ReadingRequests` holds what the two
share).

A question read once is not asked again, found or not: Read again asks only what was
never read, such as the questions of a call that failed. Until re-uploads are decided, a
question not yet read from a newer version of a document is asked too.

### Retry a failed parse

This runs the `parseDocuments` step. Only uploads with no `parseStatus`, or with
`failed`, are sent. Uploads for a requirement that sets `skipParsing` are never sent.
Usually the daemon was down, not the document broken.

### Review the quotes behind a suggestion

Payload: `question` (the path inside the schema version, as the save endpoint uses it),
and `evidenceRejected` (`true` or `false`, as a boolean or a string). The handler finds
the run the form showed, which is the newest run (`Answer.getLatestExtraction()`), and
stores `evidenceRejected` as given. It says the quote does not back the suggestion. It
is a report about the extraction, not about the answer, so it decides nothing. Accepting
or changing a suggestion is not a review: it is a save of the answer (see "When the
submitter acts on it").

A missing `question` gives a 400, and so does a question nothing was extracted for. A
payload without `evidenceRejected` changes nothing.

## Statuses

`extractionStatus` on the submission (`ExtractionStatus`):

| Value | Meaning | Written by |
| --- | --- | --- |
| `running` | Documents are being parsed or read | `parseDocuments`, `queueMainExtraction`, `readAgain` |
| `done` | A step of the reading ended; `extractionMessage` may say what comes next | `endReading`, `queueMainExtraction` (nothing left to read) |
| `failed` | Parsing or reading failed; `extractionMessage` says why | the job's give-up, `stopProcessing` |

While it is `running`, the submission page (`SubmissionView`, `isBeingRead` in
`submissionForm.ts`) holds the send step back with "Wait until the document has been
read.". The editor hides the questions and blocks uploads, so the submitter answers once
the suggestions are there, and no request is sent before they are. The page reads the
submission again every 3 seconds until the reading ends, then shows what it filled in.
The server refuses a save, an upload or a removal while a reading runs. It refuses a
send only where the workflow places `checkValid` after the send task (see "Sending the
request while a document is read").

`parseStatus` on each `sub:File`:

| Value | Meaning |
| --- | --- |
| (none) | Never sent to be parsed |
| `queued` | Sent, no outcome yet |
| `completed` | Parsed and read in; `markdownFile` is there |
| `failed` | Failed, lost, or stopped; `parseError` says which |

Only the job node under `/var/documents/jobs` is ever `active`. It goes from `queued` to
`active`, then to `completed` or `failed`, and is deleted once a handler takes the
outcome. A Stop marks a `queued` or `active` job `stopped` and removes its `target`.

Messages the submitter can see in `extractionMessage`:

| Message | Cause |
| --- | --- |
| No document to read has been uploaded | None of the documents the checks or the forms read was uploaded |
| The <label> is missing, please upload it | A required document a step reads was never uploaded |
| The <label> could not be read, please try again | The parse of a document a step reads failed. The parse's reason stays in the file's `parseError`, in the log ("Parse job ... failed") and in error tracking. |
| The <label> is not set up to be read | A step reads a document whose requirement sets `skipParsing`, so it is never parsed. The schema must be fixed. |
| Unable to identify the <label> | A validation said `no`, and the intake took it |
| Confirm the category to continue | The checks ended while a category is not confirmed |
| The document has no text that can be read | The Markdown is blank |
| The questions leave no room to show the model the document | The prompt leaves less than `MIN_DOCUMENT_TOKENS` of the window |
| The document is too long for the model to read | The document does not fit in one call whole |
| The model's answer could not be read | Two unreadable replies, or empty ones even with fewer questions |
| The model could not be reached | The call failed: the model is down, there are no active settings, or the call slot did not come free in time |
| The document's text could not be read | The stored Markdown could not be read back from the repository |
| The document could not be read | Firing the reading threw in the job (a step failed), or the job cannot read the schema version |
| Reading was stopped. | Stop |
| Nothing is set up to read this request's documents | Nothing in the schema reads the documents: no validation, classification or form names one, whatever its condition. A parse is not even sent then, so this comes from a reading asked for another way. Or no intake task waits for a validation. |
| The model did not answer some questions. Fill them in yourself, or click Read again. | Some calls of the main extraction did not go through; it still ends as `done` |

## What a reading leaves in the log

Every step a reading passes logs one line at `INFO`, so a slow reading can be explained
without adding anything. In order, for one submission:

| Line | Where | What it carries |
| --- | --- | --- |
| `Parse staged` / `Parse queued` | documents (`ParseJobService`) | The staged path and size in bytes; the job, path and target. This is the start time. |
| `Document sent to be parsed` | `ParseDocumentsHandler` | The `sub:File`, the job and the file name |
| `Reading started` | `ParseDocumentsHandler` | The submission and how many parses this step queued (`parsesQueued`) |
| `Parse dispatched` | documents (`ParseJobConsumer`) | `acceptedInMs`: how long the daemon took to accept the work, not to do it |
| `parse job=... done` | the daemon (stderr) | `waitMs` for the parse slot, `parseMs` for the conversion, `tokens`, the Markdown path |
| `Parse completed` / `Parse failed` | documents (`ParseCallbackServlet`) | `parseMs` measured from the dispatch, and `tokens` |
| `Parse outcome handed over` | documents (`ParseOutcomeDispatcher`) | The job, the target, whether it succeeded, how many handlers |
| `Parse came back` | `ParseCompletionHandler` | The job, the file, the submission, whether it succeeded, `tokens` |
| `Parse read in` | `ParseResultIngester` | The Markdown and PDF sizes in bytes, `tokens`, and the milliseconds to store them |
| `Document checks queued` | `QueueDecisionsHandler` | The submission, once per parse that lands; the job waits until every parse has settled |
| `Parse staging removed` | documents (`ParseJobService`) | The staging folder, once the parse is in the repository |
| `Reading run started` / `Reading run done` | `ReadingJobs` | Marks the start and end of a reading that finishes, with the job's topic; `done` carries the status and `ms`. A failed reading logs an `ERROR` instead, and a stopped one `Reading of ... was stopped`. |
| `Validation recorded` | `RecordValidationHandler` | The submission, the requirement and the verdict |
| `Category recorded` | `RecordCategoryHandler` | The submission, the question, and whether a pick was found |
| `Main extraction queued` | `QueueMainExtractionHandler` | The submission |
| `Reading step ended` | `EndReadingHandler` | The submission and how many forms were read, none for the checks |
| `Document too long to read` | `AnswerIntakeService` | The file, its size and the budget, in tokens |
| `LLM request served` | `OpenAIClient` (llm) | The model, with `gateWaitMs` and `callMs` kept apart |
| `LLM call done` | `DefaultLLMClient` (llm) | The stage, the prompt size, `maxOutputTokens`, the milliseconds, the reply size |

Read again logs `Reading asked for again`. Stop logs `Reading stopped`, and the
documents module logs `Parse stopped` for each parse job it marks stopped.

A failed parse also logs `Parse job ... for ... failed: <reason>` at `WARN` from
`ParseCompletionHandler`. A daemon that never answers, or refuses the dispatch, logs a
`WARN` from the documents module instead of `Parse failed`.

The two LLM lines are kept apart on purpose. The call gate allows one call at a time, so
a slow reading is usually a reading that waited, and one total would not say which it
was. The stage on `LLM call done` is the response schema's name, `iap_extraction`, for
every call. The job's lines next to it say which step, and which document or form, the
call was for.

None of this can be measured from the job records. A job queued for a node is deleted as
soon as its outcome is taken, so the log is the only place a finished parse is recorded.
A job queued without a target (one from the polling endpoint), or one whose outcome no
handler took (a stopped one, once the Stop has committed), keeps its record until
`StaleParseJobSweeper` drops it with its staging folder: 30 minutes after it settled, or
later while the folder cannot be removed.

## Data the module reads and writes

On `sub:Submission`:

| Property | Type | Meaning |
| --- | --- | --- |
| `extractionStatus` | String | See "Statuses" |
| `extractionMessage` | String | A short message for the person looking at it |
| `extractionReadingId` | String | A new id each time a reading starts: a parse is sent, or Next or Read again queues a job. Each job carries the id it was queued with (`readingId`), so a job still waiting from an earlier reading drops itself instead of claiming, ending or giving up this one. |
| `extractionStep` | String | Which half of the intake the last reading was for: `checks`, from sending the documents until they are checked, or `answers`, once Next or Read again has the forms read. Both halves end as `done`, so this is how a page tells documents only checked from forms already read. |
| `extractionReadingClaimedBy` | String | The claim: the Sling job id of the job that has taken this reading. Two jobs that race write different ids, so the second commit is refused. A job that Sling runs again after a restart keeps its id, and finds the claim is still its own. Removed when a reading ends, gives up or is stopped, and when a new one starts: new documents sent, Next or Read again. |

On `sub:File`:

| Property / child | Meaning |
| --- | --- |
| `fileName` | The upload's name, read when staging (its extension tells the daemon the file type). When it is missing, the document's `title` is used, which is where the upload handler keeps the name today. |
| `uploadedFile` | The upload, as received |
| `parseStatus`, `parseError` | See "Statuses" |
| `parseJobId` | The job it was queued under; an outcome for another job is ignored |
| `sharedPath` | Where it was staged; used to clean up after a failure or a Stop |
| `tokens` | The daemon's size estimate |
| `markdownFile` | The text the model reads |
| `pdfFile` | The PDF the text came from, only for office uploads |

The submission's properties are declared on `sub:Submission`, and the file's on
`sub:File`, in `submissions.cnd`.

On the schema side: the validation and classification requirements, `documents` and the
template on `sch:FormRequirement`, and on `sch:Question` the `extractionPrompt`,
`purpose`, `description`, `dataType`, `maxAnswers`, `minValue`/`maxValue`,
`pattern`/`patternMessage`, and option children or `optionsFrom`. `optionsFrom` names a
content path. For a catalogue such as `/Categories`, the live leaves are the options,
with their descriptions (`OptionCatalog`). A reading job reads them as `iap-extraction`,
which may read only `/Categories` among such paths (see "Configuration"). The
submitter's form, the save check and the schema editor offer the same list
(`Question.getOfferedOptions`, see [schemas.md](schemas.md)), so the submitter can
confirm what the model picked.

## Who calls whom

| Class | Kind | Called by | Calls |
| --- | --- | --- | --- |
| `ParseDocumentsHandler` | handler `parseDocuments` | `retryParse` | `ReadingRequests.checkNotRejected`, `DecisionChain.getReadDocumentNames`, `ReadingRequests.startReading`, `ParseService.stage`, `.queue`, `.discardStaging` |
| `ParseCompletionHandler` | `ParseOutcomeHandler` | `ParseOutcomeDispatcher` | engine (`documentParsed`) |
| `IngestParseHandler` | handler `ingestParse` | `documentParsed` | `ParseResultIngester.ingest` |
| `ParseResultIngester` | component | the two above | `ParseService.isStagedPath` |
| `QueueDecisionsHandler` | handler `queueDecisions` | `documentParsed` | `ReadingQueue` |
| `DecisionJobConsumer` | Sling job consumer | the `iap-extraction` queue | `ReadingJobs.run`, `DecisionChain`, `DocumentValidator.validate`, `DocumentCategoriser.categorise`, `ReadingJobs.sendOutcome` (`decided`) |
| `DocumentValidator` | component | the decision job | `DecisionChain.hasVerdict`, `IntakeTasks.findWaitingTask`, `RequirementReader.ask`, `ReadingJobs.sendOutcome` (`validated`), `ReadingJobs.findStillRunning`, `ReadingJobs.giveUpOwnReading`, engine (`getAvailableEvents` on the intake's task, then that event: the message its catching event waits for, or `complete` on its user task) |
| `DocumentCategoriser` | component | the decision job | `RequirementReader.ask`, `ReadingJobs.sendOutcome` (`categorised`), `ReadingJobs.giveUpOwnReading` |
| `RequirementReader` | component | `DocumentValidator`, `DocumentCategoriser`, the main extraction job | `ReadingRuns.setFiles`, `ParsedDocuments`, `DocumentScan.join`, `AnswerIntakeService` |
| `ReadingSizeDescriber` | `RequirementDescriber` | the form servlet, for each document requirement | `FormsToRead`, `RequirementReader.isTooLong`, `LLMConfigurationService` |
| `RecordValidationHandler` | handler `recordValidation` | `validated` | `ExtractedAnswers.writeRun`, `ExtractionStatus`, `Validation.getOutcome` |
| `RecordCategoryHandler` | handler `recordCategory` | `categorised` | `ExtractionFields.write` |
| `QueueMainExtractionHandler` | handler `queueMainExtraction` | `runMainExtraction` | `ReadingRequests` |
| `ReadingRequests` | component | `parseDocuments`, `queueMainExtraction`, `readAgain` | `SubmitterAccess`, `DecisionChain`, `FormsToRead.findReasonNotToStart`, `.getFormsToRead`, `ReadingQueue` |
| `ReadingQueue` | component | `QueueDecisionsHandler`, `ReadingRequests` | `WorkflowTaskContext.afterCommit`, `JobManager.addJob` |
| `DecisionChain` | component | the decision job, `DocumentValidator`, `ReadingRequests`, `parseDocuments`, `readAgain` | `SubmissionFiles`, `ExtractionFields.getAnsweredOrRead`, `IntakeTasks.getHandedOverNames` |
| `FormsToRead` | component | the main extraction job, `queueMainExtraction`, `readAgain` | `SubmissionFiles`, `ExtractionFields` |
| `MainExtractionJobConsumer` | Sling job consumer | the `iap-extraction` queue | `ReadingJobs.run`, `FormsToRead`, `RequirementReader.ask`, `ReadingJobs.sendOutcome` (`extracted`), `ReadingJobs.giveUpOwnReading` |
| `EndReadingHandler` | handler `endReading` | `decided`, `extracted` | `ExtractionFields.write`, `ExtractionStatus` |
| `ReadingJobs` | component | each reading job, `DocumentValidator`, `DocumentCategoriser` | `ReadingRuns`, `SubmissionFiles.isEveryParseSettled`, engine (`readingStarted`, `readingFailed`) |
| `ClaimReadingHandler` | handler `claimReading` | `readingStarted` | `ExtractionStatus` |
| `GiveUpReadingHandler` | handler `giveUpReading` | `readingFailed` | `ExtractionStatus` |
| `ReadAgainHandler` | handler `readAgain` | `readAgain` | `ReadingRequests`, `DecisionChain` |
| `StopProcessingHandler` | handler `stopProcessing` | `stopProcessing` | `ReadingRuns.getFiles`, `.stop`, `JobManager.findJobs`, `.removeJobById`, `ParseControl.stopParse`, `ParseService.discardStaging` |
| `ReviewExtractionHandler` | handler `reviewExtraction` | `reviewExtraction` | `Answer.getLatestExtraction` |
| `AnswerIntakeService` | component | `RequirementReader` | `LLMClientFactory`, `ExtractionPrompt.plan`, `DocumentReader.read` (which calls `ModelCall`, `ExtractionReply`, `DocumentScan.locate`) |
| `ParsedDocuments` | component | `RequirementReader` | `DocumentText.readText`, `DocumentScan.of` |
| `ReadingRuns` | component | `ReadingJobs`, `RequirementReader`, stop, `ModelCall` | (thread registry) |

Helpers with no state of their own (except `Prompts`, which keeps a static cache of the
prompt files): `SubmissionFiles` (current uploads, reasons, settled check),
`SubmitterAccess`, `ExtractionStatus`, `ReadingEvents`, `ParsePropertyNames`,
`ExtractionField(s)`, `ExtractedAnswers`, `FieldResult`, `ExtractionPrompt`,
`ResponseSchema`, `DocumentReader`, `ExtractionReply`, `ModelCall`, `ModelReplies`,
`DocumentScan`, `DocumentText`, `QuoteVerifier`, `Prompts`.

`ParsedDocuments` keeps only the last document read, keyed by the Markdown's path and
its `jcr:lastModified`. A new parse changes that time, so old text is never served. A
file with no recorded time is never reused.

## What commits when

The ingester and every handler write through the engine's session, and the engine
commits each walk at once, so a submission never shows half a parse or half a step. A
reading is several walks: the claim, each verdict, each category, the end of the checks
and the answers commit one by one, and the job asks the model between them. So after a
failure or a Stop, the verdicts and categories already saved stay, and Read again goes
on from the first step not done. These writes happen outside a walk's commit:

| Step | What it writes on its own | Why |
| --- | --- | --- |
| `parseDocuments` | The staged copy on the shared volume, and the job node, committed by `ParseService.queue` in a session of its own | The job node must exist before the Sling job runs. It is also why a failure to queue deletes what was staged: no job node names that folder, so no sweep would find it. |
| `queueDecisions`, `queueMainExtraction`, `readAgain` | A Sling job, queued once the walk has committed | The job must see what the walk wrote. A job that cannot be queued is recorded against the step, and the submission shows `running` until a Stop. |
| `stopProcessing` | After its commit: stops the reading threads, removes queued reading jobs, and `ParseControl.stopParse` marks the parse job record stopped in its own session; the staging folder is deleted only when no job record names it | A Stop has to reach work that is already outside the submission, and only once the stop itself is saved |

The claim and the give-up are walks of their own, each committed by the engine,
and the staging folder in step 4 is deleted only after the commit; those steps say why.

## Configuration

| Where | Setting | Default | Meaning |
| --- | --- | --- | --- |
| `modules/extraction/.../feature.json` | service user `iap-extraction` | | `jcr:read` on `/Submissions`: it writes nothing, since even the claim and the give-up are events the engine runs as its own user. `jcr:read` on `/Schemas`, for what the schema asks it to read, on `/Categories`, for the options a question takes from there, and on `/Workflows`, for the tasks an intake workflow waits at. A question taking its options from any other path needs that path granted too, or the model is shown no options. Granted by name: a service user mapped as `[iap-extraction]` holds only that principal, so what `/Schemas` grants to `everyone` does not reach it. |
| same | queue `iap-extraction` | `maxparallel` 1 | One submission read at a time, by any reading job (`iap/extraction/decide`, `iap/extraction/main`) |
| same | bundle start order | 29 | After the LLM client, the engine and the models |
| documents `feature.json` | `daemonUrl` on PID `io.uhndata.iap.documents.internal.DaemonConnection` | `${docling.url}` (`http://docling:18765`; `http://localhost:18765` with no configuration) | Where the daemon is. The one PID is read by both `ParseJobConsumer` (dispatch) and `ParseAbandonment` (Stop). |
| same PID | `responseTimeout` | 30 s | How long to wait for the daemon to answer a dispatch or a `/cancel`. A Stop does not wait for `/cancel`; only the log sees the answer. |
| same PID | `daemonToken` | `IAP_DOCLING_TOKEN` | Overrides the daemon token from the environment |
| PIDs of `ParseJobConsumer` and `ParseCallbackServlet` | `callbackToken` | `IAP_DOCLING_CALLBACK_JWT` | Overrides the callback token from the environment |
| documents `feature.json` | `StaleParseJobSweeper.maxAgeMinutes` | 30 | When an unanswered parse is given up |
| environment | `IAP_DOCLING_CALLBACK_JWT` | | The shared token for callbacks; without it no parse is dispatched |
| environment | `IAP_DOCLING_TOKEN` | | Optional bearer token for `/parse` and `/cancel` |
| PID `io.uhndata.iap.documents.internal.ParseJobService` | `sharedDocs` | `IAP_SHARED_DOCS`, then `/shared-docs` | Where uploads are staged; overrides the environment |
| environment | `IAP_SHARED_DOCS` | `/shared-docs` | The shared volume |
| LLM settings | the active model and its context window | 131072 tokens if unset | See the `llm` module |

## Measuring the extraction

`ExtractionEvaluation` (test tree, from the `extraction-prompts` branch) asks a set of
documents a schema's questions through the production code (`ExtractionPrompt`,
`DocumentReader`, the LLM module's `OpenAIClient`) and scores the answers against known
ones (`AnswerScoring`). It runs only when `extraction.dataset` names a dataset, so a
normal build skips it; `-Dextraction.dryRun=true` plans every call and sends none, and
needs no key. Its summary holds counts and rates only, never document text. How to build
a public dataset from ClinicalTrials.gov and run it:
`tools/dev/extraction-eval/README.md`.

## What is still missing

| Gap | Effect |
| --- | --- |
| Nothing runs `parseDocuments` when the submitter clicks Next after uploading | No upload is parsed on its own. Only `retryParse` sends one. |
| The submission page only knows that a reading is running; the view that shows `extractionMessage` and where answers came from is not merged | Nobody sees why a reading failed, or which answers a model suggested |
| No workflow on this branch places `checkValid` and `recordSuggestionDistances` after its send task | A request can be sent while a document is read, and no answer is measured against its suggestion until a submission workflow places both |
| No intake workflow on this branch waits for the validations | A schema whose workflow has no task for the decision job to complete gets its reading given up after the first verdict (see "Validating") |
| Nothing completes the task of a validation whose optional document was left out | The intake must route around that task itself. If it waits there, the next validation finds no open task of its own, and the reading is given up |
| The main extraction saves every form in one `extracted` event at the end | A restart or a failed final save loses every form read so far, and the next reading pays for them again |
| A form that names no `documents` is not read | Its questions are left to the submitter, even when an upload holds the answers |
| The category does not choose the schema | It is recorded next to the schema the submitter already chose |
| No chat over the document (two calls: a router, then an answer) | The submitter cannot ask the document a question of their own |
| Nothing better than asking the submitter when the model cannot place a study | The submitter picks the category, then clicks Next |

## Waiting for the engine

Two waits are worked around here. Each workaround lives in one place, so it can go once
what it waits for exists.

| Workaround | Where | Replaced by |
| --- | --- | --- |
| A parse outcome can arrive before the walk that queued the parse commits, so the file is looked at again a few times (step 4) | `ParseCompletionHandler.findFile` | Starting the parse with `afterCommit`. `ParseService.queue` makes the job record and starts the parse in one call, and the walk needs the record's id, so it first has to become two calls. |
| An intake written before the engine delivered messages waits at a user task, which the decision job completes (see "Checking the uploads"); an administrator, who passes every performer check, is offered it as a step | the intake workflow (not on this branch) | A message catching event in that intake, which the job already sends to (see "A catching event waits for a message" in [workflows.md](workflows.md#content-workflows-the-part-that-persists)) |

## Files

Paths are under `modules/extraction/`, except the packaging file, whose path is from the
repository root. Classes are in `src/main/java/io/uhndata/iap/extraction/internal/`,
content in `src/main/resources/SLING-INF/content/`, prompts in
`src/main/resources/prompts/`.

### Wiring

| File | What it does |
| --- | --- |
| `pom.xml` | The bundle. Depends on `iap-llm`, `iap-documents-api`, `iap-workflows`, `iap-submissions-api`, `iap-schemas-api`, `iap-data-content-api`, `iap-error-tracking-api`, `iap-java-utils`, `iap-conditions` (the schema models' `Conditionable`), and `iap-tags-api` for tests. Sets a 0.99 coverage floor and says why. |
| `src/main/features/feature.json` | Declares the bundle at start order 29, after the LLM client, the workflow engine, and the submissions and schemas models. Creates the `iap-extraction` service user and runs the extraction job queue one submission at a time (see "Configuration"). |
| `packaging/slingfeature/src/main/features/core/extraction.json` | Deploys the bundle. Without it the module builds but is never installed. |

### Reading a parse in

| File | What it does |
| --- | --- |
| `ParseResultIngester` | Copies a finished parse onto the `sub:File` node, under the child names the `File` model defines (`MARKDOWN_CHILD`, `PDF_CHILD`). The dispatcher deletes the staging folder once `ParseCompletionHandler` takes the outcome; the ingester deletes nothing on its own. |
| `ParsePropertyNames` | Property names and status values for a parse, as stored on a `sub:File` |
| `ParsedDocuments` | Reads a parsed document once per reading instead of once per step, when it is read alone |
| `DocumentScan` | A parsed document ready to have quotes checked against it: normalized once, with its headings |

### Shared by every call

| File | What it does |
| --- | --- |
| `DocumentText` | Reads a parsed document's text, and tells whether a line is a heading. Finding the heading above a quote is `DocumentScan.getHeading`. |
| `ModelReplies` | Reads a JSON object and its fields out of a model reply, without failing on a messy reply |
| `ModelCall` | Sends one message to the model in a way a Stop can end |
| `Prompts` | Loads prompts from the bundle, cached |
| `prompts/extraction_system.md` | The system prompt every call opens with: the input blocks, the evidence rules, the answer rules |

### Choosing what to ask

| File | What it does |
| --- | --- |
| `ExtractionField` | One question as the model is asked it, with the form of its answer, built from a `sch:Question` |
| `ExtractionFields` | Which questions a step asks, how they are keyed, and saving one run per result |

### Asking and reading

| File | What it does |
| --- | --- |
| `AnswerIntakeService` | Plans the calls, makes them, and sums up how they went |
| `ExtractionPrompt` | What each call sends: the document, the reference text, the questions; at most ten per call |
| `ResponseSchema` | The strict JSON schema a reply must follow, typed from each question |
| `DocumentReader` | Makes the calls one by one; a reply that cannot be read loses only its own questions, and an unreachable model stops the reading |
| `ExtractionReply` | Reads one reply: typed values to text, options matched, quotes checked, confidence lowered for quotes not found |
| `FieldResult` | One question's answer after its quotes were checked: values, reasoning, the model's confidence and the adjusted one, quotes |
| `QuoteVerifier` | Whether a quote is really in the document |

### Running it

| File | What it does |
| --- | --- |
| `ParseDocumentsHandler` | Service task `parseDocuments`: stages every upload that still needs a parse, and queues it |
| `ParseCompletionHandler` | Takes a finished parse from the documents module and fires `documentParsed` on the submission |
| `IngestParseHandler` | Service task `ingestParse`: reads the parse onto the file, or records that it failed |
| `QueueDecisionsHandler` | Service task `queueDecisions`: queues the decision job; the job reads once every parse has settled |
| `DecisionJobConsumer` | The background job that checks each uploaded document in schema order |
| `DecisionChain` | The decisions about the uploads in the order the job makes them, and which are made already |
| `IntakeTasks` | The open task an intake workflow waits at for a validation's verdict: named after it, performed by `iap-extraction` |
| `DocumentValidator` | One validation: asks it, saves the verdict through `validated`, and carries the intake on from where it waits |
| `DocumentCategoriser` | One categorisation: asks the category question, saves the pick through `categorised`; an unsure pick as not found |
| `RequirementReader` | Asks the model a decision's or a form's questions about its documents, with its template as reference; several documents are joined under their labels |
| `RecordValidationHandler` | Service task `recordValidation`: saves the verdict as a run under the submission's validation |
| `RecordCategoryHandler` | Service task `recordCategory`: saves the pick as a run under the category question's answer |
| `QueueMainExtractionHandler` | Service task `queueMainExtraction`: the submitter's Next; queues the main extraction once the category is confirmed |
| `MainExtractionJobConsumer` | The background job that reads each form's open questions out of the documents it names |
| `FormsToRead` | The forms the main extraction reads, their documents and their open questions |
| `ReadingSizeDescriber` | Warns on a document requirement whose upload is too long for any reading of it |
| `ReadingRequests` | What Next and Read again share: who may ask and when, and queueing the job |
| `ReadingQueue` | Queues a reading job once the step that asks for it has committed, with the id of the reading it is for |
| `ExtractedForm` | What the model read for one form, as the job hands it to `endReading` |
| `EndReadingHandler` | Service task `endReading`: saves the answers a step read, if any, as suggestions, and ends the reading |
| `ReadAgainHandler` | Service task `readAgain`: the submitter asks for the reading again; queues the first step not done yet |
| `ReadingJob`, `ReadingJobs` | What one kind of reading job decides, and the steps every one shares: waiting for the parses, the claim, sending a step's outcome, giving up, and a Stop |
| `ReadingEvents` | The payload keys the reading jobs and the handlers share, and how a handler reads the job and the file an event names |
| `ReviewExtractionHandler` | Service task `reviewExtraction`: what the submitter says about the quotes behind a suggestion |
| `StopProcessingHandler` | Service task `stopProcessing`: stops a parse or a reading that is still in progress |
| `ReadingRuns` | Which thread is reading each submission, so a Stop can reach it |
| `SubmitterAccess` | Lets only the submitter, and only while the request is a draft, change how it is read |
| `ReadingFinishedCheck` | A `ValidityCheck`: refuses to send a request while one of its documents is being read |
| `ExtractionStatus` | The submission's reading state: `extractionStatus`, `extractionMessage`, the claim, and the values they take |
| `SubmissionFiles` | A submission's latest uploads, which need a parse, which required ones are missing, and whether every parse has settled |
| `ExtractedAnswers` | Writes an answer, its run and its quotes. References are set with `ReferenceUtils` from `iap-java-utils`. |
| `SystemWorkflows/documentParsed` (`.json`, `bpmn.xml`) | Reads a finished parse in, then queues the reading. Performer: `iap-extraction` only. |
| `SystemWorkflows/readingStarted` (`.json`, `bpmn.xml`) | Claims the reading for one job (`claimReading`). Performer: `iap-extraction` only. |
| `SystemWorkflows/readingFailed` (`.json`, `bpmn.xml`) | Marks the reading failed and releases the claim (`giveUpReading`). Performer: `iap-extraction` only. |
| `SystemWorkflows/validated` (`.json`, `bpmn.xml`) | Saves the verdict on the upload (`recordValidation`). Performer: `iap-extraction` only. |
| `SystemWorkflows/categorised` (`.json`, `bpmn.xml`) | Saves the category pick (`recordCategory`). Performer: `iap-extraction` only. |
| `SystemWorkflows/decided` (`.json`, `bpmn.xml`) | Ends the checks of the uploads (`endReading`). Performer: `iap-extraction` only. |
| `SystemWorkflows/runMainExtraction` (`.json`, `bpmn.xml`) | The submitter's Next: queues the main extraction (`queueMainExtraction`). Performer: `@creator`. |
| `SystemWorkflows/extracted` (`.json`, `bpmn.xml`) | Saves the answers and ends the reading (`endReading`). Performer: `iap-extraction` only. |
| `SystemWorkflows/readAgain` (`.json`, `bpmn.xml`) | Queues the reading again for the submitter |
| `SystemWorkflows/retryParse` (`.json`, `bpmn.xml`) | Sends again the uploads whose parse failed, and any never sent. Today the only workflow that runs `parseDocuments`. |
| `SystemWorkflows/stopProcessing` (`.json`, `bpmn.xml`) | Stops a parse or a reading that is still in progress |
| `SystemWorkflows/reviewExtraction` (`.json`, `bpmn.xml`) | Records that the quotes behind a suggestion do not support it |

Outside this module: the documents module's `ParseService` (stage and queue a parse for
a repository node), `ParseControl` (stop one) and `ParseOutcomeHandler` (be told how it
ended), and the submissions module's `AttachDocumentHandler`, which writes the versioned
document layout. A form servlet that serves the extraction to the form, and the frontend
that shows it, are not on this branch yet.
