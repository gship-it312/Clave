import type { Lesson } from './lessons';
import { NEW_LESSONS_PART_1A } from './newLessonsPart1a';
import { NEW_LESSONS_PART_1B } from './newLessonsPart1b';
import { NEW_LESSONS_PART_2A } from './newLessonsPart2a';
import { NEW_LESSONS_PART_2B } from './newLessonsPart2b';
import { NEW_LESSONS_PART_3 } from './newLessonsPart3';

export const REDESIGN_NEW_LESSONS: Lesson[] = [
  ...NEW_LESSONS_PART_1A,
  ...NEW_LESSONS_PART_1B,
  ...NEW_LESSONS_PART_2A,
  ...NEW_LESSONS_PART_2B,
  ...NEW_LESSONS_PART_3,
];
