import type { Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { accounts } from "./tables.js";
import { registerOperations } from "./operations.js";
import { registerRoutes } from "./routes.js";

export async function activate(ctx: PluginContext) {
  const accountsTable = await ctx.db.define(accounts);
  registerRoutes(ctx.http.router<Router>(), ctx, accountsTable);
  registerOperations(ctx, accountsTable);
}

export async function deactivate() {
  // Everything registered through ctx is disposed by core.
}
