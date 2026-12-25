import { useEffect, useRef, useState, type RefObject } from 'react'
import { Check, Copy, Download, ExternalLink } from 'lucide-react'
import { chatInstructions, companions, installClaudeCode, skillArchive, type Companion } from './companion.ts'
import { native } from './client.ts'
import { saveMobileFile } from './mobileFiles.ts'
import './companion.css'

function CopyButton({
  label,
  text,
  content,
}: {
  label: string
  text: string
  content?: RefObject<HTMLDivElement | null>
}) {
  const [status, setStatus] = useState<'Copy' | 'Copied' | 'Select and copy'>('Copy')

  useEffect(() => {
    if (status !== 'Copied') return
    const timer = window.setTimeout(() => setStatus('Copy'), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied')
    } catch {
      if (content?.current) window.getSelection()?.selectAllChildren(content.current)
      setStatus('Select and copy')
    }
  }

  return (
    <>
      <button type="button" aria-label={'Copy ' + label} onClick={copy}>
        {status === 'Copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span role="status">{status === 'Copy' && !content ? label : status}</span>
      </button>
      {!content && status === 'Select and copy' && (
        <textarea
          aria-label={label}
          autoFocus
          readOnly
          value={text}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </>
  )
}

function CopyExample({ label, text, command = false }: { label: string; text: string; command?: boolean }) {
  const content = useRef<HTMLDivElement>(null)
  return (
    <div className="companionExample">
      <div>
        <strong>{label}</strong>
        <CopyButton label={label + (command ? '' : ' example')} text={text} content={content} />
      </div>
      <div ref={content}>{command ? <code>{text}</code> : text}</div>
    </div>
  )
}

function DownloadSkill({ skill }: { skill: Companion }) {
  const [status, setStatus] = useState<'ready' | 'busy' | 'failed' | 'saved' | 'canceled'>('ready')

  async function download() {
    setStatus('busy')
    try {
      const data = await skillArchive(skill.id)
      if (native) {
        const saved = await saveMobileFile(skill.id + '.zip', data)
        setStatus(saved ? 'saved' : 'canceled')
        return
      }
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = skill.id + '.zip'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setStatus('ready')
    } catch {
      setStatus('failed')
    }
  }

  return (
    <button
      type="button"
      disabled={status === 'busy'}
      onClick={download}
      aria-label={'Download ' + skill.name + ' ZIP'}
    >
      <Download aria-hidden />
      <span role="status">
        {status === 'failed' ? 'Retry ' : ''}
        {skill.name} ZIP
        {status === 'saved' && ' saved.'}
        {status === 'canceled' && ' save canceled.'}
      </span>
    </button>
  )
}

function ChatGPTSetup() {
  return (
    <>
      <ol>
        <li>
          Open{' '}
          <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">
            ChatGPT plugins <ExternalLink aria-hidden />
          </a>{' '}
          and search for <strong>CopticGPT</strong>. Choose <strong>Install plugin</strong> if available.
        </li>
        <li>
          In a new chat, type <strong>@</strong> and select <strong>CopticGPT</strong>. Both skills are in
          this plugin.
        </li>
        <li>Paste an example below or ask your own question. Name the skill you want to use.</li>
      </ol>
      <details>
        <summary>Can’t find the plugin?</summary>
        <p>
          Copy the instructions for one skill. Paste them into a new ChatGPT chat, then add your question or
          task. This gives ChatGPT the guidance for that chat without the book library.
        </p>
        <div className="companionDownloads">
          {companions.map((skill) => (
            <CopyButton
              key={skill.id}
              label={skill.name + ' instructions'}
              text={chatInstructions(skill.id)}
            />
          ))}
        </div>
      </details>
    </>
  )
}

function ClaudeSetup() {
  return (
    <>
      <ol>
        <li>
          Download one or both skills. Keep each ZIP file intact.
          <div className="companionDownloads">
            {companions.map((skill) => (
              <DownloadSkill key={skill.id} skill={skill} />
            ))}
          </div>
        </li>
        <li>
          Open{' '}
          <a href="https://claude.ai/plugins" target="_blank" rel="noopener noreferrer">
            Claude plugins <ExternalLink aria-hidden />
          </a>
          . Choose <strong>Add → Upload plugin</strong> and upload each ZIP separately.
        </li>
        <li>
          Start a chat and type <strong>/</strong> to select a skill, or paste one of the examples below.
        </li>
      </ol>
      <p className="companionHint">
        The ZIPs contain only the skill instructions. They exclude your chats and this app’s book library.
      </p>
      <details>
        <summary>Using Claude’s Customize menu?</summary>
        <p>
          Go to <strong>Customize → Skills → + → Create skill → Upload a skill</strong>. If needed, turn on
          file creation in <strong>Settings → Capabilities</strong>.
        </p>
      </details>
      <details>
        <summary>Using Claude Code?</summary>
        <p>
          To install both skills from{' '}
          <a href="https://github.com/hadysalama/copticgpt" target="_blank" rel="noopener noreferrer">
            GitHub <ExternalLink aria-hidden />
          </a>
          , run these two commands in your terminal.
        </p>
        <CopyExample label="Install commands" text={installClaudeCode} command />
        <p>
          Open Claude Code and type <code>/copticgpt:copticgpt</code> or <code>/copticgpt:coptic-agent</code>{' '}
          followed by your request.
        </p>
      </details>
    </>
  )
}

export function CompanionGuide() {
  const [platform, setPlatform] = useState<'ChatGPT' | 'Claude'>('ChatGPT')
  return (
    <div className="companionGuide">
      <p>
        Ask <strong>CopticGPT</strong> about Scripture, prayer and worship. Use <strong>CopticAgent</strong>{' '}
        to prepare lessons, slides and church announcements.
      </p>
      <div className="companionPlatforms" role="group" aria-label="Choose your app">
        {(['ChatGPT', 'Claude'] as const).map((name) => (
          <button key={name} type="button" aria-pressed={platform === name} onClick={() => setPlatform(name)}>
            {name}
          </button>
        ))}
      </div>
      {platform === 'ChatGPT' ? <ChatGPTSetup /> : <ClaudeSetup />}
      <h3>Try an example</h3>
      {companions.map((skill) => (
        <CopyExample key={skill.id} label={skill.name} text={skill.prompt} />
      ))}
    </div>
  )
}
