// Provision only via a pipe. Never place the password, link or output in source control.
import {createHash, createCipheriv, pbkdf2Sync, randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function seal(pin, link) {
  if (!/^\d{6}$/.test(pin) || !/^https:\/\/dodoseung\.github\.io\/doring\/#[-\w]{43}$/.test(link)) {
    throw new Error('Expected a six-digit password and the complete journal link')
  }
  const key = pbkdf2Sync(pin, 'Doring:unlock:v1:6ec75726712d467b9d61e3d44c65d0b2', 600000, 32, 'sha256')
  const hash = value => createHash('sha256').update(value).digest('hex')
  const iv = randomBytes(12)
  const aes = createCipheriv('aes-256-gcm', key, iv)
  const bytes = Buffer.from(new URL(link).hash.slice(1), 'base64url')
  const box = Buffer.concat([iv, aes.update(bytes), aes.final(), aes.getAuthTag()])
  return hash(hash(key)) + ':' + box.toString('base64')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.stdout.isTTY) throw new Error('Pipe to wrangler secret put JOURNAL_UNLOCK')
  const [pin, link] = readFileSync(0, 'utf8').trim().split(/\r?\n/)
  process.stdout.write(seal(pin, link))
}
