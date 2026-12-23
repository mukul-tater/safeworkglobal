import { describe, expect, test } from 'bun:test';
import { adminJobQuizPaper, quizAnswerProblem } from './adminJobQuiz';
import { resolveQuizSkillCode } from '@/modules/worker-verification/quiz-data/quizSkill';
describe('admin job paper matches worker selection', () => {
  for (const job of [
    {title:'Marble Mason',country:'UAE'},
    {title:'Marble Finisher',country:'UAE'},
    {title:'Security Guard',country:'UAE'},
    {title:'Custom role',country:'India',quiz_skill_code:'Custom paper'},
  ]) test(job.title, () => expect(adminJobQuizPaper(job)).toBe(resolveQuizSkillCode({jobTitle:job.title,country:job.country,quizSkillCode:job.quiz_skill_code})));
  test('marble roles correctly share one paper', () => expect(adminJobQuizPaper({title:'Marble Mason',country:'UAE'})).toBe(adminJobQuizPaper({title:'Marble Finisher',country:'UAE'})));
});
describe('correct answer must reference a filled option', () => {
  test('rejects an empty correct option', () => expect(quizAnswerProblem([{id:'A',en:'one'},{id:'B',en:'two'}], 'D')).not.toBeNull());
  test('accepts a filled correct option', () => expect(quizAnswerProblem([{id:'A',en:'one'},{id:'B',en:'two'}], 'B')).toBeNull());
  test('keeps Yes/No questions', () => expect(quizAnswerProblem([], 'A')).toBeNull());
});
