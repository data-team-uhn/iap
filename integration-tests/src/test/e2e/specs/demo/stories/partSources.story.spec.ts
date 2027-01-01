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

import { SchemaVersionPage } from '../../../pages/schemaVersion.page';
import { ADMIN, signInAs } from '../../../support/auth';
import {
  DATA_STUDY_SCHEMA_VERSION, requirementOnForm, sendAsResearcher, startStudy,
} from '../../../support/dataStudyDemo';
import { copyIntoNewSchema, send } from '../../../support/schemas';
import { uniqueTitle } from '../../../support/titles';

/**
 * An administrator has a question of an amendment start from the study's answer, and later has it start from nothing.
 * Amendments started in between have the answer, and later ones do not.
 *
 * End to end, because the page sets the link, its own workflow writes it, and starting a follow-up reads it. A story,
 * because it adds two schemas.
 */

const KIND = 'Amendment';

const QUESTION = 'What question is the study trying to answer?';

const ANSWER = 'Does caffeine help?';

/** Amends a study as the researcher, and returns what the amendment starts with for the question. */
async function answerInAmendmentOf(request: APIRequestContext, study: string): Promise<unknown> {
  const { path } = await sendAsResearcher(request, study, 'followUp', { form: { kind: KIND } });
  return (await requirementOnForm(request, path, 'about'))?.items?.[0].value;
}

test('an amendment starts from the answer an administrator picked', async ({ page, request }) => {
  const studyTitle = uniqueTitle('Carried study');
  const { schema: studySchema, copy: { '@path': studyVersion } } =
    await copyIntoNewSchema(request, DATA_STUDY_SCHEMA_VERSION, studyTitle, '1.0');
  const { schema: amendmentSchema, copy: { '@path': amendmentVersion } } =
    await copyIntoNewSchema(request, DATA_STUDY_SCHEMA_VERSION, uniqueTitle('Carried amendment'), '1.0');
  await send(request, studyVersion, 'activate');
  await send(request, amendmentVersion, 'activate');
  await send(request, studySchema, 'offerFollowUp', { kind: KIND, schema: amendmentSchema });
  const study = await startStudy(request, uniqueTitle('Coffee and code'), studyVersion);
  await sendAsResearcher(request, study, 'save', { form: { 'about/question': ANSWER } });

  await signInAs(page, ADMIN);
  await page.goto(`/admin/schemas/${amendmentVersion.replace('/Schemas/', '')}`);
  const outline = new SchemaVersionPage(page);
  const line = page.getByText(`Starts from “${QUESTION}” in ${studyTitle}`);
  const dialog = page.getByRole('dialog', { name: 'What this question starts from' });
  const source = dialog.getByRole('combobox', { name: studyTitle });

  await test.step('the question of a published amendment is set to start from the study\'s', async () => {
    await outline.action(QUESTION, 'What it starts from').click();
    await source.fill('What question');
    await page.getByRole('option', { name: `${QUESTION} (about/question)` }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(line).toBeVisible();
  });

  expect(await answerInAmendmentOf(request, study)).toEqual([ ANSWER ]);

  await test.step('and then to start from nothing', async () => {
    await outline.action(QUESTION, 'Change what it starts from').click();
    await source.fill('');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(line).toBeHidden();
  });

  expect(await answerInAmendmentOf(request, study) ?? []).toEqual([]);
});
