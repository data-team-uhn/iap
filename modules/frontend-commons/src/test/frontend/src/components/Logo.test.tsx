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

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";

import { appTheme } from "@iap/frontend-commons/appTheme";
import Logo from "@iap/frontend-commons/components/Logo";

// Logo reads the deployment's branding from `<meta>` tags, so each test adds them and removes them
// afterwards. Only the metas go: the head also holds the styles emotion injected, which later
// renders need.
describe("Logo", () => {
  afterEach(() => {
    document.head.querySelectorAll("meta").forEach(meta => meta.remove());
  });

  const renderLogo = (
    source?: "app" | "affiliation",
    mode: "light" | "dark" = "light",
    compactOnPhone?: boolean,
  ) => render(
    <ThemeProvider theme={appTheme} defaultMode={mode}>
      <Logo source={source} compactOnPhone={compactOnPhone} />
    </ThemeProvider>
  );

  const seedMetas = (metas: Record<string, string>) => {
    for (const [name, content] of Object.entries(metas)) {
      const meta = document.createElement("meta");
      meta.name = name;
      meta.content = content;
      document.head.append(meta);
    }
  };

  it("renders the application logo named after the page title", () => {
    seedMetas({ title: "IAP", logoLight: "/logo.light.png" });

    renderLogo();

    const img = screen.getByRole("img", { name: "IAP" });
    expect(img).toHaveAttribute("src", "/logo.light.png");
  });

  it("picks the variant matching the active colour scheme", () => {
    seedMetas({ title: "IAP", logoLight: "/logo.light.png", logoDark: "/logo.dark.png" });

    renderLogo("app", "dark");

    expect(screen.getByRole("img", { name: "IAP" })).toHaveAttribute("src", "/logo.dark.png");
  });

  it("renders the affiliated institution's logo, named after the institution", () => {
    seedMetas({ affiliationLogoLight: "/affiliation.light.png", affiliationName: "Some Hospital" });

    renderLogo("affiliation");

    expect(screen.getByRole("img", { name: "Some Hospital" })).toHaveAttribute("src", "/affiliation.light.png");
  });

  it("renders nothing when the requested image is not configured", () => {
    seedMetas({ title: "IAP" });

    const { container } = renderLogo("affiliation");

    expect(container).toBeEmptyDOMElement();
  });

  it("follows the system scheme when that is what the deployment defaults to", () => {
    seedMetas({ title: "IAP", logoLight: "/logo.light.png", logoDark: "/logo.dark.png" });

    render(
      <ThemeProvider theme={appTheme} defaultMode="system">
        <Logo />
      </ThemeProvider>
    );

    // jsdom reports no colour-scheme preference, so the light variant stands in for the system one
    expect(screen.getByRole("img", { name: "IAP" })).toHaveAttribute("src", "/logo.light.png");
  });

  it("leaves the alt text empty when the image has no name to go with it", () => {
    seedMetas({ affiliationLogoLight: "/affiliation.light.png" });

    const { container } = renderLogo("affiliation");

    // An empty alt makes the image presentational, so it is queried directly rather than by role
    expect(container.querySelector("img")).toHaveAttribute("src", "/affiliation.light.png");
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  // What a phone fetches in place of the image
  const phoneSource = () => screen.getByRole("img", { name: "IAP" }).closest("picture")?.querySelector("source");

  it("gives a phone the compact mark for the active colour scheme, in place of the full logo", () => {
    seedMetas({ title: "IAP", logoDark: "/logo.dark.png", logoCompactDark: "/mark.dark.svg" });

    renderLogo("app", "dark", true);

    expect(phoneSource()).toHaveAttribute("srcset", "/mark.dark.svg");
    expect(phoneSource()).toHaveAttribute("media", "(max-width:599.95px)");
    const img = screen.getByRole("img", { name: "IAP" });
    expect(img).toHaveAttribute("src", "/logo.dark.png");
    expect(img).toHaveAttribute("data-compact");
  });

  it("shows the full logo on a phone too, where the deployment configures no compact mark", () => {
    seedMetas({ title: "IAP", logoLight: "/logo.light.png" });

    renderLogo("app", "light", true);

    expect(phoneSource()).toBeNull();
    const img = screen.getByRole("img", { name: "IAP" });
    expect(img).toHaveAttribute("src", "/logo.light.png");
    expect(img).not.toHaveAttribute("data-compact");
  });

  it("gives a phone IAP's own compact mark beside IAP's own full logo", () => {
    seedMetas({ title: "IAP", logoDark: "/libs/iap/resources/media/default/logo-dark.svg" });

    renderLogo("app", "dark", true);

    expect(phoneSource()).toHaveAttribute("srcset", "/libs/iap/resources/media/default/logo-compact-dark.svg");
  });

  it("shows the full logo at every width unless asked for the compact mark", () => {
    seedMetas({ title: "IAP", logoLight: "/logo.light.png", logoCompactLight: "/mark.light.svg" });

    renderLogo();

    expect(phoneSource()).toBeNull();
  });
});
