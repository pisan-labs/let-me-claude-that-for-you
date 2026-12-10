/**
 * The Teach tone's tips on asking well, picked by simple rules from the
 * question. Deterministic: no model call.
 */

const FORMAT_WORDS = /\b(list|steps?|example|examples|code|table|summary|summari[sz]e|short|brief|explain|compare|pros|cons)\b/i;
const CODE_WORDS = /\b(error|bug|exception|traceback|stack|code|function|python|javascript|typescript|java|sql|regex|compile|crash)\b/i;
const QUESTION_START = /^(who|what|when|where|why|how|which|can|could|should|would|is|are|do|does|did|will|tell|show|explain|give|write|help)\b/i;

export const FOLLOW_UP_TIP = 'If the first answer misses, ask a follow-up: Claude remembers the conversation.';

export function tipsFor(question: string): string[] {
  const q = question.trim();
  const tips: string[] = [];
  const wordCount = q.split(/\s+/).filter(Boolean).length;
  if (CODE_WORDS.test(q) && !q.includes('```')) {
    tips.push('Paste the exact error message or the code: Claude can only see what you give it.');
  }
  if (wordCount < 8) {
    tips.push('Add context: what you are trying to do, and what you have tried so far.');
  }
  if (!FORMAT_WORDS.test(q)) {
    tips.push('Say what you want back: steps, an example, or a two-line summary.');
  }
  if (!q.endsWith('?') && !QUESTION_START.test(q)) {
    tips.push('Phrase it as a question or a clear request.');
  }
  tips.push(FOLLOW_UP_TIP);
  return tips.slice(0, 3);
}
