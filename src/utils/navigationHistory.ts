export type AppNavView =
  | 'practice'
  | 'lessons'
  | 'review'
  | 'skills'
  | 'library'
  | 'metrics'
  | 'midi';

export type AppOnboardingMode = 'none' | 'first-run' | 'reopened';

export interface NavigationLayerState {
  view: AppNavView;
  openLessonId: string | null;
  helpOpen: boolean;
  onboardingMode: AppOnboardingMode;
  viewStack: AppNavView[];
}

export type BackResolution =
  | { action: 'close-onboarding' }
  | { action: 'close-help' }
  | { action: 'close-lesson' }
  | { action: 'pop-view'; nextView: AppNavView; remainingStack: AppNavView[] }
  | { action: 'exit' };

export const CLAVE_NAV_STATE_KEY = '__claveNav';

export interface ClaveHistoryState {
  __claveNav: true;
  depth: number;
}

export function isClaveHistoryState(value: unknown): value is ClaveHistoryState {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Partial<ClaveHistoryState>).__claveNav === true &&
    typeof (value as Partial<ClaveHistoryState>).depth === 'number'
  );
}

/**
 * Resolves a hardware back-button / gesture-nav / browser popstate event in priority order:
 * 1. Close top-most open overlay (onboarding -> help panel -> lesson detail)
 * 2. Return to the previous top-level view if the stack has one
 * 3. Otherwise allow platform exit / default behavior
 */
export function resolveBackStep(state: NavigationLayerState): BackResolution {
  if (state.onboardingMode !== 'none') {
    return { action: 'close-onboarding' };
  }
  if (state.helpOpen) {
    return { action: 'close-help' };
  }
  if (state.view === 'lessons' && state.openLessonId !== null) {
    return { action: 'close-lesson' };
  }
  if (state.viewStack.length > 0) {
    const nextView = state.viewStack[state.viewStack.length - 1];
    return {
      action: 'pop-view',
      nextView,
      remainingStack: state.viewStack.slice(0, -1),
    };
  }
  return { action: 'exit' };
}

export function computeNavigationDepth(state: NavigationLayerState): number {
  return (
    state.viewStack.length +
    (state.view === 'lessons' && state.openLessonId !== null ? 1 : 0) +
    (state.helpOpen ? 1 : 0) +
    (state.onboardingMode !== 'none' ? 1 : 0)
  );
}
