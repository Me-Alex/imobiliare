#!/usr/bin/env node
/**
 * Enforce src/lib/bundle-budgets.json against a compiled .next build.
 * Usage: node scripts/check-bundle-budgets.mjs [--next-dir .next]
 * Route size = sum of JS chunks referenced by the route's
 * page_client-reference-manifest.js (includes lazy chunks: an upper
 * bound on route JS, not initial-load bytes). Exits 1 on violation
 * or when no build output is present — never silently passes.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const nextDirArg = process.argv.indexOf('--next-dir')
const nextDir = path.join(root, nextDirArg >= 0 ? process.argv[nextDirArg + 1] : '.next')
const budgets = JSON.parse(readFileSync(path.join(root, 'src/lib/bundle-budgets.json'), 'utf8'))

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return jsFiles(full)
    return entry.name.endsWith('.js') ? [full] : []
  })
}

const chunksDir = path.join(nextDir, 'static/chunks')
if (!existsSync(chunksDir)) {
  console.error(`No build output at ${chunksDir}; run a build first.`)
  process.exit(1)
}
const chunks = jsFiles(chunksDir)
const totalJsBytes = chunks.reduce((sum, file) => sum + statSync(file).size, 0)
const largestChunkBytes = chunks.reduce((max, file) => Math.max(max, statSync(file).size), 0)

function routeBytes(route) {
  const manifest = path.join(nextDir, 'server/app', route === '/' ? 'page_client-reference-manifest.js' : `${route.slice(1)}/page_client-reference-manifest.js`)
  if (!existsSync(manifest)) return undefined
  const refs = new Set(readFileSync(manifest, 'utf8').match(/static\/chunks\/[\w\-.]+\.js/g) ?? [])
  let sum = 0
  for (const ref of refs) {
    const file = path.join(nextDir, ref)
    if (existsSync(file)) sum += statSync(file).size
  }
  return sum
}

let failed = false
for (const [route, budget] of Object.entries(budgets.routes)) {
  const measured = routeBytes(route)
  const ok = measured !== undefined && measured <= budget
  if (!ok) failed = true
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${route}: ${measured ?? 'missing'} / ${budget} bytes referenced JS`)
}
for (const [scope, measured, budget] of [
  ['total-js', totalJsBytes, budgets.totalJsBytes],
  ['largest-chunk', largestChunkBytes, budgets.largestChunkBytes],
]) {
  const ok = measured <= budget
  if (!ok) failed = true
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${scope}: ${measured} / ${budget} bytes`)
}
console.log(`chunks: ${chunks.length}`)
process.exit(failed ? 1 : 0)
