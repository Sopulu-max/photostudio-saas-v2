import type { PackageQuestion } from '@/weave/packages/elements';
import type { PackageAnswer } from './shape';

export const MAX_PACKAGE_ANSWER_LENGTH = 2000;

export function capturePackageAnswers(questions: PackageQuestion[], submitted: unknown): PackageAnswer[] {
  if (submitted === undefined) return [];
  if (!Array.isArray(submitted) || submitted.length > questions.length) {
    throw new Error('The package questions changed. Reload the page and try again.');
  }

  const byId = new Map(questions.map((question) => [question.id, question]));
  const seen = new Set<string>();
  const answers = new Map<string, PackageAnswer>();
  for (const entry of submitted) {
    const question = byId.get(entry?.questionId);
    if (!question || seen.has(question.id) || question.prompt !== entry.prompt || question.kind !== entry.kind) {
      throw new Error('The package questions changed. Reload the page and try again.');
    }
    seen.add(question.id);
    if (typeof entry.value !== 'string') throw new Error('Enter a valid answer for each package question.');
    const value = entry.value.trim();
    if (!value) continue;
    if (value.length > MAX_PACKAGE_ANSWER_LENGTH) throw new Error('Keep each answer under 2,000 characters.');
    if (question.kind === 'number' && (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value)))) {
      throw new Error('Enter a valid number for each number question.');
    }
    if (question.kind === 'date') {
      const parsed = new Date(`${value}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        throw new Error('Enter a valid date for each date question.');
      }
    }
    answers.set(question.id, { questionId: question.id, prompt: question.prompt, kind: question.kind, value });
  }

  return questions.flatMap(({ id }) => {
    const answer = answers.get(id);
    return answer ? [answer] : [];
  });
}
