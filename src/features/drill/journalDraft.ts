import type { JournalQuestion } from '../../data/journalQuestions'
import { isCorrectEntry, toLines } from '../../lib/journal'
import { JOURNAL_ROWS, type JournalDraft } from './JournalInput'

export function emptyDraft(): JournalDraft {
  const rows = () => Array.from({ length: JOURNAL_ROWS }, () => ({ account: '', amount: '' }))
  return { debit: rows(), credit: rows() }
}

export function isDraftCorrect(question: JournalQuestion, draft: JournalDraft): boolean {
  return isCorrectEntry({ debit: toLines(draft.debit), credit: toLines(draft.credit) }, question.answer)
}
