# Personal plan usage

This fork adds an optional usage meter on the CPU panel's free border.
The normal btop binary needs no quota provider. To enable the meter on macOS,
install Node.js 20+ and a signed-in quota provider, then run from this checkout:

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --target btop -j 4
mkdir -p ~/.local/bin
install -m 755 build/btop ~/.local/bin/btop-plan-bin
install -m 755 btop-plan.mjs ~/.local/bin/btop-plan
~/.local/bin/btop-plan
```

The launcher passes arguments to btop and runs `apkit quota --json` at startup
and 60 seconds after each query. Set `BTOP_QUOTA_CLI` to another executable
with the same arguments and output shape. Only the first effective USD window
is shown. Reset times use local time and epoch milliseconds. Example input:

```json
{"currency":"USD","windows":[{"used_percent":42,"remaining_amount":58,"reset_time":1800000000000}],"booster":{"currency":"USD","remaining_amount":5}}
```

The bar shows usage. The two dollar amounts show the remaining base quota
and extra pack balance separately. Narrow terminals drop the pack, reset
time and meter as needed. Keep the CPU panel visible (key `1` toggles it).
A failed query or 15-second timeout displays `unavailable` until the next
successful refresh. Run the provider separately to diagnose login issues.

The launcher sends only formatted numbers and fixed labels over a private
socket. It writes no quota cache and never passes provider stderr to btop.
Account balances are visible on screen when sharing a terminal.
