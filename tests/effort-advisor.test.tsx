import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { judgeByRules } from '../hooks/register'

const BAND = {
  plugin: 'effort-advisor',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const HARD_BRIEF =
  'O envio de mensagens do agente falha de forma intermitente em produção, já tentei duas correções e ainda falha; preciso achar a causa.'
const PLAIN_BRIEF = 'Adicionar um campo de observações no formulário de paciente e salvar no banco, com teste.'

type World = {
  toasts: string[]
  ran: Array<{ command: string; args: string }>
  completions: number
}

// Nothing sits beneath the plugin: each hook here stands for the engine.
const boot = (on: On, answer: string | null, effort = 'high', isEffortRefused = false): World => {
  const w: World = { toasts: [], ran: [], completions: 0 }
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'effort-check' } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.toast', (_, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  // The session's model and what /effort saved for it: there is no /config row.
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('settings.read', () => ({
    value: { effortLevel: 'medium', modelSettings: { 'claude-opus-5-5': { effortLevel: effort } } } as never,
  }))
  on('command.run', (_, e) => {
    if (isEffortRefused) throw new Error('host limit')
    w.ran.push({ command: e.command, args: e.args })
    return { text: `Set effort level to ${e.args}` }
  })
  on('model.complete', () => {
    w.completions += 1
    return {
      value: (answer === null
        ? { isAnswered: false, reason: 'api-error', status: 500, error: { message: 'down' } }
        : { isAnswered: true, text: answer, usage: {} }) as never,
    }
  })
  return w
}

test('a brief harder than the effort draws the band, and one press raises it', async ($, on) => {
  const w = boot(on, '{"level":"xhigh","reason":"bug intermitente sem causa clara"}')
  // The engine's own band, drawn once the mod passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: HARD_BRIEF, wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /xhigh/ }))?.text).toContain('bug intermitente')
  await ui.press({ key: 'apply' })
  // Claude Code's own /effort runs, as if typed.
  expect(w.ran).toEqual([{ command: 'effort', args: 'xhigh' }])
  expect(w.toasts.at(-1)).toBe('Effort da sessão: xhigh')
  await ui.unmount()

  // Dismissed: the band goes back to the engine.
  const again = await $.ui.mount(BAND)
  expect((await again.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await again.unmount()
})

test('a brief that fits the effort gets one toast and no band', async ($, on) => {
  const w = boot(on, '{"level":"high","reason":"feature comum com teste"}')
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: PLAIN_BRIEF, wait: false, origin: { kind: 'composer' } })

  expect(w.toasts.at(-1)).toBe('Effort high confere com o brief: feature comum com teste')
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('only the first brief of the session is judged; short texts and commands are not', async ($, on) => {
  const w = boot(on, '{"level":"high","reason":"ok"}')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'oi', wait: false, origin: { kind: 'composer' } })
  await $.prompt.submit({ text: '/tasks', wait: false, origin: { kind: 'composer' } })
  expect(w.completions).toBe(0)
  await $.prompt.submit({ text: PLAIN_BRIEF, wait: false, origin: { kind: 'composer' } })
  await $.prompt.submit({ text: HARD_BRIEF, wait: false, origin: { kind: 'composer' } })
  expect(w.completions).toBe(1)
})

test('when the model does not answer, the keyword rules judge', async ($, on) => {
  boot(on, null)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: HARD_BRIEF, wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /xhigh/ }))?.text).toContain('investigação')
  await ui.unmount()
})

test('the rules sort briefs by their words', () => {
  expect(judgeByRules(HARD_BRIEF).level).toBe('xhigh')
  expect(judgeByRules(PLAIN_BRIEF).level).toBe('high')
  expect(judgeByRules('Renomear o botão Salvar para Enviar na tela de fatura').level).toBe('medium')
})

test('the level the engine sends replaces the saved one, and a press mid-turn rides the turn', async ($, on) => {
  const w = boot(on, '{"level":"xhigh","reason":"bug intermitente sem causa clara"}', 'medium')
  const sent: unknown[] = []
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    sent.push(e.effort)
    return { usage: null } as never
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: HARD_BRIEF, wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: HARD_BRIEF, turnId: 't1' } as never)

  // The engine sends high, not the saved medium: the band follows.
  await $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1 } as never)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /sessão está em/ }))?.text).toContain('high')
  await ui.press({ key: 'apply' })
  expect(w.toasts).toContain('Effort xhigh: já vale para o resto desta resposta e fica para a sessão.')
  await ui.unmount()
  expect(w.ran).toEqual([{ command: 'effort', args: 'xhigh' }])
})

test('a /effort that fails tells the person what to type', async ($, on) => {
  const w = boot(on, '{"level":"xhigh","reason":"bug intermitente sem causa clara"}', 'high', true)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: HARD_BRIEF, wait: false, origin: { kind: 'composer' } })
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'apply' })
  expect(w.toasts.at(-1)).toBe('Não consegui trocar sozinho. Digite /effort xhigh')
  await ui.unmount()
})
