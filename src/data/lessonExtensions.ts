import type { LessonPedagogicalMetadata } from '../learning/curriculumTypes';
import { LESSON_EXTENSIONS_PART_1 } from './lessonExtensionsPart1';
import { LESSON_EXTENSIONS_PART_2 } from './lessonExtensionsPart2';
import { LESSON_EXTENSIONS_PART_3 } from './lessonExtensionsPart3';

export const LESSON_PEDAGOGICAL_EXTENSIONS: Readonly<Record<string, LessonPedagogicalMetadata>> = {
  ...LESSON_EXTENSIONS_PART_1,
  ...LESSON_EXTENSIONS_PART_2,
  ...LESSON_EXTENSIONS_PART_3,
};
