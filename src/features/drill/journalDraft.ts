import type { JournalQuestion } from '../../data/journalQuestions'
import { entryInputError, isCorrectEntry, toLines } from '../../lib/journal'
import { JOURNAL_ROWS, type JournalDraft } from './JournalInput'

export function emptyDraft(): JournalDraft {
  const rows = () => Array.from({ length: JOURNAL_ROWS }, () => ({ account: '', amount: '' }))
  return { debit: rows(), credit: rows() }
}

/** 何か入力されているか */
export function isDraftTouched(draft: JournalDraft): boolean {
  return [...draft.debit, ...draft.credit].some((l) => l.account !== '' || l.amount !== '')
}

export function isDraftCorrect(question: JournalQuestion, draft: JournalDraft): boolean {
  return isCorrectEntry({ debit: toLines(draft.debit), credit: toLines(draft.credit) }, question.answer)
}

/** 解答前に直してもらう入力ミス（貸借の不一致など）。なければ null */
export function draftInputError(draft: JournalDraft): string | null {
  return entryInputError(draft.debit, draft.credit)
}
