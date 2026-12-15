import type { JournalQuestion } from '../../data/journalQuestions'
import { duplicateAccountsNote, entryInputError, isCorrectEntry, toLines } from '../../lib/journal'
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

/** 同じ側に同じ科目を2行以上書いて不正解になったときの理由（なければ null） */
export function draftDuplicateNote(question: JournalQuestion, draft: JournalDraft): string | null {
  return duplicateAccountsNote({ debit: toLines(draft.debit), credit: toLines(draft.credit) }, question.answer)
}

/**
 * 解答前に直してもらう入力ミス（貸借の不一致など）。なければ null。
 * 演習（JournalForm）だけで使う。模擬試験は本試験（CBT）と同じく、貸借が合わなくてもそのまま採点する。
 */
export function draftInputError(draft: JournalDraft): string | null {
  return entryInputError(draft.debit, draft.credit)
}
