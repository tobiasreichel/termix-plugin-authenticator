import { KeyRound, Star, Copy, Trash2, Pencil } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  useSettings,
  useToast,
  useTranslation,
  type TabProps,
  type TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import {
  AddButton,
  Button,
  EmptyState,
  FormFooter,
  InlineView,
  ListRow,
  ListRowAction,
  LoadingState,
  PanelList,
  PanelSearch,
  PanelShell,
  SecretField,
  SwitchRow,
  TextField,
  copyToClipboard,
  useConfirm,
} from "@termix-ssh/plugin-sdk/ui";

const TAB_ID = "authenticator";

interface Account {
  id: number;
  issuer: string;
  label: string;
  algorithm: string;
  digits: number;
  period: number;
  notes: string;
  favorite: boolean;
  sortOrder: number;
  code: string | null;
  expiresIn: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
}

interface AccountsResponse {
  accounts: Account[];
  serverTime: number;
}

function formatCode(code: string | null, digits: number): string {
  if (!code) return "•".repeat(Math.min(digits, 8));
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  return code;
}

function createTab(app: TermixApp) {
  return function AuthenticatorTab({ isVisible }: TabProps) {
    const { t } = useTranslation();
    const toast = useToast();
    const confirm = useConfirm();
    const { values: userSettings } = useSettings("user");
    const hideCodes = Boolean(userSettings?.hideCodes);

    const [accounts, setAccounts] = useState<Account[]>([]);
    const [fetchedAt, setFetchedAt] = useState(0);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [query, setQuery] = useState("");
    const [view, setView] = useState<"list" | "add" | "edit">("list");
    const [editing, setEditing] = useState<Account | null>(null);
    const [revealed, setRevealed] = useState<Record<number, boolean>>({});
    const [now, setNow] = useState(Date.now());

    const [draftUri, setDraftUri] = useState("");
    const [draftSecret, setDraftSecret] = useState("");
    const [draftIssuer, setDraftIssuer] = useState("");
    const [draftLabel, setDraftLabel] = useState("");
    const [draftNotes, setDraftNotes] = useState("");
    const [draftFavorite, setDraftFavorite] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = async () => {
      try {
        const { data } = await app.api.get<AccountsResponse>("/accounts");
        setAccounts(data.accounts);
        setFetchedAt(Date.now());
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      if (!isVisible) return;
      void load();
    }, [isVisible]);

    useEffect(() => {
      if (!isVisible || view !== "list") return;
      const id = window.setInterval(() => setNow(Date.now()), 1000);
      return () => window.clearInterval(id);
    }, [isVisible, view]);

    const elapsed = fetchedAt
      ? Math.max(0, Math.floor((now - fetchedAt) / 1000))
      : 0;

    useEffect(() => {
      if (
        !isVisible ||
        view !== "list" ||
        accounts.length === 0 ||
        !fetchedAt
      ) {
        return;
      }
      const remaining = accounts.map((account) =>
        Math.max(0, account.expiresIn - elapsed),
      );
      if (remaining.some((value) => value <= 0)) void load();
    }, [elapsed, isVisible, view, accounts, fetchedAt]);

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return accounts;
      return accounts.filter((account) => {
        const hay =
          `${account.issuer} ${account.label} ${account.notes}`.toLowerCase();
        return hay.includes(q);
      });
    }, [accounts, query]);

    const resetDraft = () => {
      setDraftUri("");
      setDraftSecret("");
      setDraftIssuer("");
      setDraftLabel("");
      setDraftNotes("");
      setDraftFavorite(false);
      setEditing(null);
    };

    const openAdd = () => {
      resetDraft();
      setView("add");
    };

    const openEdit = (account: Account) => {
      setEditing(account);
      setDraftIssuer(account.issuer);
      setDraftLabel(account.label);
      setDraftNotes(account.notes);
      setDraftFavorite(account.favorite);
      setView("edit");
    };

    const closeForm = () => {
      resetDraft();
      setView("list");
    };

    const saveAdd = async () => {
      setSaving(true);
      try {
        await app.api.post("/accounts", {
          uri: draftUri.trim() || undefined,
          secret: draftSecret.trim() || undefined,
          issuer: draftIssuer.trim() || undefined,
          label: draftLabel.trim() || undefined,
          notes: draftNotes.trim() || undefined,
          favorite: draftFavorite,
        });
        closeForm();
        await load();
        toast.success(t("toast.added"));
      } catch {
        toast.error(t("toast.saveFailed"));
      } finally {
        setSaving(false);
      }
    };

    const saveEdit = async () => {
      if (!editing) return;
      setSaving(true);
      try {
        await app.api.patch(`/accounts/${editing.id}`, {
          issuer: draftIssuer.trim(),
          label: draftLabel.trim(),
          notes: draftNotes.trim(),
          favorite: draftFavorite,
        });
        closeForm();
        await load();
        toast.success(t("toast.updated"));
      } catch {
        toast.error(t("toast.saveFailed"));
      } finally {
        setSaving(false);
      }
    };

    const onFormSubmit = (event: FormEvent) => {
      event.preventDefault();
      void (view === "add" ? saveAdd() : saveEdit());
    };

    const remove = async (account: Account) => {
      const name = account.issuer
        ? `${account.issuer} (${account.label})`
        : account.label;
      const ok = await confirm({
        title: t("confirm.deleteTitle"),
        description: t("confirm.deleteBody", { name }),
        confirmLabel: t("confirm.delete"),
        destructive: true,
      });
      if (!ok) return;
      try {
        await app.api.delete(`/accounts/${account.id}`);
        await load();
        toast.success(t("toast.deleted"));
      } catch {
        toast.error(t("toast.deleteFailed"));
      }
    };

    const copyCode = async (account: Account) => {
      if (!account.code) return;
      const ok = await copyToClipboard(account.code);
      if (ok) toast.success(t("toast.copied"));
      else toast.error(t("toast.copyFailed"));
    };

    const formOpen = view === "add" || view === "edit";
    const isAdd = view === "add";

    return (
      <>
        <PanelShell
          icon={<KeyRound className="size-4" />}
          title={t("tab.title")}
          docs="index"
          toolbar={
            <div className="flex w-full items-center gap-2">
              <PanelSearch
                value={query}
                onChange={setQuery}
                placeholder={t("tab.search")}
              />
              <AddButton onClick={openAdd} label={t("tab.add")} />
            </div>
          }
        >
          {loading ? (
            <LoadingState />
          ) : failed ? (
            <EmptyState title={t("tab.error")} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title={query ? t("tab.noResults") : t("tab.empty")}
              hint={query ? undefined : t("tab.emptyHint")}
              action={
                query ? undefined : (
                  <Button type="button" onClick={openAdd}>
                    {t("tab.add")}
                  </Button>
                )
              }
            />
          ) : (
            <PanelList>
              {filtered.map((account, index) => {
                const expiresIn = Math.max(0, account.expiresIn - elapsed);
                const shown =
                  !hideCodes || revealed[account.id] ? account.code : null;
                const progress =
                  account.period > 0
                    ? Math.max(0, Math.min(1, expiresIn / account.period))
                    : 0;
                const urgent = expiresIn <= 5;
                const subtitle = account.issuer
                  ? account.label
                  : account.notes || undefined;
                return (
                  <ListRow
                    key={account.id}
                    stripe={index}
                    title={account.issuer || account.label}
                    meta={subtitle}
                    onClick={() => void copyCode(account)}
                    trailing={
                      <div className="flex min-w-[7rem] flex-col items-end gap-1">
                        <button
                          type="button"
                          className={`font-mono text-lg tracking-wider ${
                            urgent ? "text-destructive" : "text-foreground"
                          }`}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (hideCodes && !revealed[account.id]) {
                              setRevealed((prev) => ({
                                ...prev,
                                [account.id]: true,
                              }));
                              return;
                            }
                            void copyCode(account);
                          }}
                        >
                          {formatCode(shown, account.digits)}
                        </button>
                        <div className="h-1 w-16 overflow-hidden bg-border">
                          <div
                            className={`h-full ${
                              urgent ? "bg-destructive" : "bg-accent-brand"
                            }`}
                            style={{ width: `${progress * 100}%` }}
                          />
                        </div>
                      </div>
                    }
                    actions={
                      <>
                        <ListRowAction
                          label={t("row.copy")}
                          onClick={() => void copyCode(account)}
                        >
                          <Copy className="size-3.5" />
                        </ListRowAction>
                        <ListRowAction
                          label={t("row.favorite")}
                          onClick={async () => {
                            try {
                              await app.api.patch(`/accounts/${account.id}`, {
                                favorite: !account.favorite,
                              });
                              await load();
                            } catch {
                              toast.error(t("toast.saveFailed"));
                            }
                          }}
                        >
                          <Star
                            className={`size-3.5 ${
                              account.favorite ? "fill-current" : ""
                            }`}
                          />
                        </ListRowAction>
                        <ListRowAction
                          label={t("row.edit")}
                          onClick={() => openEdit(account)}
                        >
                          <Pencil className="size-3.5" />
                        </ListRowAction>
                        <ListRowAction
                          label={t("row.delete")}
                          tone="destructive"
                          onClick={() => void remove(account)}
                        >
                          <Trash2 className="size-3.5" />
                        </ListRowAction>
                      </>
                    }
                  />
                );
              })}
            </PanelList>
          )}
        </PanelShell>

        <InlineView
          open={formOpen}
          onOpenChange={(open) => {
            if (!open) closeForm();
          }}
          title={isAdd ? t("form.addTitle") : t("form.editTitle")}
          footer={
            <FormFooter
              onCancel={closeForm}
              onSave={() => void (isAdd ? saveAdd() : saveEdit())}
              saveLabel={isAdd ? t("form.add") : t("form.save")}
              saving={saving}
              form="authenticator-account-form"
              saveType="submit"
            />
          }
        >
          <form
            id="authenticator-account-form"
            className="flex flex-col gap-3 p-4"
            onSubmit={onFormSubmit}
          >
            {isAdd && (
              <>
                <TextField
                  label={t("form.uri")}
                  hint={t("form.uriHint")}
                  value={draftUri}
                  onChange={setDraftUri}
                  placeholder="otpauth://totp/..."
                />
                <SecretField
                  label={t("form.secret")}
                  hint={t("form.secretHint")}
                  value={draftSecret}
                  onChange={setDraftSecret}
                />
              </>
            )}
            <TextField
              label={t("form.issuer")}
              value={draftIssuer}
              onChange={setDraftIssuer}
            />
            <TextField
              label={t("form.label")}
              value={draftLabel}
              onChange={setDraftLabel}
            />
            <TextField
              label={t("form.notes")}
              value={draftNotes}
              onChange={setDraftNotes}
            />
            <SwitchRow
              label={t("form.favorite")}
              checked={draftFavorite}
              onChange={setDraftFavorite}
            />
          </form>
        </InlineView>
      </>
    );
  };
}

export function activate(app: TermixApp): void {
  app.registerRailItem({
    id: TAB_ID,
    icon: KeyRound,
    titleKey: "tab.title",
    kind: "tab",
    permission: "use",
  });
  app.registerTab(TAB_ID, createTab(app), {
    icon: KeyRound,
    titleKey: "tab.title",
    singleton: true,
    hostless: true,
  });
}
