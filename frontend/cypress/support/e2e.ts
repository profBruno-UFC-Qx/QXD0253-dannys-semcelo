import './commands'

let capturedConsoleErrors: string[] = []
let recordedExplicitIssueInCurrentTest = false

Cypress.on('window:before:load', (win) => {
  const originalError = win.console.error.bind(win.console)
  win.console.error = (...args: unknown[]) => {
    const formatted = args
      .map((arg) => {
        if (typeof arg === 'string') return arg
        try {
          return JSON.stringify(arg)
        } catch {
          return String(arg)
        }
      })
      .join(' ')
    capturedConsoleErrors.push(formatted)
    originalError(...args)
  }
})

Cypress.Commands.overwrite('recordIssue', (originalFn, issue) => {
  recordedExplicitIssueInCurrentTest = true
  return originalFn(issue)
})

beforeEach(() => {
  capturedConsoleErrors = []
  recordedExplicitIssueInCurrentTest = false
})

afterEach(function () {
  const currentTest = this.currentTest
  if (!currentTest) return

  if (currentTest.state === 'failed' && !recordedExplicitIssueInCurrentTest) {
    const errMessage = currentTest.err?.message ?? 'Falha de asserção sem mensagem.'
    const errStack = currentTest.err?.stack ?? ''
    const consoleSection =
      capturedConsoleErrors.length > 0
        ? `\n\nConsole errors:\n${capturedConsoleErrors.slice(-5).join('\n')}`
        : ''

    const titlePath = typeof currentTest.titlePath === 'function'
      ? currentTest.titlePath().join(' > ')
      : currentTest.fullTitle()

    cy.task(
      'issues:record',
      {
        signature: `failure::${Cypress.spec.relative}::${titlePath}`,
        severity: 'ALTO',
        category: 'ERRO_EXECUCAO',
        spec: Cypress.spec.relative,
        testTitle: titlePath,
        summary: `Falha no teste E2E: ${currentTest.title}`,
        expected: 'Todas as asserções do cenário devem passar sem erro.',
        observed: errMessage.split('\n')[0] ?? errMessage,
        evidence: `${errMessage}\n${errStack.slice(0, 1200)}${consoleSection}`,
      },
      { log: false },
    )
  }
})
