#!/usr/bin/env node
// `pnpm privacy:check`: fails when a file of the repo, or its path, has a name of the private
// reference app (PRD NFR-5). The repo is public, so the list of names is not in it, and the
// output never shows a name: it gives the file, the line and the number of the name in the list.
//
// The list has one name on each line. A line that starts with # is a comment. A name matches in
// each letter case and with each separator: `Blue Kettle` also finds `blue_kettle`.
//
//   TRUSS_PRIVATE_NAMES       the list itself. CI reads it from a secret with this name.
//   TRUSS_PRIVATE_NAMES_FILE  the path of a file with the list, for a local run.
//
// With no list, the check passes and says that it checked nothing. A pull request from a fork
// gets no secret.
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const parseNames = list =>
  list
    .split('\n')
    .map(line => line.trim())
    .filter(line => /[^\s_-]/.test(line) && !line.startsWith('#'))

const pattern = name =>
  new RegExp(
    name
      .split(/[\s_-]+/)
      .filter(Boolean)
      .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[\\s_-]*'),
    'gi',
  )

/** One message for each name in a path or on a line. No message has a name in it. */
export function scan(files, names) {
  const patterns = names.map(pattern)
  const hide = text => patterns.reduce((out, regexp) => out.replace(regexp, '***'), text)
  const messages = []
  for (const { file, text } of files) {
    patterns.forEach((regexp, i) => {
      if (file.search(regexp) !== -1)
        messages.push(`${hide(file)}: the path has name ${i + 1} of the list`)
      for (const { index } of text.matchAll(regexp)) {
        const line = text.slice(0, index).split('\n').length
        messages.push(`${hide(file)}:${line} has name ${i + 1} of the list`)
      }
    })
  }
  return messages
}

function main() {
  const { TRUSS_PRIVATE_NAMES: list, TRUSS_PRIVATE_NAMES_FILE: listFile } = process.env
  const names = parseNames(list || (listFile ? readFileSync(listFile, 'utf8') : ''))
  if (names.length === 0) {
    const message = 'no list of private names, so nothing was checked'
    console.log(
      process.env.GITHUB_ACTIONS ? `::warning::privacy: ${message}` : `privacy: ${message}`,
    )
    return
  }
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(file => file !== '' && lstatSync(file, { throwIfNoEntry: false })?.isFile())
    .map(file => ({ file, text: readFileSync(file, 'utf8') }))
  const messages = scan(files, names)
  for (const message of messages) console.error(message)
  console.log(`privacy: ${files.length} files, ${names.length} names, ${messages.length} found`)
  if (messages.length > 0) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
