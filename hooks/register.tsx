// effort-advisor: on the first real brief of a session, asks a cheap model
// (haiku, through the session's own credentials) how hard the work looks,
// compares with the session's effort and, when they differ, draws a band above
// the prompt with the reason and a button to change the effort. When they
// agree, one toast. `/effort-check <brief>` judges again on demand.
//
// The effort changes through Claude Code's own `/effort` command (the /config
// menu has no effort row), so the setting, its display and every later request
// agree. Pressed while a turn runs, the new level also rides on the rest of that
// turn's requests, since the queued `/effort` only runs once the session is idle.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Advice, Effort } from '../types'

const COMMAND = 'effort-check'
const MIN_BRIEF = 30
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const RECOMMENDED: readonly Effort[] = ['medium', 'high', 'xhigh']

// The references are literals: the validator lists the values the module uses.
const advice = atom({ plugin: 'effort-advisor', key: 'advice' } as const, null, { shape: 'advice-1' })
const isJudged = atom({ plugin: 'effort-advisor', key: 'isJudged' } as const, false)
/** The level the main loop's last request was sent with, as the engine set it. */
const seen = atom({ plugin: 'effort-advisor', key: 'seen' } as const, null)
/** A level pressed mid-turn: sent on the rest of the running turn. */
const override = atom({ plugin: 'effort-advisor', key: 'override' } as const, null)
/** True while the main loop's turn runs. */
const isRunning = atom({ plugin: 'effort-advisor', key: 'isRunning' } as const, false)

export const isEffort = (v: unknown): v is Effort =>
  typeof v === 'string' && (EFFORTS as readonly string[]).includes(v)

// The classifier's instructions. It answers JSON only.
const SYSTEM = [
  'Você classifica o briefing de uma sessão de programação com o Claude Code pelo nível de raciocínio que ele exige.',
  'Níveis: "medium" = trabalho mecânico ou pequeno e bem definido (renomear, mover, ajustar texto, rodar comandos, mudança de uma linha);',
  '"high" = trabalho normal de desenvolvimento (feature, correção comum, ajuste em várias partes, testes);',
  '"xhigh" = trabalho que exige raciocínio profundo (bug difícil ou intermitente, decisão de arquitetura, revisão de segurança, migração delicada, concorrência, depuração sem pista clara).',
  'Na dúvida entre dois níveis, escolha o menor.',
  'Responda SOMENTE com JSON, sem markdown: {"level":"medium|high|xhigh","reason":"<motivo em até 12 palavras, em português do Brasil>"}',
].join(' ')

/** The keyword rules the mod falls back to when the model does not answer. */
export const judgeByRules = (brief: string): { level: Effort; reason: string } => {
  const t = brief.toLowerCase()
  if (
    /arquitet|seguran[çc]a|security|vulnerab|intermitente|race|concorr|deadlock|migra[çc][ãa]o|n[ãa]o consegui|ainda (n[ãa]o )?(funciona|falha)|investig|sem pista|aleat[óo]ri/.test(
      t,
    )
  ) {
    return { level: 'xhigh', reason: 'brief sugere investigação ou decisão delicada' }
  }
  if (
    brief.length < 140 &&
    /renome|mover|typo|texto|tradu|commit|format|rodar|executar|atualizar vers|bump|cor d[oa]|label/.test(t)
  ) {
    return { level: 'medium', reason: 'tarefa curta e mecânica' }
  }
  return { level: 'high', reason: 'trabalho normal de desenvolvimento' }
}

const parseAnswer = (text: string): { level: Effort; reason: string } | null => {
  const m = text.match(/\{[\s\S]*\}/)
  if (m === null) return null
  try {
    const o = JSON.parse(m[0]) as { level?: unknown; reason?: unknown }
    if (!isEffort(o.level) || !RECOMMENDED.includes(o.level)) return null
    const reason =
      typeof o.reason === 'string' && o.reason.trim() !== '' ? o.reason.trim() : 'sem motivo informado'
    return { level: o.level, reason }
  } catch {
    return null
  }
}

/**
 * The session's effort: the level its last request went out with; before the
 * first request, what /effort saved for the session's model, then the plain
 * `effortLevel` setting, else high.
 */
const readCurrent = async ($: EngineInterface): Promise<Effort> => {
  const last = await read($, seen)
  if (isEffort(last)) return last
  try {
    const model = await $.session.model()
    const perModel = (await $.settings.read({ key: 'modelSettings' })) as
      | Record<string, { effortLevel?: unknown } | undefined>
      | undefined
    const own = perModel?.[model]?.effortLevel
    if (isEffort(own)) return own
    const plain = await $.settings.read({ key: 'effortLevel' })
    if (isEffort(plain)) return plain
  } catch {
    // No settings to read: the default below.
  }
  return 'high'
}

/**
 * Runs `/effort <level>` as if the person typed it. The engine queues it until
 * the session is idle, so it is not awaited here: the toast reports the outcome.
 */
const applyEffort = async ($: EngineInterface, level: Effort): Promise<void> => {
  if (await read($, isRunning)) {
    await update($, override, () => level)
    $.ui.toast(`Effort ${level}: já vale para o resto desta resposta e fica para a sessão.`)
  }
  void $.command
    .run({ command: 'effort', args: level })
    .then(
      async () => {
        await update($, override, () => null)
        await update($, seen, () => level)
        $.ui.toast(`Effort da sessão: ${level}`)
      },
      async () => {
        await update($, override, () => null)
        $.ui.toast(`Não consegui trocar sozinho. Digite /effort ${level}`)
      },
    )
}

const judge = async ($: EngineInterface, brief: string): Promise<Advice> => {
  const current = await readCurrent($)
  let verdict: { level: Effort; reason: string } | null = null
  let source: Advice['source'] = 'rules'
  try {
    const r = await $.model.complete({
      model: 'haiku',
      system: SYSTEM,
      prompt: `Briefing:\n\n${brief.slice(0, 4000)}`,
      maxTokens: 120,
      effort: 'low',
      timeoutMs: 15000,
    })
    if (r.isAnswered) {
      verdict = parseAnswer(r.text)
      if (verdict !== null) source = 'haiku'
    }
  } catch {
    // The rules below answer instead.
  }
  if (verdict === null) verdict = judgeByRules(brief)
  const result: Advice = {
    current,
    suggested: verdict.level,
    reason: verdict.reason,
    source,
    isDismissed: false,
  }
  await update($, advice, () => result)
  if (result.suggested === result.current) {
    $.ui.toast(`Effort ${current} confere com o brief: ${result.reason}`)
  }
  return result
}

const dismiss = ($: EngineInterface) =>
  update($, advice, a => (a === null ? a : { ...a, isDismissed: true }))

const isBrief = (e: { text: string; command?: unknown; isMeta?: true }): boolean =>
  e.command === undefined &&
  e.isMeta !== true &&
  !e.text.trimStart().startsWith('/') &&
  e.text.trim().length >= MIN_BRIEF

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Judge whether the current effort fits a brief: /effort-check <brief>',
      argumentHint: '<brief>',
    })
    return next(e)
  })

  // The first real brief of the session is judged once, before the turn starts.
  on('prompt.submit', async ($, e, next) => {
    if (!isBrief(e) || (await read($, isJudged))) return next(e)
    await update($, isJudged, () => true)
    await judge($, e.text)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, isRunning, () => true)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await update($, isRunning, () => false)
    return next(e)
  })

  // The main loop's requests: note the level the engine sends and, after a
  // press mid-turn, send the chosen one instead until `/effort` takes over.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    const chosen = await read($, override)
    if (isEffort(e.effort) && chosen === null) {
      const level = e.effort
      if ((await read($, seen)) !== level) {
        await update($, seen, () => level)
        // The band compares with the level actually in force.
        await update($, advice, a => (a === null || a.isDismissed ? a : { ...a, current: level }))
      }
    }
    return yield* next(chosen !== null && e.effort !== undefined ? { ...e, effort: chosen } : e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const brief = e.args.trim()
    if (brief.length < MIN_BRIEF) {
      return {
        text: `Escreva o brief depois do comando: /${COMMAND} <brief com pelo menos ${MIN_BRIEF} caracteres>.`,
      }
    }
    const a = await judge($, brief)
    return {
      text:
        a.suggested === a.current
          ? `Effort ${a.current} confere com o brief (${a.reason}).`
          : `Brief pede ${a.suggested}; a sessão está em ${a.current} (${a.reason}). Veja a faixa acima do prompt.`,
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const a = await read($, advice)
    if (e.props.hasSurvey || a === null || a.isDismissed || a.suggested === a.current) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const isUp = EFFORTS.indexOf(a.suggested) > EFFORTS.indexOf(a.current)
    const verb = isUp ? 'Subir' : 'Baixar'
    const below = await next(e)

    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>Effort:</Text> a sessão está em <Text bold>{a.current}</Text>, o brief parece pedir{' '}
          <Text bold>{a.suggested}</Text> <Text dimColor>({a.reason})</Text>
        </Text>
        <Box>
          <Button
            key="apply"
            label={`${verb} para ${a.suggested}`}
            onPress={async () => {
              await dismiss($)
              await applyEffort($, a.suggested)
            }}
          />
          <Text> </Text>
          <Button key="keep" label={`Manter ${a.current}`} onPress={() => dismiss($)} />
        </Box>
        {below}
      </Box>
    )
  })
}
