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

import { ADMIN, adminAuth, signInAs } from '../../../support/auth';
import { copyIntoNewSchema, link, linksOf } from '../../../support/schemas';
import { TIME_OFF_SCHEMA_VERSION } from '../../../support/timeOffDemo';
import { uniqueTitle } from '../../../support/titles';

/**
 * A study's schema is revised while its amendments are in use. Publishing the revision lets amendments start from
 * it, except for a question it no longer asks, which the administrator is told about.
 *
 * End to end, because a step of the deployed workflows adds the links, on another schema than the one published. The
 * page then works out what is missing. A story, because it adds two schemas.
 */

const START = 'details/startDate';

// No other question depends on it, so a revision can drop it
const END = 'details/endDate';

const ABSENCE = 'details/absenceType';

/** Sends an administrator's event, and returns the answer. */
async function send(request: APIRequestContext, path: string, event: string, form: Record<string, string> = {}) {
  const response = await request.post(`${path}.${event}.json`, { headers: adminAuth, form, maxRedirects: 0 });
  expect(response.ok(), `${event} on ${path}: ${await response.text()}`).toBeTruthy();
  return await response.json() as { path?: string };
}

/** The paths a part of the amendment starts from, sorted. */
async function sourcesOf(request: APIRequestContext, part: string): Promise<(string | undefined)[]> {
  return (await linksOf(request, part)).map(({ reference }) => reference).sort();
}

test('amendments start from a revised study', async ({ page, request }) => {
  const title = uniqueTitle('Revised study');
  const { schema: study, copy: { '@path': first } } =
    await copyIntoNewSchema(request, TIME_OFF_SCHEMA_VERSION, title, '1.0');
  const { schema: amendment, copy: { '@path': amending } } =
    await copyIntoNewSchema(request, TIME_OFF_SCHEMA_VERSION, uniqueTitle('Amendment'), '1.0');
  await link(request, study, 'followUp', amendment);
  await link(request, `${amending}/${START}`, 'carriesOver', `${first}/${START}`);
  await link(request, `${amending}/${END}`, 'carriesOver', `${first}/${END}`);
  await send(request, amending, 'activate');
  await send(request, first, 'activate');

  const { path: second = '' } = await send(request, study, 'createVersion', { version: '2.0', source: first });
  await send(request, `${second}/${END}`, 'discard');
  await send(request, second, 'activate');

  expect(await sourcesOf(request, `${amending}/${START}`), 'the old link stays, for the studies already filed')
    .toEqual([ `${first}/${START}`, `${second}/${START}` ]);
  expect(await sourcesOf(request, `${amending}/${END}`)).toEqual([ `${first}/${END}` ]);

  // Linked by hand to the old version, after the new one was published
  await link(request, `${amending}/${ABSENCE}`, 'carriesOver', `${first}/${ABSENCE}`);
  await signInAs(page, ADMIN);
  await page.goto(`/admin/schemas/${second.replace('/Schemas/', '')}`);
  const notice = page.getByRole('note').filter({ hasText: 'no longer carry over' });
  await expect(notice.getByRole('listitem')).toHaveCount(2);
  await expect(notice.getByRole('listitem').filter({ hasText: 'can be linked to a matching part' })).toHaveCount(1);

  await notice.getByRole('button', { name: 'Link matching parts' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Link matching parts' }).click();

  await expect(notice.getByRole('listitem')).toHaveCount(1);
  await expect(notice.getByRole('listitem')).toContainText('has no matching part');
  expect(await sourcesOf(request, `${amending}/${ABSENCE}`)).toEqual([ `${first}/${ABSENCE}`, `${second}/${ABSENCE}` ]);
});
