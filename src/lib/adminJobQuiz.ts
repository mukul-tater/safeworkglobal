import { resolveQuizSkillCode } from '@/modules/worker-verification/quiz-data/quizSkill';
export function adminJobQuizPaper(job: { title: string; description?: string | null; quiz_skill_code?: string | null; country?: string | null }): string {
  return resolveQuizSkillCode({ jobTitle: job.title, jobDescription: job.description, country: job.country, quizSkillCode: job.quiz_skill_code });
}
export function quizAnswerProblem(options: { id: string; en: string }[], correct: string): string | null {
  if (options.length === 1) return 'Add at least two options, or leave all option fields empty for Yes/No';
  if (options.length >= 2 && !options.some((option) => option.id === correct)) return 'Choose a correct answer from the filled options';
  return null;
}
