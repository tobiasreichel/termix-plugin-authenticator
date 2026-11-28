import http from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type Router } from "express";
import {
  createMockCtx,
  createTestDb,
  type MockPluginContext,
  type TestDb,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import manifestJson from "../../manifest.json";
import { activate } from "../../src/backend/index.js";
import { generateTotp } from "../../src/backend/totp.js";

const pluginDir = fileURLToPath(new URL("../..", import.meta.url));
const manifest = manifestJson as unknown as PluginManifest;

const DEMO_SECRET = "JBSWY3DPEHPK3PXP";

let db: TestDb;
let mock: MockPluginContext;
let server: http.Server;
let port: number;

beforeEach(async () => {
  db = await createTestDb(pluginDir);
  db.sqlite
    .prepare("INSERT INTO users (id, username) VALUES (?, ?)")
    .run("user-1", "user-1");

  let router: Router | null = null;
  mock = createMockCtx({
    pluginId: manifest.id,
    manifest,
    sandbox: true,
    capabilities: manifest.capabilities,
    db: db.database,
    router: () => (router = express.Router()),
    permissions: ["authenticator.use"],
  });
  await activate(mock.ctx);

  const app = express();
  app.use(express.json());
  app.use((_req, _res, next) => {
    mock.setActor("user-1");
    next();
  });
  app.use((req, res, next) => router!(req, res, next));
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

async function request(method: string, path: string, body?: unknown) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  return { status: response.status, body: parsed };
}

describe("authenticator routes", () => {
  it("adds an account from a secret and lists a live code", async () => {
    const created = await request("POST", "/accounts", {
      secret: DEMO_SECRET,
      issuer: "Example",
      label: "alice@example.com",
    });
    expect(created.status).toBe(201);
    expect(created.body.account.label).toBe("alice@example.com");
    expect(created.body.account.code).toMatch(/^\d{6}$/);
    expect(created.body.account).not.toHaveProperty("secretSealed");

    const expected = generateTotp(DEMO_SECRET).code;
    expect(created.body.account.code).toBe(expected);

    const list = await request("GET", "/accounts");
    expect(list.status).toBe(200);
    expect(list.body.accounts).toHaveLength(1);
    expect(list.body.accounts[0].issuer).toBe("Example");
    expect(list.body.accounts[0].code).toBe(expected);
  });

  it("imports an otpauth URI", async () => {
    const created = await request("POST", "/accounts", {
      uri: `otpauth://totp/GitHub:octocat?secret=${DEMO_SECRET}&issuer=GitHub&digits=6&period=30`,
    });
    expect(created.status).toBe(201);
    expect(created.body.account.issuer).toBe("GitHub");
    expect(created.body.account.label).toBe("octocat");
  });

  it("refuses an invalid secret", async () => {
    const created = await request("POST", "/accounts", {
      secret: "not-base32!!!",
      label: "bad",
    });
    expect(created.status).toBe(400);
    expect(created.body.error).toBe("invalid_secret");
  });

  it("updates and deletes an owned account", async () => {
    const created = await request("POST", "/accounts", {
      secret: DEMO_SECRET,
      label: "one",
    });
    const id = created.body.account.id as number;

    const patched = await request("PATCH", `/accounts/${id}`, {
      label: "two",
      favorite: true,
    });
    expect(patched.status).toBe(200);
    expect(patched.body.account.label).toBe("two");
    expect(patched.body.account.favorite).toBe(true);

    const deleted = await request("DELETE", `/accounts/${id}`);
    expect(deleted.status).toBe(204);

    const list = await request("GET", "/accounts");
    expect(list.body.accounts).toEqual([]);
  });
});
