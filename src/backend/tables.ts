import {
  boolean,
  defineTable,
  id,
  integer,
  refUser,
  text,
  timestamp,
  varchar,
} from "@termix-ssh/plugin-sdk/db";

// Stored as p_authenticator_accounts. Secrets live in secretSealed (ctx.secrets.seal).
export const accounts = defineTable(
  "accounts",
  {
    id: id(),
    userId: refUser(),
    issuer: varchar(255).notNull().default(""),
    label: varchar(255).notNull(),
    secretSealed: text().notNull(),
    algorithm: varchar(16).notNull().default("SHA1"),
    digits: integer().notNull().default(6),
    period: integer().notNull().default(30),
    notes: text().notNull().default(""),
    favorite: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp().notNull().defaultNow(),
  },
  {
    indexes: [
      { name: "idx_p_authenticator_accounts_user_id", columns: ["userId"] },
    ],
  },
);

export const tables = [accounts];
