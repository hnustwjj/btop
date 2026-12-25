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
const expected = 'Plan ■■■■▪▪▪▪▪▪ 42% used · $123.45 left · reset 01/15 08:00 · pack $4.23'

function fixture(t, payload) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cli = join(dir, 'quota')
  writeFileSync(cli, '#!/bin/sh\n[ "$*" = "quota --json" ] || exit 1\necho "$DATA"\n', { mode: 0o700 })
  return { ...process.env, TZ: 'UTC', NO_COLOR: '1', PLAN_QUOTA_CLI: cli, DATA: JSON.stringify(payload) }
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
    const { children } = JSON.parse(contents[0].text)
    const value = children.map(part => typeof part === 'string' ? part : part.children[0]).join('')
    if (value === expected) {
      assert.equal(children[1].props.color, '#44c6b0')
      assert.equal(children[4].props.color, '#bdd96a')
      assert.equal(children[5].props.color, '#657183')
      return
    }
    assert.equal(value, 'Plan · loading')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail('No quota returned')
})

for (const [percent, count, rgb] of [[0, 0, '101;113;131'], [9, 1, '68;198;176'], [100, 10, '242;89;101']]) {
  test('terminal color and filled cells at ' + percent + '%', t => {
    const env = fixture(t, { ...sample, windows: [{ ...sample.windows[0], used_percent: percent }] })
    delete env.NO_COLOR
    const line = execFileSync(process.execPath, [script, 'line'], { env, encoding: 'utf8' })
    assert.ok(line.includes('\x1b[38;2;' + rgb + 'm'))
    assert.equal(line.split('■').length - 1, count)
    assert.equal(line.split('▪').length - 1, 10 - count)
  })
}
