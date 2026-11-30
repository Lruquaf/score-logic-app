// Serves the standalone production build for E2E behind a local TLS proxy.
// Production requires an https AUTH_URL and Secure cookies, so the proxy plays the
// role of Railway's TLS edge: one trusted hop that sets X-Forwarded-For/Proto/Host.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const host = '127.0.0.1'
const publicPort = Number(process.env.E2E_PORT ?? 3100)
const upstreamPort = Number(process.env.E2E_UPSTREAM_PORT ?? publicPort + 1)
const serverEntry = join(process.cwd(), '.next', 'standalone', 'server.js')

if (!existsSync(serverEntry)) {
  throw new Error('Missing .next/standalone/server.js. Run `npm run build` first.')
}

const certDir = mkdtempSync(join(tmpdir(), 'scorelogic-e2e-tls-'))
const keyPath = join(certDir, 'key.pem')
const certPath = join(certDir, 'cert.pem')
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
  '-keyout', keyPath, '-out', certPath,
  '-subj', `/CN=${host}`, '-addext', `subjectAltName=IP:${host}`
], { stdio: 'ignore' })

const app = spawn(process.execPath, [serverEntry], {
  env: { ...process.env, NODE_ENV: 'production', HOSTNAME: host, PORT: String(upstreamPort) },
  stdio: 'inherit'
})
app.on('exit', (code) => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    app.kill(signal)
    process.exit(0)
  })
}

const proxy = createServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, (req, res) => {
  const upstream = httpRequest({
    host,
    port: upstreamPort,
    method: req.method,
    path: req.url,
    headers: {
      ...req.headers,
      'x-forwarded-for': req.socket.remoteAddress ?? host,
      'x-forwarded-proto': 'https',
      'x-forwarded-host': req.headers.host ?? `${host}:${publicPort}`
    }
  }, (upstreamRes) => {
    res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
    upstreamRes.pipe(res)
  })
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502)
    res.end()
  })
  req.on('aborted', () => upstream.destroy())
  req.pipe(upstream)
})

proxy.listen(publicPort, host, () => {
  console.log(`E2E production server: https://${host}:${publicPort} -> http://${host}:${upstreamPort}`)
})
