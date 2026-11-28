import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

describe(`${manifest.id} activate`, () => {
  it("registers the rail item and tab", async () => {
    rendered = await renderWithApp(plugin, { manifest, locales });
    expect(rendered.registered.tabs()).toEqual(["authenticator"]);
    expect(rendered.registered.railItems()).toEqual([
      expect.objectContaining({
        id: "authenticator",
        permission: "authenticator.use",
      }),
    ]);
  });

  it("shows accounts and copies a code", async () => {
    const get = vi.fn(async () => ({
      data: {
        serverTime: Date.now(),
        accounts: [
          {
            id: 1,
            issuer: "GitHub",
            label: "octocat",
            algorithm: "SHA1",
            digits: 6,
            period: 30,
            notes: "",
            favorite: false,
            sortOrder: 0,
            code: "123456",
            expiresIn: 20,
            createdAt: "",
            updatedAt: "",
          },
        ],
      },
    }));
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      api: { get } as never,
    });
    rendered.renderTab("authenticator", { isVisible: true });
    expect(await screen.findByText("GitHub")).toBeTruthy();
    expect(screen.getByText("123 456")).toBeTruthy();
  });

  it("shows the empty state when there are no accounts", async () => {
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      api: {
        get: vi.fn(async () => ({
          data: { accounts: [], serverTime: Date.now() },
        })),
      } as never,
    });
    rendered.renderTab("authenticator", { isVisible: true });
    expect(await screen.findByText(locales.tab.empty)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: locales.tab.add }));
    expect(await screen.findByText(locales.form.addTitle)).toBeTruthy();
  });
});
