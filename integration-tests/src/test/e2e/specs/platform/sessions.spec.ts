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

import { LoginPage } from '../../pages/login.page';
import { ADMIN, signInThroughForm } from '../../support/auth';

/**
 * A local account's sign-in leaves two cookies: Sling's own, which names the user, and IAP's session, which
 * bounds how long the sign-in lasts. A browser that holds the first without a live session is one whose session
 * has ended, and it must be asked to sign in again.
 */
test.describe('a local account whose session has ended', () => {
  test('is sent back to the sign-in page, without the cookie that named it', async ({ page }) => {
    // Its own sign-in, not the shared administrator session, since the test ends it
    await signInThroughForm(page, ADMIN);
    const names = async (): Promise<string[]> => (await page.context().cookies()).map((cookie) => cookie.name);
    expect(await names()).toEqual(expect.arrayContaining(['sling.formauth', 'iap.session']));

    // What the browser holds once its session has ended
    await page.context().clearCookies({ name: 'iap.session' });
    const response = await page.goto('/');

    expect(response?.status()).toBe(200);
    await expect(new LoginPage(page).signIn).toBeVisible();
    expect(await names()).not.toContain('sling.formauth');
  });
});
