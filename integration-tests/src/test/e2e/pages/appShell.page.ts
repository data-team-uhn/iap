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

import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The application shell: the bar that is there whatever page a signed-in person is on.
 *
 * Everything here is located the way a person finds it — the account control by the name it announces,
 * the menu item by its text — so these steps break when the shell stops being usable rather than when it
 * is restyled.
 */
export class AppShell {
  constructor(private readonly page: Page) {}

  /**
   * Ends the session through the account menu, the way a person leaves.
   *
   * Waits for the sign-in page rather than for the click: signing out is a navigation to Sling's logout
   * endpoint, so the session is only really gone once that has landed, and a story that carried on
   * immediately would do its next step as whoever was still signed in.
   */
  async signOut(): Promise<void> {
    await this.openAccountMenu();
    await this.page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(this.page).toHaveURL(/\/login/);
  }

  /**
   * Puts on a different persona, the way a person does: in the account menu, where each persona is a radio
   * item. Choosing one closes the menu, so waiting for the menu to close waits for the switch.
   *
   * @param persona the label of the persona to wear, e.g. `Reviewer`
   */
  async actAs(persona: string): Promise<void> {
    await this.openAccountMenu();
    await this.page.getByRole('menuitemradio', { name: persona }).click();
    await this.accountMenuClosed();
  }

  /** The persona the account menu says is on, which is its checked radio item. */
  async actingAs(): Promise<string> {
    await this.openAccountMenu();
    const persona = await this.page.getByRole('menuitemradio', { checked: true }).textContent();
    await this.page.keyboard.press('Escape');
    await this.accountMenuClosed();
    return (persona ?? '').trim();
  }

  /** Who the shell says is signed in, which is the account control's own name for itself. */
  async signedInAs(): Promise<string> {
    const label = await this.accountButton().getAttribute('aria-label');
    return (label ?? '').replace('Account: ', '');
  }

  /**
   * Opens the administration console from the application bar. The bar offers it as a button where there is room
   * for it, and as a line in its "More" menu where there is not, such as on a phone.
   */
  async openAdministration(): Promise<void> {
    const more = this.page.getByRole('button', { name: 'More', exact: true });
    const button = this.page.getByRole('button', { name: 'Administration' });
    await expect(more.or(button)).toBeVisible();
    if (await more.isVisible()) {
      await more.click();
      await this.page.getByRole('menuitem', { name: 'Administration' }).click();
    } else {
      await button.click();
    }
  }

  private accountButton(): Locator {
    return this.page.getByRole('button', { name: /^Account:/ });
  }

  /**
   * Opens the menu holding the account's lines: the avatar's where the bar has room for it, and otherwise the "More"
   * menu, which carries them below the page's own actions.
   */
  private async openAccountMenu(): Promise<void> {
    const more = this.page.getByRole('button', { name: 'More', exact: true });
    await expect(more.or(this.accountButton())).toBeVisible();
    await (await more.isVisible() ? more : this.accountButton()).click();
  }

  private async accountMenuClosed(): Promise<void> {
    await expect(this.page.getByRole('menu')).toHaveCount(0);
  }
}
