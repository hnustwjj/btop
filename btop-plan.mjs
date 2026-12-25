#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const executable = fileURLToPath(new URL('./btop-plan-bin', import.meta.url))
const monitor = spawn(executable, process.argv.slice(2), {
  stdio: ['inherit', 'inherit', 'inherit', 'pipe'],
  env: { ...process.env, BTOP_PLAN_SOCKET: '3' },
})
const channel = monitor.stdio[3]
let query
let timer
channel.on('error', () => clearTimeout(timer))
monitor.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
monitor.on('exit', code => {
  clearTimeout(timer)
  query?.kill('SIGKILL')
  process.exitCode = code ?? 1
})

function refresh() {
  query = execFile(process.env.BTOP_QUOTA_CLI || 'apkit', ['quota', '--json'],
    { timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 },
    (error, output) => {
      query = undefined
      if (monitor.exitCode !== null || monitor.signalCode || !channel.writable) return
      let line
      try {
        if (error) throw error
        const { windows, currency, booster } = JSON.parse(output)
        const { used_percent, remaining_amount, reset_time } = windows[0]
        if (currency !== 'USD' || ![used_percent, remaining_amount].every(Number.isFinite)) {
          throw new Error('Invalid quota')
        }
        const percent = Math.max(0, Math.min(100, Math.round(used_percent)))
        line = percent + ' $' + remaining_amount.toFixed(2) + ' left'
        const date = new Date(reset_time)
        if (reset_time > 0 && Number.isFinite(date.getTime())) {
          const [month, day, hour, minute] = [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()]
            .map(n => String(n).padStart(2, '0'))
          line += ' | reset ' + month + '/' + day + ' ' + hour + ':' + minute
        }
        if (booster?.currency === 'USD' && Number.isFinite(booster.remaining_amount)) {
          line += ' | pack $' + booster.remaining_amount.toFixed(2)
        }
      } catch {
        line = '-1 unavailable'
        // Never forward provider diagnostics or raw account data to the terminal.
      }
      channel.write(line + '\n')
      timer = setTimeout(refresh, 60000)
    })
}

monitor.once('spawn', refresh)
