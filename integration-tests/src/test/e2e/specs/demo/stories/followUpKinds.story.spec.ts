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

import { ADMIN, basicAuth, signInAs } from '../../../support/auth';
import { DATA_STUDY_SCHEMA_VERSION, RESEARCHER, startStudy } from '../../../support/dataStudyDemo';
import { copyIntoNewSchema, send } from '../../../support/schemas';
import { uniqueTitle } from '../../../support/titles';

/**
 * An administrator lets studies be amended, and later stops it. The amendment's schema is still being written when it
 * is offered, so nobody can start one until it is published.
 *
 * End to end, because the page writes the link that starting a follow-up reads, each through its own deployed
 * workflow. A story, because it adds two schemas.
 */

const KIND = 'Amendment';

/** The researcher's request to amend a study. */
const amend = (request: APIRequestContext, study: string) => request.post(`${study}.followUp.json`, {
  headers: basicAuth(RESEARCHER), form: { kind: KIND }, maxRedirects: 0,
});

/** Checks that the researcher cannot amend a study, and is told why. */
async function cannotAmend(request: APIRequestContext, study: string, reason: string): Promise<void> {
  const refused = await amend(request, study);
  expect(refused.ok()).toBeFalsy();
  expect(await refused.text()).toContain(reason);
}

test('studies can be amended while their schema offers it', async ({ page, request }) => {
  const { schema, copy: { '@path': version } } =
    await copyIntoNewSchema(request, DATA_STUDY_SCHEMA_VERSION, uniqueTitle('Amendable study'), '1.0');
  const amendmentTitle = uniqueTitle('Study amendment');
  const { copy: { '@path': amendmentVersion } } =
    await copyIntoNewSchema(request, DATA_STUDY_SCHEMA_VERSION, amendmentTitle, '1.0');
  await send(request, version, 'activate');
  const study = await startStudy(request, uniqueTitle('Sleep and memory'), version);
  await signInAs(page, ADMIN);
  await page.goto(`/admin/schemas/${schema.replace('/Schemas/', '')}`);

  await test.step('the administrator offers a follow-up whose schema is not published yet', async () => {
    await expect(page.getByText('This schema has no follow-ups.')).toBeVisible();
    await page.getByRole('button', { name: 'Add follow-up' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Name' }).fill(KIND);
    await dialog.getByRole('combobox', { name: 'Schema' }).fill(amendmentTitle);
    await page.getByRole('option', { name: amendmentTitle }).click();
    await dialog.getByRole('button', { name: 'Add' }).click();
    await expect(dialog).toBeHidden();
  });

  const offer = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: amendmentTitle }) });

  await test.step('nobody can start one until it is published', async () => {
    await expect(offer).toContainText('until it has an active version');
    await cannotAmend(request, study, 'takes new submissions');

    await send(request, amendmentVersion, 'activate');
    await page.reload();
    await expect(offer).toContainText(KIND);
    await expect(offer).not.toContainText('No follow-up can be started');
  });

  const started = await amend(request, study);
  expect(started.ok(), `the study could not be amended: ${await started.text()}`).toBeTruthy();
  const { path: amendment } = await started.json() as { path: string };

  await test.step('once it is removed no other starts, and the one started stays', async () => {
    await offer.getByRole('button', { name: `Remove ${KIND}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: `Remove ${KIND}` }).click();
    await expect(page.getByText('This schema has no follow-ups.')).toBeVisible();

    await cannotAmend(request, study, `offers no follow-up of the kind ${KIND}`);
    const kept = await request.get(`${amendment}.json`, { headers: basicAuth(RESEARCHER) });
    expect(kept.status()).toBe(200);
  });
});
