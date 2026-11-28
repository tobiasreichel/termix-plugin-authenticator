import type { Request, Response, Router } from "express";
import { and, asc, desc, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import {
  clampInt,
  generateTotp,
  isValidBase32,
  normalizeAlgorithm,
  normalizeSecret,
  parseOtpAuthUri,
  type TotpAlgorithm,
} from "./totp.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AccountsTable = any;

interface AccountRow {
  id: number;
  userId: string;
  issuer: string;
  label: string;
  secretSealed: string;
  algorithm: string;
  digits: number;
  period: number;
  notes: string;
  favorite: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export function registerRoutes(
  router: Router,
  ctx: PluginContext,
  accountsTable: AccountsTable,
): void {
  router.use(ctx.rbac.require("use") as never);

  const client = () => ctx.db.client<BetterSQLite3Database>();
  const actor = () => ctx.currentActor() as string;

  async function loadOwned(id: number): Promise<AccountRow | undefined> {
    const db = await client();
    const rows = (await db
      .select()
      .from(accountsTable)
      .where(
        and(eq(accountsTable.id, id), eq(accountsTable.userId, actor())),
      )) as AccountRow[];
    return rows[0];
  }

  async function toPublic(row: AccountRow) {
    const secret = await ctx.secrets.unseal(row.secretSealed);
    if (!secret) {
      return {
        id: row.id,
        issuer: row.issuer,
        label: row.label,
        algorithm: row.algorithm,
        digits: row.digits,
        period: row.period,
        notes: row.notes,
        favorite: Boolean(row.favorite),
        sortOrder: row.sortOrder,
        code: null as string | null,
        expiresIn: 0,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        error: "secret_unreadable",
      };
    }
    const totp = generateTotp(secret, {
      algorithm: normalizeAlgorithm(row.algorithm),
      digits: row.digits,
      period: row.period,
    });
    return {
      id: row.id,
      issuer: row.issuer,
      label: row.label,
      algorithm: row.algorithm,
      digits: row.digits,
      period: row.period,
      notes: row.notes,
      favorite: Boolean(row.favorite),
      sortOrder: row.sortOrder,
      code: totp.code,
      expiresIn: totp.expiresIn,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @openapi
   * /plugin-api/authenticator/accounts:
   *   get:
   *     summary: List the signed-in user's TOTP accounts with live codes
   *     tags:
   *       - Authenticator
   *     responses:
   *       200:
   *         description: Accounts with current codes, favorites first
   */
  router.get("/accounts", async (_req: Request, res: Response) => {
    const db = await client();
    const rows = (await db
      .select()
      .from(accountsTable)
      .where(eq(accountsTable.userId, actor()))
      .orderBy(
        desc(accountsTable.favorite),
        asc(accountsTable.sortOrder),
        asc(accountsTable.label),
      )) as AccountRow[];
    const accounts = [];
    for (const row of rows) {
      accounts.push(await toPublic(row));
    }
    res.json({ accounts, serverTime: Date.now() });
  });

  /**
   * @openapi
   * /plugin-api/authenticator/accounts:
   *   post:
   *     summary: Add a TOTP account from a secret or otpauth:// URI
   *     tags:
   *       - Authenticator
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               secret:
   *                 type: string
   *               uri:
   *                 type: string
   *               issuer:
   *                 type: string
   *               label:
   *                 type: string
   *               algorithm:
   *                 type: string
   *               digits:
   *                 type: integer
   *               period:
   *                 type: integer
   *               notes:
   *                 type: string
   *               favorite:
   *                 type: boolean
   *     responses:
   *       201:
   *         description: Account added
   *       400:
   *         description: Missing or invalid secret
   */
  router.post("/accounts", async (req: Request, res: Response) => {
    const parsed = resolveAccountInput(req.body);
    if ("error" in parsed) {
      return res.status(400).json({ error: parsed.error });
    }

    const sealed = await ctx.secrets.seal(parsed.secret);
    const now = new Date().toISOString();
    const db = await client();
    await db.insert(accountsTable).values({
      userId: actor(),
      issuer: parsed.issuer,
      label: parsed.label,
      secretSealed: sealed,
      algorithm: parsed.algorithm,
      digits: parsed.digits,
      period: parsed.period,
      notes: parsed.notes,
      favorite: parsed.favorite,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.persist();

    const rows = (await db
      .select()
      .from(accountsTable)
      .where(eq(accountsTable.userId, actor()))
      .orderBy(desc(accountsTable.id))) as AccountRow[];
    const created = rows[0];
    if (!created) {
      return res.status(500).json({ error: "create_failed" });
    }
    res.status(201).json({ account: await toPublic(created) });
  });

  /**
   * @openapi
   * /plugin-api/authenticator/accounts/{id}:
   *   patch:
   *     summary: Update an account's label, issuer, notes or favorite flag
   *     tags:
   *       - Authenticator
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: Account updated
   *       404:
   *         description: Account not found
   */
  router.patch("/accounts/:id", async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: "invalid_id" });
    }
    const existing = await loadOwned(id);
    if (!existing) {
      return res.status(404).json({ error: "not_found" });
    }

    const issuer =
      typeof req.body?.issuer === "string"
        ? req.body.issuer.trim().slice(0, 255)
        : existing.issuer;
    const label =
      typeof req.body?.label === "string"
        ? req.body.label.trim().slice(0, 255)
        : existing.label;
    const notes =
      typeof req.body?.notes === "string"
        ? req.body.notes.trim().slice(0, 2000)
        : existing.notes;
    const favorite =
      typeof req.body?.favorite === "boolean"
        ? req.body.favorite
        : Boolean(existing.favorite);

    if (!label) {
      return res.status(400).json({ error: "label_required" });
    }

    const db = await client();
    await db
      .update(accountsTable)
      .set({
        issuer,
        label,
        notes,
        favorite,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(accountsTable.id, id), eq(accountsTable.userId, actor())));
    await ctx.db.persist();

    const updated = await loadOwned(id);
    res.json({ account: await toPublic(updated!) });
  });

  /**
   * @openapi
   * /plugin-api/authenticator/accounts/{id}:
   *   delete:
   *     summary: Delete a TOTP account
   *     tags:
   *       - Authenticator
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       204:
   *         description: Account deleted
   *       404:
   *         description: Account not found
   */
  router.delete("/accounts/:id", async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: "invalid_id" });
    }
    const existing = await loadOwned(id);
    if (!existing) {
      return res.status(404).json({ error: "not_found" });
    }
    const db = await client();
    await db
      .delete(accountsTable)
      .where(and(eq(accountsTable.id, id), eq(accountsTable.userId, actor())));
    await ctx.db.persist();
    res.status(204).send();
  });
}

function resolveAccountInput(body: unknown):
  | {
      secret: string;
      issuer: string;
      label: string;
      algorithm: TotpAlgorithm;
      digits: number;
      period: number;
      notes: string;
      favorite: boolean;
    }
  | { error: string } {
  const input = (body ?? {}) as Record<string, unknown>;
  const uri = typeof input.uri === "string" ? input.uri.trim() : "";
  let secret = "";
  let issuer = typeof input.issuer === "string" ? input.issuer.trim() : "";
  let label = typeof input.label === "string" ? input.label.trim() : "";
  let algorithm = normalizeAlgorithm(input.algorithm);
  let digits = clampInt(Number(input.digits ?? 6), 6, 8);
  let period = clampInt(Number(input.period ?? 30), 15, 120);

  if (uri) {
    const parsed = parseOtpAuthUri(uri);
    if (!parsed) return { error: "invalid_uri" };
    secret = parsed.secret;
    if (!issuer) issuer = parsed.issuer;
    if (!label) label = parsed.label;
    algorithm = parsed.algorithm;
    digits = parsed.digits;
    period = parsed.period;
  } else if (typeof input.secret === "string") {
    secret = normalizeSecret(input.secret);
  }

  if (!isValidBase32(secret)) {
    return { error: "invalid_secret" };
  }
  if (!label) label = issuer || "Account";
  if (label.length > 255 || issuer.length > 255) {
    return { error: "label_too_long" };
  }

  const notes =
    typeof input.notes === "string" ? input.notes.trim().slice(0, 2000) : "";
  const favorite = Boolean(input.favorite);

  return {
    secret: normalizeSecret(secret),
    issuer,
    label,
    algorithm,
    digits,
    period,
    notes,
    favorite,
  };
}
