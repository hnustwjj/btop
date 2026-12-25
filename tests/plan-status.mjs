import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../plan-status/plan-status.mjs', import.meta.url))
const sample = { currency: 'USD', windows: [{ used_percent: 42, remaining_amount: 123.45,
  reset_time: 1800000000000 }], booster: { currency: 'USD', remaining_amount: 4.23 } }
const expected = 'Plan ━━━━────── 42% used · $123.45 left · reset 01/15 08:00 · pack $4.23'

function fixture(t, payload) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cli = join(dir, 'quota')
  writeFileSync(cli, '#!/bin/sh\n[ "$*" = "quota --json" ] || exit 1\necho "$DATA"\n', { mode: 0o700 })
  return { ...process.env, TZ: 'UTC', PLAN_QUOTA_CLI: cli, DATA: JSON.stringify(payload) }
}

for (const [name, data, output] of [
  ['personal balance', sample, expected],
  ['no quota', { windows: [] }, 'Plan · unavailable'],
  ['wrong currency', { ...sample, currency: 'EUR' }, 'Plan · unavailable'],
  ['invalid number', { currency: 'USD', windows: [{ used_percent: 30, remaining_amount: 'secret' }] }, 'Plan · unavailable'],
]) {
  test(name, t => {
    const env = fixture(t, data)
    assert.equal(execFileSync(process.execPath, [script, 'line'], { env, encoding: 'utf8' }).trim(), output)
  })
}

test('Codex discovers the footer and obtains the same balance as TRAE', { timeout: 5000 }, async t => {
  const child = spawn(process.execPath, [script, 'mcp'], { env: fixture(t, sample) })
  t.after(() => child.kill())
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  async function request(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n')
    return JSON.parse((await lines.next()).value).result
  }
  const { tools } = await request('tools/list')
  const [entry] = tools[0]._meta['openai/ui'].entrypoints
  assert.equal(entry.type, 'statusline')
  for (let i = 0; i < 20; i++) {
    const { contents } = await request('resources/read', { uri: entry.resourceUri })
    const [value] = JSON.parse(contents[0].text).children
    if (value === expected) return
    assert.equal(value, 'Plan · loading')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail('No quota returned')
})
