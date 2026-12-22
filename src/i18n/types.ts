export type ActiveLocaleCode =
  | 'en'
  | 'ru'
  | 'ro'
  | 'uk'
  | 'de'
  | 'es'
  | 'fr'
  | 'it'
  | 'pt'
  | 'pl';

export type PreparedFutureLocaleCode = 'zh' | 'ja' | 'ko' | 'ar' | 'he';
export type AnyLocaleCode = ActiveLocaleCode | PreparedFutureLocaleCode;
export type TextDirection = 'ltr' | 'rtl';
export type ScriptFamily = 'latin' | 'cyrillic' | 'cjk' | 'arabic' | 'hebrew';

export interface LocaleDescriptor {
  code: AnyLocaleCode;
  nativeName: string;
  englishName: string;
  direction: TextDirection;
  script: ScriptFamily;
  status: 'active' | 'prepared';
}

export interface PluralForms {
  zero?: string;
  one: string;
  few?: string;
  many?: string;
  other: string;
}

export interface TranslationCatalog {
  nav: {
    skipToContent: string;
    primaryNavLabel: string;
    mobileNavLabel: string;
    practice: string;
    lessons: string;
    review: string;
    skills: string;
    library: string;
    metrics: string;
    midi: string;
    midiConnect: string;
    midiConnected: string;
    help: string;
    helpAriaLabel: string;
    light: string;
    dark: string;
    switchToLight: string;
    switchToDark: string;
    inputReady: string;
    usbMidiPrefix: string;
    sidebarAriaLabel: string;
    studioSubtitle: string;
  };
  display: {
    buttonLabel: string;
    dialogTitle: string;
    languageLabel: string;
    languageIndependenceNote: string;
    textScaleLabel: string;
    highContrastLabel: string;
    highContrastHint: string;
    nonColorSymbolsLabel: string;
    nonColorSymbolsHint: string;
    tactileLabel: string;
    tactileHint: string;
    close: string;
  };
  feedback: {
    perfect: string;
    early: string;
    late: string;
    miss: string;
  };
  errors: {
    fileEmpty: string;
    fileTooLarge: string;
    unsupportedFormat: string;
    invalidScore: string;
    storageUnavailable: string;
    genericImportError: string;
  };
  prompts: {
    confirmDelete: string;
    readOnlyHint: string;
    saveCopyHint: string;
  };
  plurals: {
    notes: PluralForms;
    measures: PluralForms;
    lessons: PluralForms;
    attempts: PluralForms;
  };
  onboarding: {
    regionAriaLabel: string;
    skipGuide: string;
    stepCounter: string;
    stepsAriaLabel: string;
    goToStepAriaLabel: string;
    step1Title: string;
    step1Body: string;
    step1CheckPrompt: string;
    step1FoundC: string;
    step1GroupsBadge: string;
    keyboardAriaLabel: string;
    whiteKeyAriaLabel: string;
    blackKeyAriaLabel: string;
    landmarkC: string;
    landmarkD: string;
    landmarkE: string;
    landmarkF: string;
    landmarkG: string;
    landmarkA: string;
    landmarkB: string;
    landmarkCs: string;
    landmarkDs: string;
    landmarkFs: string;
    landmarkGs: string;
    landmarkAs: string;
    feedbackDefault: string;
    feedbackMiddleC: string;
    feedbackOtherKey: string;
    audioFallbackNote: string;
    whereThisLeadsLabel: string;
    whereThisLeadsPath: string;
    step2Title: string;
    step2Subtitle: string;
    step2Card1Title: string;
    step2Card1Body: string;
    step2Card2Title: string;
    step2Card2Body: string;
    step2Card3Title: string;
    step2Card3Body: string;
    step2Disclaimer: string;
    step3Title: string;
    step3Body: string;
    step3Continuation: string;
    step3Meta: string;
    step3HelpHint: string;
    alreadyFamiliar: string;
    browseAcademyCta: string;
    back: string;
    next: string;
    startLesson1: string;
    privacyNote: string;
  };
  practice: {
    workspaceModeAriaLabel: string;
    adaptiveTab: string;
    repertoireTab: string;
    sessionGoalLabel: string;
    sessionGoalAriaLabel: string;
    minShort: string;
    sightReadingChallenge: string;
    controlsLabel: string;
    controlsAriaLabel: string;
    controlsPopoverLabel: string;
    hintsOn: string;
    hintsOff: string;
    keyHighlightsOn: string;
    keyHighlightsOff: string;
    layoutModeLabel: string;
    layoutContinuous: string;
    layoutClassic: string;
    shortcutsAndMidi: string;
    planHeading: string;
    planSubheading: string;
    startRecommended: string;
    skipForNow: string;
    optionalLabel: string;
    practiceNow: string;
    openInStudio: string;
    repertoireStudy: string;
    detailsToggle: string;
    accuracyStat: string;
    focusStat: string;
    readyToStart: string;
    skippedSessionSummary: string;
    restoreSkipped: string;
    nextInAcademy: string;
    openLesson: string;
    customTitle: string;
    customSubtitle: string;
    skillLabel: string;
    skillAriaLabel: string;
    exerciseTypeLabel: string;
    exerciseTypeAriaLabel: string;
    recommendedForSkill: string;
    stageLabel: string;
    stageAriaLabel: string;
    adaptiveStageOption: string;
    recommendedFallback: string;
    taskFamilyLabel: string;
    taskFamilyAriaLabel: string;
    nextNeededOption: string;
    autoFallback: string;
    generateExercise: string;
    refreshRecommendationsAriaLabel: string;
    creativeTitle: string;
    creativeSubtitle: string;
    roleDueReview: string;
    roleWeakFocus: string;
    roleReinforcement: string;
    roleTransfer: string;
    roleLearnerChoice: string;
    roleRepertoireOptional: string;
    dismiss: string;
    openAcademy: string;
    backToPlan: string;
    exerciseProgress: string;
    completedProgress: string;
  };
  omr: {
    dialogAriaLabel: string;
    title: string;
    subtitle: string;
    closeAriaLabel: string;
    chooseFile: string;
    trySample: string;
    layoutLabel: string;
    layoutAuto: string;
    layoutSingleTreble: string;
    layoutSingleBass: string;
    layoutGrandStaff: string;
    clefLabel: string;
    clefTreble: string;
    clefBass: string;
    keySignatureLabel: string;
    scoreTitleAriaLabel: string;
    scoreTitlePlaceholder: string;
    showEngineNotes: string;
    hideEngineNotes: string;
    activeEngine: string;
    futureCandidate: string;
    pdfOrLowConfidenceNote: string;
    draftScannerNote: string;
    formatLabel: string;
    pagesLabel: string;
    sizeLabel: string;
    pdfTypeLabel: string;
    skewLabel: string;
    confidenceLabel: string;
    overlayHeading: string;
    regionSelectAriaLabel: string;
    regionNone: string;
    regionLeft: string;
    regionRight: string;
    reRecognize: string;
    eventsHeading: string;
    addNote: string;
    play: string;
    noEvents: string;
    emptyState: string;
    shortcutHint: string;
    eventKindAriaLabel: string;
    eventNote: string;
    eventRest: string;
    midiPitchAriaLabel: string;
    durationAriaLabel: string;
    accidentalAriaLabel: string;
    voiceAriaLabel: string;
    measureAriaLabel: string;
    clefAriaLabel: string;
    deleteEventAriaLabel: string;
    editedBadge: string;
    exportMusicXml: string;
    saveToLibrary: string;
    statusDetected: string;
    statusPdfInspected: string;
    statusReRecognized: string;
    statusExported: string;
    statusErrorGeneric: string;
    decodeError: string;
    canvasUnavailable: string;
    defaultScoreTitle: string;
    sampleScoreTitle: string;
    pageImageAlt: string;
  };
  mic: {
    heading: string;
    subtitle: string;
    calibrate: string;
    calibrating: string;
    enableMic: string;
    stopMic: string;
    pitchCardTitle: string;
    pitchPlaceholder: string;
    deviationLabel: string;
    qualityCardTitle: string;
    floorLabel: string;
    gateLabel: string;
    clarityLabel: string;
    snrLabel: string;
    confidenceCardTitle: string;
    pitchMetric: string;
    rhythmMetric: string;
    phrasingMetric: string;
    stabilityMetric: string;
    polyphonicNote: string;
    qualityIdle: string;
    qualityReliable: string;
    qualityPolyphonic: string;
    qualityNoisy: string;
    qualityWeak: string;
    qualitySilence: string;
    earLabTitle: string;
    playPrompt: string;
    checkSungRoot: string;
    next: string;
    kindInterval: string;
    kindChord: string;
    kindMode: string;
    kindCadence: string;
    kindRhythm: string;
    kindMelodic: string;
    unsupportedError: string;
    permissionError: string;
    enableMicHint: string;
  };
}

export const SUPPORTED_LOCALES: ReadonlyArray<LocaleDescriptor> = [
  { code: 'en', nativeName: 'English', englishName: 'English', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', direction: 'ltr', script: 'cyrillic', status: 'active' },
  { code: 'ro', nativeName: 'Română', englishName: 'Romanian', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', direction: 'ltr', script: 'cyrillic', status: 'active' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', direction: 'ltr', script: 'latin', status: 'active' },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', direction: 'ltr', script: 'latin', status: 'active' },
  // Architecture-prepared locales for future translations & RTL/CJK layout validation
  { code: 'zh', nativeName: '中文', englishName: 'Chinese', direction: 'ltr', script: 'cjk', status: 'prepared' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', direction: 'ltr', script: 'cjk', status: 'prepared' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', direction: 'ltr', script: 'cjk', status: 'prepared' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', direction: 'rtl', script: 'arabic', status: 'prepared' },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', direction: 'rtl', script: 'hebrew', status: 'prepared' },
];

export const ACTIVE_LOCALE_CODES: ReadonlyArray<ActiveLocaleCode> = [
  'en',
  'ru',
  'ro',
  'uk',
  'de',
  'es',
  'fr',
  'it',
  'pt',
  'pl',
];
