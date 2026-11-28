Authenticator is a personal TOTP vault inside Termix. Save secrets for the sites and apps you use, then copy live codes when you need them — like Authy or Google Authenticator.

This plugin does **not** protect signing into Termix. For login two-factor, install the official [TOTP](https://docs.termix.site/plugins/totp) plugin.

## Turn it on

1. Install Authenticator from the Plugins tab (with the community registry on), or install a `.tmxplug` from Releases while Plugin developer mode is on.
2. Open **Authenticator** from the sidebar.

Each person only sees their own accounts. Using the tab needs the **Use Authenticator** permission, which admins and users get by default.

## Add an account

Press **Add account**, then either:

- Paste an `otpauth://totp/...` URI from an export or setup screen, or
- Enter the Base32 secret the site showed you, plus an issuer and account name.

Secrets are sealed with Termix (`secrets:own`) and never sent back to the browser after you save them. Codes are generated on the server for the signed-in user only.

## Use a code

Codes refresh on their period (usually 30 seconds). Click a row or **Copy code** to put the current code on the clipboard. Favorites stay at the top. Search filters by issuer, account name and notes.

## Hide codes

In Settings → Authenticator, turn on **Hide codes until clicked** if you do not want codes visible on a shared screen.

## Privacy

- No outbound network calls, tracking or telemetry.
- Account data stays in this Termix install, in plugin tables owned by Authenticator.
- Deleting an account removes its sealed secret from the database.
