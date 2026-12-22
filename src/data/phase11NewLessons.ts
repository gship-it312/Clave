import type { Lesson } from './lessons';
import { PHASE11_NEW_LESSONS_PART_1 } from './phase11NewLessonsPart1';
import { PHASE11_NEW_LESSONS_PART_2 } from './phase11NewLessonsPart2';
import { PHASE11_NEW_LESSONS_PART_3 } from './phase11NewLessonsPart3';

export const PHASE11_NEW_LESSONS: Lesson[] = [
  ...PHASE11_NEW_LESSONS_PART_1,
  ...PHASE11_NEW_LESSONS_PART_2,
  ...PHASE11_NEW_LESSONS_PART_3,
];
