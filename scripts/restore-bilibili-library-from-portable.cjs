const fs = require('fs')
const path = require('path')
const JSZip = require('jszip')

const root = path.resolve(__dirname, '..')
const source = path.resolve(process.argv[2] || '')
const libraryRoot = path.resolve(process.env.STYLE_LIBRARY_DIR || path.join(root, 'data', 'style-library'))
const targetRoot = path.join(libraryRoot, 'bilibili')

if (!process.argv[2] || !fs.existsSync(source)) {
  throw new Error('请传入存在的 portable zip 路径。')
}

function safeSegment(value) {
  const segment = String(value || '').trim()
  if (!segment || segment === '.' || segment === '..' || /[\\/:*?"<>|]/.test(segment)) {
    throw new Error(`不安全的账号目录名：${segment || '(empty)'}`)
  }
  return segment
}

function safeRelative(value) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!normalized || normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..')) {
    return ''
  }
  return normalized
}

async function main() {
  const zip = await JSZip.loadAsync(fs.readFileSync(source), {
    decodeFileName(bytes) {
      return Buffer.from(bytes).toString('utf8')
    }
  })
  const entries = Object.values(zip.files)
  const accountEntries = entries.filter((entry) =>
    !entry.dir
    && entry.name.includes('/style-library/bilibili/')
    && entry.name.endsWith('account.json')
  )

  if (!accountEntries.length) throw new Error('压缩包内没有找到 B站账号数据。')

  const restored = []
  for (const accountEntry of accountEntries) {
    const account = JSON.parse(await accountEntry.async('string'))
    if (account.platform !== 'bilibili' || !account.slug || !account.uid) continue

    const slug = safeSegment(account.slug)
    const sourcePrefix = accountEntry.name.slice(0, -'account.json'.length)
    const targetDir = path.join(targetRoot, slug)
    let fileCount = 0

    for (const entry of entries) {
      if (entry.dir || !entry.name.startsWith(sourcePrefix)) continue
      const relative = safeRelative(entry.name.slice(sourcePrefix.length))
      if (!relative) continue
      const target = path.resolve(targetDir, ...relative.split('/'))
      if (!target.startsWith(`${path.resolve(targetDir)}${path.sep}`)) {
        throw new Error(`压缩包包含越界路径：${relative}`)
      }
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, await entry.async('nodebuffer'))
      fileCount += 1
    }

    restored.push({ name: account.name || slug, uid: String(account.uid), files: fileCount })
  }

  console.log(JSON.stringify({ source, targetRoot, restored }, null, 2))
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error)
  process.exitCode = 1
})
