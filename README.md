# effort-advisor

*[English below](#english)*

Um mod para o Claude Code que confere se o **effort** (nível de raciocínio) da sessão
combina com o trabalho que você pediu, e oferece trocar com um clique.

No primeiro pedido de verdade de cada sessão, o mod pergunta a um modelo barato
(o Haiku, com o login da própria sessão) quanto raciocínio o trabalho pede:
`medium`, `high` ou `xhigh`. Depois compara com o effort que a sessão está usando.

- **Se não combinar**, aparece uma faixa acima do prompt com o motivo e dois botões:
  `Subir para xhigh` (ou `Baixar para medium`) e `Manter high`.
- **Se combinar**, aparece só um aviso rápido dizendo que o effort confere.
- Se o modelo não responder, regras por palavra-chave decidem no lugar dele.

O botão roda o próprio `/effort <nível>` do Claude Code, então a troca vale pro resto
da sessão. Clicado enquanto o Claude ainda está respondendo, o nível novo já vale pro
resto daquela resposta.

`/effort-check <pedido>` avalia de novo quando você quiser.

**Custo:** uma chamada pequena ao Haiku por sessão (só no primeiro pedido), na conta
de quem usa o mod.

**Atenção:** outro plugin que reescreva o effort de toda requisição passa por cima
deste. Desligue esse outro antes.

## Instalar

No prompt do Claude Code, no terminal:

```
/plugin install effort-advisor --marketplace moak84/effort-advisor
```

Responda `y` para adicionar o marketplace e escolha o escopo **user** (o primeiro, com Enter).
Vale a partir do próximo primeiro pedido de uma sessão.

Ou, de um shell:

```
claude plugin install effort-advisor --marketplace moak84/effort-advisor
```

No app desktop, onde `/plugin` não roda: clique no **+** ao lado da caixa do prompt,
depois **Plugins**, **Add marketplace** com `moak84/effort-advisor` e **Add plugin**.

## Desinstalar

De um shell:

```
claude plugin uninstall effort-advisor@effort-advisor
```

---

## English

A Claude Code mod. On the first real brief of a session it asks a cheap model
(Haiku, through the session's own credentials) how much reasoning the work
needs (`medium`, `high` or `xhigh`), compares that with the effort the session is
actually using and, when they differ, draws a band above the prompt with the
reason and a button to raise or lower the effort in one press. When they agree
it shows one toast. If the model does not answer, keyword rules judge instead.
`/effort-check <brief>` judges again on demand. (The texts it shows are in Portuguese.)

The button runs `/effort <level>`, so the change holds for the rest of the
session. Pressed while Claude is still answering, the new level also applies to
the rest of that answer.

**Cost:** one small Haiku call per session (on the first brief only), on the
user's own account.

Another plugin that rewrites every request's effort overrides this one: turn
that one off first.

### Install

At the prompt of a Claude Code terminal session:

```
/plugin install effort-advisor --marketplace moak84/effort-advisor
```

Answer `y` to add the marketplace, then pick the **user** scope (the first one, Enter).

From a shell:

```
claude plugin install effort-advisor --marketplace moak84/effort-advisor
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box,
then **Plugins**, **Add marketplace** with `moak84/effort-advisor`, then **Add plugin**.

### Uninstall

```
claude plugin uninstall effort-advisor@effort-advisor
```

## Licença / License

MIT
