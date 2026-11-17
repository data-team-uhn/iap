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

import { expect, test } from '@playwright/test';

import { ADMIN, adminAuth, signInAs } from '../../support/auth';

/**
 * The demo's categories, which only this instance carries: a top category per kind of request, each
 * naming its schema, with the study types under the research proposal. Also the two things that can only
 * be asserted against real categories: that the tree endpoints return them, and that the administration
 * console shows them. The endpoints' behaviour on an empty tree is the platform suite's.
 */
test.describe('the demo categories', () => {
  test('installs the demo categories under /Categories', async ({ request }) => {
    const response = await request.get('/Categories.deep.json', { headers: adminAuth });
    expect(response.ok()).toBeTruthy();

    // Spelled out rather than typed loosely: what the test reads is exactly what it declares, and a
    // subcategory is serialized as a child object named after its node.
    const tree = (await response.json()) as {
      'jcr:primaryType'?: string;
      Proposal?: {
        label?: string;
        Retrospective?: { label?: string };
        Prospective?: { label?: string; Observational?: { SurveysEducation?: { label?: string } } };
      };
      PFQ?: { label?: string };
      EthicsReview?: { label?: string };
    };
    expect(tree['jcr:primaryType']).toBe('cat:CategoriesHomepage');
    expect(tree.Proposal?.label).toBe('Research proposal');
    expect(tree.PFQ?.label).toBe('Patient facing questionnaire');
    expect(tree.EthicsReview?.label).toBe('Ethics review demo');
    expect(tree.Proposal?.Retrospective?.label).toBe('Retrospective studies');
    expect(tree.Proposal?.Prospective?.label).toBe('Prospective studies');
    // A hierarchy, not a flat list: this one sits four levels down, so it also pins that `deep` really
    // does descend the whole subtree rather than stopping at the first generation.
    expect(tree.Proposal?.Prospective?.Observational?.SurveysEducation?.label).toBe('Surveys Education');
  });

  test('checks the loaded categories in', async ({ request }) => {
    // Categories are versionable, and content loaded into the repository by a bundle is checked out
    // unless the descriptor asks otherwise. Every demo category would then have no base version. The
    // `checkin:=true` directive on the initial content puts them in a committed state.
    // Editing or moving a category through its workflows checks it out and leaves it so; retiring and
    // reopening only change its tags.
    const response = await request.get('/Categories/Proposal/Retrospective.json', { headers: adminAuth });
    expect(response.ok()).toBeTruthy();

    const category = (await response.json()) as { 'jcr:isCheckedOut'?: boolean };
    expect(category['jcr:isCheckedOut']).toBe(false);
  });

  test('retires everything under a retired category', async ({ request }) => {
    // The one thing only a real repository can show: `retired` is an inheritable tag, so placing it on
    // a category makes Oak materialize it onto the whole subtree at commit time, into a separate
    // property. A mock enforces no node types and runs no commit editors, so this behaviour - the whole
    // reason retirement is a tag rather than a boolean - is invisible to the unit tests.
    const branch = '/Categories/Proposal/Prospective/Observational';
    const leaf = `${branch}/SurveysEducation`;
    const send = (event: string) => request.post(`${branch}.${event}.json`, { headers: adminAuth });

    expect((await send('retire')).ok()).toBeTruthy();
    try {
      const response = await request.get(`${leaf}.json`, { headers: adminAuth });
      expect(response.ok()).toBeTruthy();

      const category = (await response.json()) as { tags?: string[]; inheritedTags?: string[] };
      // Inherited, not placed: the leaf was never written to, and only the branch can be reopened
      expect(category.inheritedTags).toContain('retired');
      expect(category.tags ?? []).not.toContain('retired');
    } finally {
      await send('activate');
    }

    const restored = await request.get(`${leaf}.json`, { headers: adminAuth });
    expect(((await restored.json()) as { inheritedTags?: string[] }).inheritedTags ?? [])
      .not.toContain('retired');
  });

  test('lists the top categories through the pagination endpoint', async ({ request }) => {
    const response = await request.get('/Categories.paginate.json', { headers: adminAuth });
    expect(response.status()).toBe(200);

    const page = (await response.json()) as { totalrows: number; rows: { label?: string }[] };
    expect(page.totalrows).toBeGreaterThan(0);
    const labels = page.rows.map(row => row.label);
    expect(labels).toContain('Research proposal');
    expect(labels).toContain('Patient facing questionnaire');
  });

  test('summarises the demo categories on the administration console', async ({ page }) => {
    await signInAs(page, ADMIN);
    await page.goto('/admin');

    // Found by their chevrons: the schemas and workflows on the console share these labels. Top-level
    // categories start collapsed, so their subcategories are not on screen.
    await expect(page.getByRole('button', { name: 'Expand Research proposal', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Expand Patient facing questionnaire', exact: true }))
      .toBeVisible();
    await expect(page.getByText('Retrospective studies', { exact: true })).toBeHidden();
  });

  test('opens the category manager on the demo tree', async ({ page }) => {
    await signInAs(page, ADMIN);
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Manage: Submission categories' }).click();

    await expect(page).toHaveURL(/\/admin\/categories$/);
    await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit Retrospective studies' })).toBeVisible();
  });
});
