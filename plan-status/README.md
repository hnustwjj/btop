# Plan Usage for Codex and TRAE CLI

Requires Node.js 20+, an authenticated `apkit quota --json` command, and a
client with custom status lines. The two clients read the first personal USD
window. The meter shows usage, followed by base balance, local reset time
and the separate extra pack balance. No btop build is needed.

From the repository root, with ~/.local/bin on PATH:

```sh
mkdir -p ~/.local/bin
install -m 755 plan-status/plan-status.mjs ~/.local/bin/plan-status
plan-status line
```

Start either client with `plan-status codex` or `plan-status trae`. The
launcher passes temporary configuration overrides to the client. Use the
normal client command to restore your original footer. Codex can warn that
overrides select embedded mode instead of the shared background server.

For a persistent Codex plugin, keep the installed executable on PATH and
run these commands from the checkout instead of using the launcher:

```sh
codex plugin marketplace add "$PWD"
codex plugin add plan-status@plan-tools
```

Start Codex, open /statusline and select the Plan Usage provider.
To revert, select the default provider and run
`codex plugin remove plan-status@plan-tools`. Keep the checkout for the
local marketplace. The provider implements the
[Codex status line protocol](https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md).

TRAE uses the native command footer. For persistent use, merge these fields
into the existing ~/.trae/traecli.toml without duplicating a section:

```toml
[tui.statusline]
type = "command"
command = "plan-status line"
refresh_interval = 60
```

The provider ignores conversation content and does not save balances.
The Codex server caches the line in memory for 60 seconds. TRAE controls
refresh timing. A timeout or bad response displays unavailable. Run
`plan-status line` for a fresh check. Test with `node --test tests/plan-status.mjs`.

## Meter appearance

Keep both clients visually consistent with btop. The ten cells progress from
teal through yellow to red. The percentage matches the last filled cell.
Small muted squares indicate unused capacity, so the meter remains legible
without color. A nonzero displayed percentage lights at least one cell.
For plain terminal output use `NO_COLOR=1 plan-status line`. When checking
colors in a terminal emulator, check its truecolor support and NO_COLOR first.
