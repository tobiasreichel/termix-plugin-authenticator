import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AccountsTable = any;

export function registerOperations(
  ctx: PluginContext,
  accountsTable: AccountsTable,
): void {
  if (typeof ctx.operations?.register !== "function") return;
  const client = () => ctx.db.client<BetterSQLite3Database>();

  ctx.operations.register("authenticator.count-accounts", {
    run: async () => {
      const userId = ctx.currentActor() as string;
      const rows = await (
        await client()
      )
        .select()
        .from(accountsTable)
        .where(eq(accountsTable.userId, userId));
      return {
        summary: `${rows.length} accounts`,
        data: {
          value: rows.length,
          status: "ok",
          label: `${rows.length} accounts`,
        },
      };
    },
  });
}
