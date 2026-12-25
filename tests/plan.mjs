import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const quota = {
  currency: 'USD',
  windows: [{ used_percent: 41.7, remaining_amount: 58.3, reset_time: 1800000000000 }],
  booster: { currency: 'USD', remaining_amount: 5 },
  private: 'never forward this',
}

for (const [name, payload, expected] of [
  ['USD', JSON.stringify(quota), '42 $58.30 left | reset 01/15 08:00 | pack $5.00'],
  ['invalid response', 'not JSON', '-1 unavailable'],
  ['missing window', '{"currency":"USD","windows":[]}', '-1 unavailable'],
  ['other currency', JSON.stringify({ ...quota, currency: 'EUR' }), '-1 unavailable'],
]) {
  test(name, t => {
    const cwd = mkdtempSync(join(tmpdir(), 'plan-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    copyFileSync(new URL('../btop-plan.mjs', import.meta.url), join(cwd, 'btop-plan.mjs'))
    const cli = join(cwd, 'quota')
    writeFileSync(cli, '#!/bin/sh\necho "$PAYLOAD"\n', { mode: 0o700 })
    writeFileSync(join(cwd, 'btop-plan-bin'), '#!/bin/sh\nread -r line <&3 && echo "$line"\n', { mode: 0o700 })
    const output = execFileSync(process.execPath, ['btop-plan.mjs'], {
      cwd, encoding: 'utf8', timeout: 5000,
      env: { ...process.env, TZ: 'UTC', BTOP_QUOTA_CLI: cli, PAYLOAD: payload },
    })
    assert.equal(output.trim(), expected)
  })
}
