<div align="center">

<img src="https://termix.site/img/logo.svg" width="120" alt="Termix Logo" />

<h1>Authenticator</h1>

<p>A personal TOTP vault for <a href="https://github.com/Termix-SSH/Termix">Termix</a> — save secrets and copy live codes</p>

<p>
  <a href="https://scorecard.dev/viewer/?uri=github.com/tobiasreichel/termix-plugin-authenticator"><img alt="OpenSSF Scorecard" src="https://img.shields.io/ossf-scorecard/github.com/tobiasreichel/termix-plugin-authenticator?label=OpenSSF%20Scorecard&style=flat&color=F39044&labelColor=1a1a1a" /></a>
</p>

</div>

<br />

## Overview

Authenticator keeps TOTP secrets for the sites and apps you use, and shows live codes you can copy — like Authy or Google Authenticator, inside Termix.

It is **not** the official login second factor. For signing into Termix with a code, install the official [TOTP](https://docs.termix.site/plugins/totp) plugin.

<br />

## Features

- Save accounts from a Base32 secret or an `otpauth://totp/...` URI
- Live codes with a countdown; click to copy
- Favorites, search, edit and delete
- Optional hide-until-clicked for shared screens
- Secrets sealed by Termix (`secrets:own`); never sent back to the browser after save
- No outbound network, tracking or telemetry

See [docs/index.md](docs/index.md) for the full guide.

<br />

## Install

1. Turn on the **community** registry in Termix under Plugins → Registries (once this plugin is listed), **or** download `authenticator-1.0.0.tmxplug` from [Releases](https://github.com/tobiasreichel/termix-plugin-authenticator/releases) and use **Install from file** (Plugin developer mode required until it is in the registry).
2. Open **Authenticator** from the sidebar.

Needs Termix 26.11.2 or newer.

<br />

## Develop

You need Node 24 and a Termix server you are an admin on (a local Docker one is fine).

```bash
npm install
npm test
npm run typecheck
npm run validate
npm run build
```

To try it live, turn on Plugin developer mode in Settings → General, make an API key under Settings → API keys, then:

```bash
npx termix-plugin dev --server http://localhost:8080 --key tmx_your_key
```

It rebuilds and reinstalls on every save.

<br />

## Support

Bugs and ideas go in [this repo's issues](https://github.com/tobiasreichel/termix-plugin-authenticator/issues). Problems with Termix itself go in the [Termix repo](https://github.com/Termix-SSH/Termix).

<br />

## License

Apache License 2.0. See [LICENSE](LICENSE).
