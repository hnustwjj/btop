#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const uri = 'ui://plan-status/footer'
const tool = {
  name: 'statusline', title: 'Plan Usage', description: 'Identify the Plan Usage footer.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: uri }] } },
}
const resource = { name: 'footer', uri, mimeType: 'application/json' }
const mode = process.argv[2]
const palette = ['#44c6b0', '#60cf99', '#8ed77a', '#bdd96a', '#e2d965',
  '#f5c65f', '#ffad59', '#ff905d', '#fa756a', '#f25965']
let current = [{ text: 'Plan · loading' }]
let nextRead = 0

async function quota() {
  try {
    const { stdout } = await promisify(execFile)(process.env.PLAN_QUOTA_CLI || 'apkit',
      ['quota', '--json'], { timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 1048576 })
    const { currency, windows, booster } = JSON.parse(stdout)
    const { used_percent, remaining_amount, reset_time } = windows[0]
    if (currency !== 'USD' || ![used_percent, remaining_amount].every(Number.isFinite)) {
      throw new Error('Invalid quota')
    }
    const percent = Math.round(Math.max(0, Math.min(100, used_percent)))
    const cells = percent === 0 ? 0 : Math.max(1, Math.round(percent / 10))
    const segments = [
      { text: 'Plan ', color: '#64c6eb' },
      ...palette.map((color, i) => i < cells ? { text: '■', color } : { text: '▪', color: '#657183' }),
      { text: ' ' + percent + '% used', color: palette[Math.max(0, cells - 1)] },
      { text: ' · $' + remaining_amount.toFixed(2) + ' left' },
    ]
    const date = new Date(reset_time)
    if (Number.isFinite(reset_time) && reset_time > 0 && Number.isFinite(date.getTime())) {
      const [m, d, h, min] = [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()]
        .map(n => String(n).padStart(2, '0'))
      segments.push({ text: ' · reset ' + m + '/' + d + ' ' + h + ':' + min })
    }
    if (booster?.currency === 'USD' && Number.isFinite(booster.remaining_amount)) {
      segments.push({ text: ' · pack $' + booster.remaining_amount.toFixed(2) })
    }
    return segments
  } catch {
    return [{ text: 'Plan · unavailable' }]
  }
}

function respond(method, params) {
  switch (method) {
    case 'initialize': return {
      protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} },
      serverInfo: { name: 'plan-status', version: '1.0.0' },
    }
    case 'ping': return {}
    case 'tools/list': return { tools: [tool] }
    case 'tools/call':
      if (params?.name !== tool.name) return
      return { content: [{ type: 'text', text: 'Choose Plan Usage in /statusline.' }] }
    case 'resources/list': return { resources: [resource] }
    case 'resources/templates/list': return { resourceTemplates: [] }
    case 'resources/read': {
      if (params?.uri !== uri) return
      if (Date.now() >= nextRead) {
        nextRead = Date.now() + 60000
        quota().then(line => { current = line })
      }
      const children = current.map(({ text, color }) => color
        ? { type: 'text', props: { color }, children: [text] } : text)
      const tree = { type: 'text', props: { preserveWhitespace: true }, children }
      return { contents: [{ ...resource, text: JSON.stringify(tree) }] }
    }
  }
}

if (mode === 'mcp') {
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const request = JSON.parse(line)
      if (request.id === undefined) continue
      const result = respond(request.method, request.params)
      const error = result ? undefined : { code: -32601, message: 'Unsupported request' }
      console.log(JSON.stringify({ jsonrpc: '2.0', id: request.id, result, error }))
    } catch {
      console.log(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }))
    }
  }
} else if (mode === 'line') {
  const parts = await quota()
  console.log(parts.map(({ text, color }) => {
    if (!color || process.env.NO_COLOR) return text
    const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16))
    return '\x1b[38;2;' + rgb.join(';') + 'm' + text + '\x1b[39m'
  }).join(''))
} else if (mode === 'trae' || mode === 'codex') {
  const path = fileURLToPath(import.meta.url)
  const quote = s => "'" + s.replaceAll("'", "'\\''") + "'"
  const settings = mode === 'trae' ? {
    'tui.statusline.type': 'command',
    'tui.statusline.command': quote(process.execPath) + ' ' + quote(path) + ' line',
    'tui.statusline.refresh_interval': 60,
  } : {
    'mcp_servers.plan-status.command': process.execPath,
    'mcp_servers.plan-status.args': [path, 'mcp'],
    'tui.status_line_provider.server': 'plan-status',
    'tui.status_line_provider.tool': tool.name,
  }
  const args = Object.entries(settings).flatMap(([k,v]) => ['-c', k + '=' + JSON.stringify(v)])
  const child = spawn(mode === 'trae' ? 'traecli' : 'codex', [...args, ...process.argv.slice(3)], { stdio: 'inherit' })
  child.on('error', error => { console.error(error.message); process.exitCode = 1 })
  child.on('exit', code => { process.exitCode = code ?? 1 })
} else {
  console.error('Usage: plan-status codex | trae | line | mcp')
  process.exitCode = 2
}
