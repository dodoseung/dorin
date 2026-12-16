import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rename, rm } from 'node:fs/promises'
import path from 'node:path'

const root = await realpath(path.join(import.meta.dirname, '..'))
const legacy = 'https://our21-journal.tastycalf2048.chatgpt.site/api/book'
const worker = /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/api\/book$/
const loopback = /^http:\/\/127\.0\.0\.1:\d+\/api\/book$/
class BackupError extends Error {}

function outsideRepo(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) ||
      !path.relative(root, file).startsWith('..' + path.sep)) {
    throw new BackupError('Use an absolute path outside the repository.')
  }
}

async function readConfig(file, localTest) {
  outsideRepo(file)
  outsideRepo(await realpath(file))
  const stat = await lstat(file)
  if (!stat.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o077)) {
    throw new BackupError('The configuration must be a private file owned by this user (0600).')
  }
  const config = JSON.parse(await readFile(file, 'utf8'))
  const { endpoint, proof, directory } = config
  const allowed = localTest ? loopback.test(endpoint) : endpoint === legacy || worker.test(endpoint)
  if (!allowed || typeof endpoint !== 'string' || typeof proof !== 'string' ||
      !/^[a-f0-9]{64}$/.test(proof) || Object.keys(config).length !== 3) {
    throw new BackupError('Invalid backup configuration.')
  }
  outsideRepo(directory)
  await mkdir(directory, {recursive: true, mode: 0o700})
  outsideRepo(await realpath(directory))
  return config
}

function snapshot({ revision, payload }) {
  if (!Number.isSafeInteger(revision) || revision < 0 || typeof payload !== 'string' ||
      payload.length < 64 || payload.length > 1500000 ||
      Buffer.from(payload, 'base64').toString('base64') !== payload) {
    throw new BackupError('Invalid encrypted record.')
  }
  const data = JSON.stringify({ revision, payload }) + '\n'
  const hash = createHash('sha256').update(data).digest('hex')
  return { revision, data, name: 'r' + String(revision).padStart(12, '0') + '-' + hash }
}

export async function verify(file) {
  const data = await readFile(file, 'utf8')
  const record = snapshot(JSON.parse(data))
  if (data !== record.data || path.basename(path.dirname(file)) !== record.name) {
    throw new BackupError('The backup does not match its checksum.')
  }
  return { status: 'verified', revision: record.revision }
}

export async function backup(file, { localTest = false } = {}) {
  const { endpoint, proof, directory } = await readConfig(file, localTest)
  const response = await fetch(endpoint, {
    headers: { 'x-journal': proof }, redirect: 'error', cache: 'no-store',
    credentials: 'omit', signal: AbortSignal.timeout(20000)
  })
  if (response.status !== 200) throw new BackupError('Journal unavailable (HTTP ' + response.status + ').')
  const { revision, data, name } = snapshot(await response.json())
  const target = path.join(directory, name)
  const saved = path.join(target, 'book.json')
  try {
    await verify(saved)
    return { status: 'unchanged', revision }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }

  // Publish the complete directory in one same-volume rename. A concurrent
  // run cannot replace a non-empty snapshot, even without hard link support.
  const staging = await mkdtemp(path.join(directory, '.pending-'))
  try {
    const out = await open(path.join(staging, 'book.json'), 'wx', 0o600)
    try {
      await out.writeFile(data)
      await out.sync()
    } finally {
      await out.close()
    }
    let status = 'created'
    try {
      await rename(staging, target)
    } catch (err) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(err.code)) throw err
      status = 'unchanged'
    }
    await verify(saved)
    return { status, revision }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2)
    if (args.length === 1) console.log(await backup(args[0]))
    else if (args.length === 2 && args[0] === '--verify') console.log(await verify(args[1]))
    else throw new BackupError('Expected a configuration path or --verify and a snapshot path.')
  } catch (err) {
    // Never log JSON parse errors, network details, private paths or headers.
    console.error(err instanceof BackupError ? err.message : 'Backup or verification failed.')
    process.exitCode = 1
  }
}
