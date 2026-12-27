/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { expect, test, type APIRequestContext } from '@playwright/test';

import { adminAuth, basicAuth } from '../../../support/auth';
import {
  chooseData, CURRENT_REGISTRY_VERSION, DATA_REQUIREMENT_NAME, DATA_STUDY_WORKFLOW_VERSION, IN_BOTH, ONLY_IN_V1,
  REGISTRY, requirementOnForm, RESEARCHER, startStudy, VISIT_DATE,
} from '../../../support/dataStudyDemo';
import { writePdf } from '../../../support/pdf';
import { uniqueTitle } from '../../../support/titles';

/*
 * A study is amended. The amendment is a submission of its own, filed against a schema of its own. It starts from the
 * answers, documents and data selection of the study it follows.
 *
 * End to end, because a different component carries each kind of content, and one of them comes from a module a
 * deployment may leave out. Only a running instance shows them joined up.
 *
 * A story, because it adds two schemas. They are written straight into the repository: the schema editor cannot
 * link schemas yet.
 */

const KIND = 'Amendment';

const QUESTION = 'about/question';

const PROTOCOL = 'protocol';

const LINKED = [ QUESTION, PROTOCOL, DATA_REQUIREMENT_NAME ];

type Properties = Record<string, string>;

const researcherAuth = basicAuth(RESEARCHER);

async function write(request: APIRequestContext, path: string, properties: Properties): Promise<void> {
  const response = await request.post(path, { headers: adminAuth, form: properties });
  expect(response.ok(), `${path} could not be written: ${await response.text()}`).toBeTruthy();
}

async function identifierOf(request: APIRequestContext, path: string): Promise<string> {
  const response = await request.get(`${path}.json`, { headers: adminAuth });
  expect(response.ok(), `${path} could not be read`).toBeTruthy();
  return ((await response.json()) as { 'jcr:uuid': string })['jcr:uuid'];
}

/** The properties that make one node point at another. */
async function reference(request: APIRequestContext, property: string, target: string, typeHint = 'Reference'):
Promise<Properties> {
  return { [property]: await identifierOf(request, target), [`${property}@TypeHint`]: typeHint };
}

/** Creates a schema whose one version asks a question, a document, and data from a version of the registry. */
async function createSchema(request: APIRequestContext, name: string, catalogueVersion: string): Promise<string> {
  const schema = `/Schemas/${uniqueTitle(name).replaceAll(' ', '-')}`;
  await write(request, schema, {
    'jcr:primaryType': 'sch:Schema',
    title: name,
    'v1/jcr:primaryType': 'sch:SchemaVersion',
    'v1/version': '1.0',
    'v1/tags': 'active',
    'v1/tags@TypeHint': 'String[]',
    'v1/about/jcr:primaryType': 'sch:FormRequirement',
    'v1/about/label': 'About the study',
    'v1/about/question/jcr:primaryType': 'sch:Question',
    'v1/about/question/text': 'What question is the study trying to answer?',
    'v1/about/question/dataType': 'text',
    'v1/protocol/jcr:primaryType': 'sch:DocumentRequirement',
    'v1/protocol/label': 'Protocol',
    'v1/data/jcr:primaryType': 'datareq:DataRequirement',
    'v1/data/label': 'Which data do you need?',
    ...await reference(request, 'v1/data/catalogue', catalogueVersion),
    // What lets the researcher read and fill in what they start
    ...await reference(request, 'v1/workflow', DATA_STUDY_WORKFLOW_VERSION),
  });
  return schema;
}

/** Offers amendments of a study: a link from its schema version to the amendment's schema, labelled with the kind. */
async function offerFollowUp(request: APIRequestContext, version: string, schema: string): Promise<void> {
  await write(request, `${version}/link:links/followUp`, {
    'jcr:primaryType': 'link:Link',
    ...await reference(request, 'type', '/LinkTypes/followUp'),
    ...await reference(request, 'reference', schema),
    label: KIND,
  });
}

/** Has a part of the amendment start from a part of the study. Unlike a version, a part has no container for links. */
async function carryOver(request: APIRequestContext, part: string, source: string): Promise<void> {
  await write(request, `${part}/link:links`, {
    'jcr:primaryType': 'link:Links',
    'carriesOver/jcr:primaryType': 'link:WeakLink',
    ...await reference(request, 'carriesOver/type', '/LinkTypes/carriesOver'),
    ...await reference(request, 'carriesOver/reference', source, 'WeakReference'),
  });
}

/** Sends the researcher's event to a submission, and returns the answer. */
async function send(request: APIRequestContext, path: string, body: Parameters<APIRequestContext['post']>[1]) {
  const response = await request.post(path, { headers: researcherAuth, maxRedirects: 0, ...body });
  expect(response.ok(), `${path} was refused: ${await response.text()}`).toBeTruthy();
  return await response.json() as { path: string };
}

test('an amendment starts from what its study holds', async ({ request }) => {
  const study = await createSchema(request, 'Follow-up story study', `${REGISTRY}/v1`);
  const amendment = await createSchema(request, 'Follow-up story amendment', CURRENT_REGISTRY_VERSION);
  await offerFollowUp(request, `${study}/v1`, amendment);
  for (const part of LINKED) {
    await carryOver(request, `${amendment}/v1/${part}`, `${study}/v1/${part}`);
  }
  const protocol = writePdf([ [ 'The study protocol' ] ]);

  const original = await startStudy(request, uniqueTitle('Caffeine and code quality'), `${study}/v1`);
  await send(request, `${original}.save.json`, { form: { [QUESTION]: 'Does caffeine help?' } });
  await send(request, `${original}.attachDocument.json`, { multipart: {
    requirement: PROTOCOL,
    file: { name: 'protocol.pdf', mimeType: 'application/pdf', buffer: protocol },
  } });
  // The field the newer version of the registry dropped comes too, for the researcher to remove
  const chosen = await chooseData(request, original, [ IN_BOTH, ONLY_IN_V1 ]);
  expect(chosen.ok(), `the data could not be chosen: ${await chosen.text()}`).toBeTruthy();

  const { path: followUp } = await send(request, `${original}.followUp.json`, { form: { kind: KIND } });

  expect(followUp).not.toBe(original);
  const about = await requirementOnForm(request, followUp, 'about');
  expect(about?.items?.[0].value).toEqual([ 'Does caffeine help?' ]);
  const data = await requirementOnForm(request, followUp, DATA_REQUIREMENT_NAME);
  expect(data?.fields).toEqual([ IN_BOTH, ONLY_IN_V1 ]);
  const document = await requirementOnForm(request, followUp, PROTOCOL);
  expect(document?.attached).toHaveLength(1);
  const [ attached ] = document?.attached ?? [];
  expect(attached.title).toBe('protocol.pdf');
  expect(attached.path, 'the file is the follow-up\'s own').toContain(followUp);
  const file = await request.get(attached.path ?? '', { headers: researcherAuth });
  expect(await file.body()).toEqual(protocol);

  // The researcher can add to the selection before removing the dropped field
  const added = await chooseData(request, followUp, [ IN_BOTH, ONLY_IN_V1, VISIT_DATE ]);
  expect(added.ok(), `the data could not be changed: ${await added.text()}`).toBeTruthy();
});
