import type { ActiveLocaleCode, TranslationCatalog } from './types';

export const ONBOARDING_CATALOGS: Readonly<
  Record<ActiveLocaleCode, TranslationCatalog['onboarding']>
> = {
  en: {
    regionAriaLabel: 'Clave getting started guide',
    skipGuide: 'Skip guide',
    stepCounter: 'Step {current} of {total}',
    stepsAriaLabel: 'Onboarding steps',
    goToStepAriaLabel: 'Go to step {step}',
    step1Title: 'Keyboard geography: locate Middle C',
    step1Body:
      'Black keys repeat in alternating groups of two and three. The white key immediately left of any group of two black keys is C.',
    step1CheckPrompt: 'Optional check: find Middle C (C4) on the keyboard below',
    step1FoundC: 'Middle C located',
    step1GroupsBadge: 'Groups of 2 & 3 black keys',
    keyboardAriaLabel: 'Interactive one-octave keyboard from C4 to B4',
    whiteKeyAriaLabel: 'White key {index} of {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Black key: {label}, {landmark}',
    landmarkC: 'white key immediately left of the 2-black-key group',
    landmarkD: 'white key between the 2 black keys',
    landmarkE: 'white key immediately right of the 2-black-key group',
    landmarkF: 'white key immediately left of the 3-black-key group',
    landmarkG: 'white key between the first and second keys of the 3-black-key group',
    landmarkA: 'white key between the second and third keys of the 3-black-key group',
    landmarkB: 'white key immediately right of the 3-black-key group',
    landmarkCs: 'left key of the 2-black-key group',
    landmarkDs: 'right key of the 2-black-key group',
    landmarkFs: 'first key of the 3-black-key group',
    landmarkGs: 'middle key of the 3-black-key group',
    landmarkAs: 'third key of the 3-black-key group',
    feedbackDefault:
      'Select any key to preview its pitch (when audio is available) and inspect its landmark position. You can continue without completing this check.',
    feedbackMiddleC:
      'This is Middle C (C4). The same two-black-key landmark helps you locate C in every octave, place your hands in Lesson 1, and orient on the staff later.',
    feedbackOtherKey:
      'You selected {label} ({landmark}). For Middle C (C4), look for the white key immediately left of the 2-black-key group.',
    audioFallbackNote:
      'Keys play audio when sound is available; pitch names and landmark descriptions always appear in text.',
    whereThisLeadsLabel: 'Where this leads:',
    whereThisLeadsPath:
      'Keyboard landmark → Find C4 → C4–G4 pattern (Lesson 1) → Left-hand C3–G3, Treble Clef reading & Study Etude No. 1.',
    step2Title: 'How each lesson works',
    step2Subtitle:
      'Each lesson uses the same three-step cycle—no questionnaires or accounts required.',
    step2Card1Title: '01. Observe & Listen',
    step2Card1Body:
      'Read the short explanation and view or hear the musical example, where audio is provided.',
    step2Card2Title: '02. Play & Apply',
    step2Card2Body:
      'Try the task on the on-screen keys, computer keyboard, or a USB MIDI keyboard, where supported.',
    step2Card3Title: '03. Check & Adjust',
    step2Card3Body:
      'In guided drills, Wait Mode checks expected pitches and Tempo Flow measures timing against a steady pulse; other checks report what matched and what to revisit.',
    step2Disclaimer:
      'Automated checks cover pitch and timing only—hand posture, wrist release, and physical comfort remain self-monitored.',
    step3Title: 'Lesson 1: Finding Middle C & Black-Key Landmarks',
    step3Body:
      'Locate Middle C (C4) from the two-black-key group, then play the right-hand C4–G4 ascending and descending drill (fingers 1–5) in Wait Mode. Completing the Middle C check and reaching 70% accuracy on the drill finishes the lesson. An optional creative prompt invites a 4–6 note answer across C4–G4.',
    step3Continuation:
      'Follow-up lessons and pieces build directly from this position: Left-Hand C3–G3, Two Hands Together, Treble Clef reading, Study Etude No. 1, and the C Major 1-octave scale.',
    step3Meta: "~3 min · Wait Mode · On-screen, QWERTY (A–'), or USB MIDI",
    step3HelpHint: 'Help (?) opens controls anytime',
    alreadyFamiliar: 'Already familiar with the basics?',
    browseAcademyCta: 'Browse the Academy and choose where to begin.',
    back: 'Back',
    next: 'Next',
    startLesson1: 'Start Lesson 1',
    privacyNote:
      'Progress stays local on this device—no account, no cloud sync, no usage tracking.',
  },
  ru: {
    regionAriaLabel: 'Вводное руководство Clave',
    skipGuide: 'Пропустить вводную',
    stepCounter: 'Шаг {current} из {total}',
    stepsAriaLabel: 'Шаги вводного руководства',
    goToStepAriaLabel: 'Перейти к шагу {step}',
    step1Title: 'География клавиатуры: найдите До первой октавы (C4)',
    step1Body:
      'Чёрные клавиши повторяются чередующимися группами по две и по три. Белая клавиша сразу слева от любой группы из двух чёрных клавиш — это До (C).',
    step1CheckPrompt: 'Необязательная проверка: найдите До первой октавы (C4) на клавиатуре ниже',
    step1FoundC: 'C4 найдено',
    step1GroupsBadge: 'Группы из 2 и 3 чёрных клавиш',
    keyboardAriaLabel: 'Интерактивная однооктавная клавиатура от C4 до B4',
    whiteKeyAriaLabel: 'Белая клавиша {index} из {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Чёрная клавиша: {label}, {landmark}',
    landmarkC: 'белая клавиша сразу слева от группы из 2 чёрных клавиш',
    landmarkD: 'белая клавиша между 2 чёрными клавишами',
    landmarkE: 'белая клавиша сразу справа от группы из 2 чёрных клавиш',
    landmarkF: 'белая клавиша сразу слева от группы из 3 чёрных клавиш',
    landmarkG: 'белая клавиша между первой и второй клавишами группы из 3 чёрных',
    landmarkA: 'белая клавиша между второй и третьей клавишами группы из 3 чёрных',
    landmarkB: 'белая клавиша сразу справа от группы из 3 чёрных клавиш',
    landmarkCs: 'левая клавиша в группе из 2 чёрных',
    landmarkDs: 'правая клавиша в группе из 2 чёрных',
    landmarkFs: 'первая клавиша в группе из 3 чёрных',
    landmarkGs: 'средняя клавиша в группе из 3 чёрных',
    landmarkAs: 'третья клавиша в группе из 3 чёрных',
    feedbackDefault:
      'Нажмите любую клавишу, чтобы услышать высоту звука (если доступен звук) и увидеть её ориентир на клавиатуре. Вы можете продолжить без этой проверки.',
    feedbackMiddleC:
      'Это До первой октавы (C4). Тот же ориентир по двум чёрным клавишам поможет находить До в любой октаве, поставить руки в Уроке 1 и читать нотный стан.',
    feedbackOtherKey:
      'Вы выбрали {label} ({landmark}). Чтобы найти До первой октавы (C4), ищите белую клавишу сразу слева от группы из 2 чёрных клавиш.',
    audioFallbackNote:
      'Клавиши звучат при наличии аудио; названия нот и описания ориентиров всегда отображаются текстом.',
    whereThisLeadsLabel: 'Что дальше:',
    whereThisLeadsPath:
      'Ориентир клавиатуры → Поиск C4 → Мотив C4–G4 (Урок 1) → Левая рука C3–G3, скрипичный ключ и Учебный этюд № 1.',
    step2Title: 'Как устроен каждый урок',
    step2Subtitle:
      'Все уроки проходят по единому трёхшаговому циклу — без анкет и учётных записей.',
    step2Card1Title: '01. Наблюдайте и слушайте',
    step2Card1Body:
      'Прочитайте краткое пояснение и просмотрите или прослушайте музыкальный пример, где доступно аудио.',
    step2Card2Title: '02. Сыграйте и примените',
    step2Card2Body:
      'Выполните задание на экранных клавишах, компьютерной клавиатуре или USB MIDI-клавиатуре, где поддерживается.',
    step2Card3Title: '03. Проверьте и скорректируйте',
    step2Card3Body:
      'В управляемых упражнениях Wait Mode проверяет ожидаемые ноты, а Tempo Flow измеряет точность ритма по ровному пульсу; остальные задания показывают совпадения и места для повтора.',
    step2Disclaimer:
      'Автопроверка оценивает только высоту звука и время нажатия — постановка рук, свобода запястий и физический комфорт остаются под вашим контролем.',
    step3Title: 'Урок 1: Поиск C4 и ориентиры чёрных клавиш',
    step3Body:
      'Найдите До первой октавы (C4) по группе из двух чёрных клавиш, затем сыграйте восходящее и нисходящее упражнение правой рукой C4–G4 (пальцы 1–5) в Wait Mode. Для завершения урока достаточно пройти проверку C4 и набрать 70% точности. Дополнительное творческое задание предложит сочинить ответ из 4–6 нот в диапазоне C4–G4.',
    step3Continuation:
      'Следующие уроки и пьесы опираются на эту позицию: Левая рука C3–G3, Две руки вместе, Чтение в скрипичном ключе, Учебный этюд № 1 и гамма До мажор в одну октаву.',
    step3Meta: "~3 мин · Wait Mode · Экран, QWERTY (A–') или USB MIDI",
    step3HelpHint: 'Кнопка «Справка» (?) открывает управление в любой момент',
    alreadyFamiliar: 'Уже знакомы с основами?',
    browseAcademyCta: 'Откройте Академию и выберите, с чего начать.',
    back: 'Назад',
    next: 'Далее',
    startLesson1: 'Начать урок 1',
    privacyNote:
      'Прогресс хранится локально на этом устройстве — без аккаунтов, облачной синхронизации и трекинга.',
  },
  ro: {
    regionAriaLabel: 'Ghid de pornire Clave',
    skipGuide: 'Sari peste ghid',
    stepCounter: 'Pasul {current} din {total}',
    stepsAriaLabel: 'Pașii ghidului inițial',
    goToStepAriaLabel: 'Mergi la pasul {step}',
    step1Title: 'Geografia claviaturii: localizează Do central (C4)',
    step1Body:
      'Clapele negre se repetă în grupuri alternante de câte două și trei. Clapa albă aflată imediat la stânga oricărui grup de două clape negre este Do (C).',
    step1CheckPrompt: 'Verificare opțională: găsește Do central (C4) pe claviatura de mai jos',
    step1FoundC: 'C4 localizat',
    step1GroupsBadge: 'Grupuri de 2 și 3 clape negre',
    keyboardAriaLabel: 'Claviatură interactivă de o octavă de la C4 la B4',
    whiteKeyAriaLabel: 'Clapă albă {index} din {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Clapă neagră: {label}, {landmark}',
    landmarkC: 'clapa albă imediat la stânga grupului de 2 clape negre',
    landmarkD: 'clapa albă dintre cele 2 clape negre',
    landmarkE: 'clapa albă imediat la dreapta grupului de 2 clape negre',
    landmarkF: 'clapa albă imediat la stânga grupului de 3 clape negre',
    landmarkG: 'clapa albă dintre prima și a doua clapă a grupului de 3 clape negre',
    landmarkA: 'clapa albă dintre a doua și a treia clapă a grupului de 3 clape negre',
    landmarkB: 'clapa albă imediat la dreapta grupului de 3 clape negre',
    landmarkCs: 'clapa din stânga a grupului de 2 clape negre',
    landmarkDs: 'clapa din dreapta a grupului de 2 clape negre',
    landmarkFs: 'prima clapă a grupului de 3 clape negre',
    landmarkGs: 'clapa din mijloc a grupului de 3 clape negre',
    landmarkAs: 'a treia clapă a grupului de 3 clape negre',
    feedbackDefault:
      'Selectează orice clapă pentru a-i previzualiza înălțimea (când sunetul este disponibil) și a-i vedea reperul vizual. Poți continua fără să finalizezi această verificare.',
    feedbackMiddleC:
      'Acesta este Do central (C4). Același reper cu două clape negre te ajută să găsești nota C în fiecare octavă, să așezi mâinile în Lecția 1 și să te orientezi pe portativ.',
    feedbackOtherKey:
      'Ai selectat {label} ({landmark}). Pentru Do central (C4), caută clapa albă imediat la stânga grupului de 2 clape negre.',
    audioFallbackNote:
      'Clapele redau sunet când audio este disponibil; numele notelor și descrierile reperelor apar întotdeauna în text.',
    whereThisLeadsLabel: 'Unde duce mai departe:',
    whereThisLeadsPath:
      'Reper pe claviatură → Găsește C4 → Model C4–G4 (Lecția 1) → Mâna stângă C3–G3, citire în cheia Sol și Studiul nr. 1.',
    step2Title: 'Cum funcționează fiecare lecție',
    step2Subtitle:
      'Fiecare lecție urmează același ciclu în trei pași — fără chestionare sau conturi.',
    step2Card1Title: '01. Observă și ascultă',
    step2Card1Body:
      'Citește explicația scurtă și privește sau ascultă exemplul muzical, acolo unde există audio.',
    step2Card2Title: '02. Cântă și aplică',
    step2Card2Body:
      'Încearcă exercițiul pe clapele de pe ecran, tastatura calculatorului sau o claviatură USB MIDI, unde este suportat.',
    step2Card3Title: '03. Verifică și ajustează',
    step2Card3Body:
      'În exercițiile ghidate, Wait Mode verifică notele așteptate, iar Tempo Flow măsoară sincronizarea față de un puls constant; celelalte verificări arată ce s-a potrivit și ce merită reluat.',
    step2Disclaimer:
      'Verificările automate acoperă doar înălțimea și timpul — poziția mâinii, relaxarea încheieturii și confortul fizic rămân monitorizate de tine.',
    step3Title: 'Lecția 1: Găsirea lui C4 și reperele clapelor negre',
    step3Body:
      'Localizează Do central (C4) pornind de la grupul de două clape negre, apoi cântă cu mâna dreaptă exercițiul ascendent și descendent C4–G4 (degetele 1–5) în Wait Mode. Finalizarea verificării C4 și atingerea unei acurateți de 70% încheie lecția. O provocare creativă opțională te invită la un răspuns de 4–6 note pe C4–G4.',
    step3Continuation:
      'Lecțiile și piesele următoare continuă direct din această poziție: Mâna stângă C3–G3, Ambele mâini împreună, Citire în cheia Sol, Studiul nr. 1 și gama Do major pe o octavă.',
    step3Meta: "~3 min · Wait Mode · Ecran, QWERTY (A–') sau USB MIDI",
    step3HelpHint: 'Ajutor (?) deschide controalele oricând',
    alreadyFamiliar: 'Cunoști deja bazele?',
    browseAcademyCta: 'Explorează Academia și alege de unde să începi.',
    back: 'Înapoi',
    next: 'Următorul',
    startLesson1: 'Începe Lecția 1',
    privacyNote:
      'Progresul rămâne local pe acest dispozitiv — fără cont, sincronizare în cloud sau urmărire.',
  },
  uk: {
    regionAriaLabel: 'Початковий посібник Clave',
    skipGuide: 'Пропустити гід',
    stepCounter: 'Крок {current} з {total}',
    stepsAriaLabel: 'Кроки початкового гіда',
    goToStepAriaLabel: 'Перейти до кроку {step}',
    step1Title: 'Геометрія клавіатури: знайдіть До першої октави (C4)',
    step1Body:
      'Чорні клавіші повторюються групами по дві та три. Біла клавіша одразу ліворуч від будь-якої групи з двох чорних клавіш — це До (C).',
    step1CheckPrompt: 'Необов’язкова перевірка: знайдіть C4 на клавіатурі нижче',
    step1FoundC: 'C4 знайдено',
    step1GroupsBadge: 'Групи з 2 і 3 чорних клавіш',
    keyboardAriaLabel: 'Інтерактивна однооктавна клавіатура від C4 до B4',
    whiteKeyAriaLabel: 'Біла клавіша {index} з {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Чорна клавіша: {label}, {landmark}',
    landmarkC: 'біла клавіша одразу ліворуч від групи з 2 чорних клавіш',
    landmarkD: 'біла клавіша між 2 чорними клавішами',
    landmarkE: 'біла клавіша одразу праворуч від групи з 2 чорних клавіш',
    landmarkF: 'біла клавіша одразу ліворуч від групи з 3 чорних клавіш',
    landmarkG: 'біла клавіша між першою і другою клавішами групи з 3 чорних',
    landmarkA: 'біла клавіша між другою і третьою клавішами групи з 3 чорних',
    landmarkB: 'біла клавіша одразу праворуч від групи з 3 чорних клавіш',
    landmarkCs: 'ліва клавіша в групі з 2 чорних',
    landmarkDs: 'права клавіша в групі з 2 чорних',
    landmarkFs: 'перша клавіша в групі з 3 чорних',
    landmarkGs: 'середня клавіша в групі з 3 чорних',
    landmarkAs: 'третя клавіша в групі з 3 чорних',
    feedbackDefault:
      'Натисніть будь-яку клавішу, щоб почути її висоту (коли доступний звук) і побачити орієнтир. Можна продовжити без виконання цієї перевірки.',
    feedbackMiddleC:
      'Це До першої октави (C4). Той самий орієнтир за двома чорними клавішами допомагає знаходити C у кожній октаві, поставити руки в Уроці 1 і читати ноти.',
    feedbackOtherKey:
      'Ви вибрали {label} ({landmark}). Для C4 шукайте білу клавішу одразу ліворуч від групи з 2 чорних клавіш.',
    audioFallbackNote:
      'Клавіші відтворюють звук, коли аудіо доступне; назви нот і описи орієнтирів завжди відображаються текстом.',
    whereThisLeadsLabel: 'Куди це веде:',
    whereThisLeadsPath:
      'Орієнтир клавіатури → Знайти C4 → Фігура C4–G4 (Урок 1) → Ліва рука C3–G3, скрипковий ключ і Навчальний етюд № 1.',
    step2Title: 'Як побудований кожен урок',
    step2Subtitle:
      'Кожен урок проходить один і той самий триетапний цикл — без анкет і акаунтів.',
    step2Card1Title: '01. Спостерігайте й слухайте',
    step2Card1Body:
      'Прочитайте коротке пояснення та перегляньте або прослухайте музичний приклад, де доступне аудіо.',
    step2Card2Title: '02. Грайте й застосовуйте',
    step2Card2Body:
      'Виконайте вправу на екранних клавішах, комп’ютерній клавіатурі або USB MIDI-клавіатурі, де підтримується.',
    step2Card3Title: '03. Перевірте й скоригуйте',
    step2Card3Body:
      'У керованих вправах Wait Mode перевіряє очікувані ноти, а Tempo Flow вимірює ритм за рівним пульсом; інші перевірки показують, що збіглося і що варто повторити.',
    step2Disclaimer:
      'Автоматична перевірка охоплює лише висоту звуку й час — постановку рук, свободу зап’ястя та комфорт ви контролюєте самостійно.',
    step3Title: 'Урок 1: Пошук C4 та орієнтири чорних клавіш',
    step3Body:
      'Знайдіть До першої октави (C4) за групою з двох чорних клавіш, потім зіграйте правою рукою висхідну та низхідну вправу C4–G4 (пальці 1–5) у Wait Mode. Завершення перевірки C4 і точність 70% завершують урок. Додаткове творче завдання пропонує відповідь із 4–6 нот у діапазоні C4–G4.',
    step3Continuation:
      'Наступні уроки й п’єси спираються на цю позицію: Ліва рука C3–G3, Дві руки разом, Читання у скрипковому ключі, Навчальний етюд № 1 і гама До мажор в одну октаву.',
    step3Meta: "~3 хв · Wait Mode · Екран, QWERTY (A–') або USB MIDI",
    step3HelpHint: 'Довідка (?) відкриває керування в будь-який момент',
    alreadyFamiliar: 'Уже знайомі з основами?',
    browseAcademyCta: 'Відкрийте Академію та виберіть, з чого почати.',
    back: 'Назад',
    next: 'Далі',
    startLesson1: 'Почати урок 1',
    privacyNote:
      'Прогрес залишається локально на цьому пристрої — без акаунта, хмарної синхронізації чи стеження.',
  },
  de: {
    regionAriaLabel: 'Clave Einstiegsanleitung',
    skipGuide: 'Anleitung überspringen',
    stepCounter: 'Schritt {current} von {total}',
    stepsAriaLabel: 'Schritte der Einführung',
    goToStepAriaLabel: 'Zu Schritt {step} wechseln',
    step1Title: 'Tastatur-Orientierung: Das mittlere C (C4) finden',
    step1Body:
      'Schwarze Tasten wiederholen sich abwechselnd in Zweier- und Dreiergruppen. Die weiße Taste unmittelbar links neben jeder Zweiergruppe ist C.',
    step1CheckPrompt: 'Optionale Prüfung: Finde das mittlere C (C4) auf der Tastatur unten',
    step1FoundC: 'C4 gefunden',
    step1GroupsBadge: '2er- & 3er-Gruppen schwarzer Tasten',
    keyboardAriaLabel: 'Interaktive Ein-Oktav-Tastatur von C4 bis B4',
    whiteKeyAriaLabel: 'Weiße Taste {index} von {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Schwarze Taste: {label}, {landmark}',
    landmarkC: 'weiße Taste unmittelbar links neben der 2er-Gruppe schwarzer Tasten',
    landmarkD: 'weiße Taste zwischen den 2 schwarzen Tasten',
    landmarkE: 'weiße Taste unmittelbar rechts neben der 2er-Gruppe schwarzer Tasten',
    landmarkF: 'weiße Taste unmittelbar links neben der 3er-Gruppe schwarzer Tasten',
    landmarkG: 'weiße Taste zwischen der ersten und zweiten Taste der 3er-Gruppe',
    landmarkA: 'weiße Taste zwischen der zweiten und dritten Taste der 3er-Gruppe',
    landmarkB: 'weiße Taste unmittelbar rechts neben der 3er-Gruppe schwarzer Tasten',
    landmarkCs: 'linke Taste der 2er-Gruppe schwarzer Tasten',
    landmarkDs: 'rechte Taste der 2er-Gruppe schwarzer Tasten',
    landmarkFs: 'erste Taste der 3er-Gruppe schwarzer Tasten',
    landmarkGs: 'mittlere Taste der 3er-Gruppe schwarzer Tasten',
    landmarkAs: 'dritte Taste der 3er-Gruppe schwarzer Tasten',
    feedbackDefault:
      'Wähle eine beliebige Taste aus, um ihren Ton anzuhören (falls Audio aktiv ist) und ihren Orientierungspunkt anzuzeigen. Du kannst auch ohne diese Prüfung fortfahren.',
    feedbackMiddleC:
      'Das ist das mittlere C (C4). Derselbe Orientierungspunkt an der Zweiergruppe hilft dir, C in jeder Oktave zu finden, die Hände in Lektion 1 aufzulegen und dich später im Notensystem zu orientieren.',
    feedbackOtherKey:
      'Du hast {label} gewählt ({landmark}). Für das mittlere C (C4) suche die weiße Taste unmittelbar links neben der 2er-Gruppe schwarzer Tasten.',
    audioFallbackNote:
      'Tasten spielen Audio ab, wenn Ton verfügbar ist; Tonnamen und Orientierungshinweise erscheinen immer als Text.',
    whereThisLeadsLabel: 'Wohin das führt:',
    whereThisLeadsPath:
      'Tastatur-Orientierung → C4 finden → C4–G4-Muster (Lektion 1) → Linke Hand C3–G3, Violinschlüssel-Lesen & Etüde Nr. 1.',
    step2Title: 'So funktioniert jede Lektion',
    step2Subtitle:
      'Jede Lektion folgt demselben Dreischritt-Zyklus — ohne Fragebögen oder Benutzerkonten.',
    step2Card1Title: '01. Beobachten & Hören',
    step2Card1Body:
      'Lies die kurze Erklärung und sieh oder höre dir das musikalische Beispiel an, sofern Audio bereitsteht.',
    step2Card2Title: '02. Spielen & Anwenden',
    step2Card2Body:
      'Probiere die Aufgabe auf den Bildschirmtasten, der Computertastatur oder einem USB-MIDI-Keyboard, wo unterstützt.',
    step2Card3Title: '03. Prüfen & Anpassen',
    step2Card3Body:
      'In geführten Übungen prüft der Wait Mode die erwarteten Töne und Tempo Flow das Timing gegen einen gleichmäßigen Puls; andere Aufgaben zeigen Treffer und Wiederholungsbedarf.',
    step2Disclaimer:
      'Automatische Prüfungen erfassen nur Tonhöhe und Timing — Handhaltung, lockeres Handgelenk und Komfort beobachtest du selbst.',
    step3Title: 'Lektion 1: C4 finden & schwarze Orientierungstasten',
    step3Body:
      'Finde das mittlere C (C4) anhand der Zweiergruppe schwarzer Tasten und spiele dann mit der rechten Hand die auf- und absteigende Übung C4–G4 (Finger 1–5) im Wait Mode. Der abgeschlossene C4-Check und mindestens 70 % Genauigkeit beenden die Lektion. Eine optionale Kreativaufgabe lädt zu einer 4–6-Ton-Antwort in C4–G4 ein.',
    step3Continuation:
      'Weitere Lektionen und Stücke bauen direkt auf dieser Lage auf: Linke Hand C3–G3, Beide Hände zusammen, Violinschlüssel, Etüde Nr. 1 und die C-Dur-Tonleiter über eine Oktave.',
    step3Meta: "~3 Min. · Wait Mode · Bildschirm, QWERTY (A–') oder USB-MIDI",
    step3HelpHint: 'Hilfe (?) öffnet jederzeit die Steuerung',
    alreadyFamiliar: 'Mit den Grundlagen schon vertraut?',
    browseAcademyCta: 'Durchstöbere die Akademie und wähle deinen Einstieg.',
    back: 'Zurück',
    next: 'Weiter',
    startLesson1: 'Lektion 1 starten',
    privacyNote:
      'Dein Fortschritt bleibt lokal auf diesem Gerät — kein Konto, kein Cloud-Sync, kein Tracking.',
  },
  es: {
    regionAriaLabel: 'Guía de inicio de Clave',
    skipGuide: 'Omitir guía',
    stepCounter: 'Paso {current} de {total}',
    stepsAriaLabel: 'Pasos de introducción',
    goToStepAriaLabel: 'Ir al paso {step}',
    step1Title: 'Geografía del teclado: localiza el Do central (C4)',
    step1Body:
      'Las teclas negras se repiten en grupos alternos de dos y tres. La tecla blanca situada inmediatamente a la izquierda de cualquier grupo de dos teclas negras es Do (C).',
    step1CheckPrompt: 'Comprobación opcional: encuentra el Do central (C4) en el teclado inferior',
    step1FoundC: 'C4 localizado',
    step1GroupsBadge: 'Grupos de 2 y 3 teclas negras',
    keyboardAriaLabel: 'Teclado interactivo de una octava de C4 a B4',
    whiteKeyAriaLabel: 'Tecla blanca {index} de {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Tecla negra: {label}, {landmark}',
    landmarkC: 'tecla blanca inmediatamente a la izquierda del grupo de 2 teclas negras',
    landmarkD: 'tecla blanca entre las 2 teclas negras',
    landmarkE: 'tecla blanca inmediatamente a la derecha del grupo de 2 teclas negras',
    landmarkF: 'tecla blanca inmediatamente a la izquierda del grupo de 3 teclas negras',
    landmarkG: 'tecla blanca entre la primera y la segunda tecla del grupo de 3 teclas negras',
    landmarkA: 'tecla blanca entre la segunda y la tercera tecla del grupo de 3 teclas negras',
    landmarkB: 'tecla blanca inmediatamente a la derecha del grupo de 3 teclas negras',
    landmarkCs: 'tecla izquierda del grupo de 2 teclas negras',
    landmarkDs: 'tecla derecha del grupo de 2 teclas negras',
    landmarkFs: 'primera tecla del grupo de 3 teclas negras',
    landmarkGs: 'tecla central del grupo de 3 teclas negras',
    landmarkAs: 'tercera tecla del grupo de 3 teclas negras',
    feedbackDefault:
      'Pulsa cualquier tecla para escuchar su altura (si hay audio disponible) e inspeccionar su punto de referencia. Puedes continuar sin completar esta comprobación.',
    feedbackMiddleC:
      'Este es el Do central (C4). La misma referencia de dos teclas negras te ayuda a ubicar C en cada octava, colocar las manos en la Lección 1 y orientarte en el pentagrama.',
    feedbackOtherKey:
      'Seleccionaste {label} ({landmark}). Para el Do central (C4), busca la tecla blanca inmediatamente a la izquierda del grupo de 2 teclas negras.',
    audioFallbackNote:
      'Las teclas suenan cuando el audio está disponible; los nombres de las notas y sus referencias siempre aparecen en texto.',
    whereThisLeadsLabel: 'Adónde lleva esto:',
    whereThisLeadsPath:
      'Referencia en el teclado → Encontrar C4 → Patrón C4–G4 (Lección 1) → Mano izquierda C3–G3, lectura en clave de Sol y Estudio n.º 1.',
    step2Title: 'Cómo funciona cada lección',
    step2Subtitle:
      'Cada lección sigue el mismo ciclo de tres pasos, sin cuestionarios ni cuentas.',
    step2Card1Title: '01. Observa y escucha',
    step2Card1Body:
      'Lee la explicación breve y mira o escucha el ejemplo musical cuando haya audio disponible.',
    step2Card2Title: '02. Toca y aplica',
    step2Card2Body:
      'Practica el ejercicio en las teclas en pantalla, el teclado del ordenador o un teclado USB MIDI compatible.',
    step2Card3Title: '03. Comprueba y ajusta',
    step2Card3Body:
      'En ejercicios guiados, Wait Mode evalúa las alturas esperadas y Tempo Flow mide la precisión frente a un pulso constante; las demás pruebas indican aciertos y aspectos a repasar.',
    step2Disclaimer:
      'Las comprobaciones automáticas solo cubren altura y ritmo; la postura de la mano, la soltura de muñeca y tu comodidad siguen bajo tu propio criterio.',
    step3Title: 'Lección 1: Encontrar C4 y referencias de teclas negras',
    step3Body:
      'Localiza el Do central (C4) a partir del grupo de dos teclas negras y luego toca con la mano derecha el ejercicio ascendente y descendente C4–G4 (dedos 1–5) en Wait Mode. Completar la comprobación de C4 y alcanzar un 70 % de precisión finaliza la lección. Una consigna creativa opcional propone responder con 4–6 notas entre C4 y G4.',
    step3Continuation:
      'Las siguientes lecciones y piezas parten directamente de esta posición: Mano izquierda C3–G3, Dos manos juntas, Lectura en clave de Sol, Estudio n.º 1 y escala de Do mayor de 1 octava.',
    step3Meta: "~3 min · Wait Mode · Pantalla, QWERTY (A–') o USB MIDI",
    step3HelpHint: 'Ayuda (?) abre los controles en cualquier momento',
    alreadyFamiliar: '¿Ya conoces lo básico?',
    browseAcademyCta: 'Explora la Academia y elige por dónde empezar.',
    back: 'Atrás',
    next: 'Siguiente',
    startLesson1: 'Comenzar Lección 1',
    privacyNote:
      'Tu progreso permanece local en este dispositivo: sin cuentas, sin sincronización en la nube ni rastreo.',
  },
  fr: {
    regionAriaLabel: 'Guide de démarrage Clave',
    skipGuide: 'Passer le guide',
    stepCounter: 'Étape {current} sur {total}',
    stepsAriaLabel: 'Étapes de prise en main',
    goToStepAriaLabel: 'Aller à l’étape {step}',
    step1Title: 'Géographie du clavier : repérer le Do central (C4)',
    step1Body:
      'Les touches noires se répètent en groupes alternés de deux et trois. La touche blanche placée immédiatement à gauche de n’importe quel groupe de deux touches noires est un Do (C).',
    step1CheckPrompt: 'Vérification facultative : trouvez le Do central (C4) sur le clavier ci-dessous',
    step1FoundC: 'C4 repéré',
    step1GroupsBadge: 'Groupes de 2 et 3 touches noires',
    keyboardAriaLabel: 'Clavier interactif d’une octave de C4 à B4',
    whiteKeyAriaLabel: 'Touche blanche {index} sur {total} : {label}, {landmark}',
    blackKeyAriaLabel: 'Touche noire : {label}, {landmark}',
    landmarkC: 'touche blanche immédiatement à gauche du groupe de 2 touches noires',
    landmarkD: 'touche blanche entre les 2 touches noires',
    landmarkE: 'touche blanche immédiatement à droite du groupe de 2 touches noires',
    landmarkF: 'touche blanche immédiatement à gauche du groupe de 3 touches noires',
    landmarkG: 'touche blanche entre la première et la deuxième touche du groupe de 3 touches noires',
    landmarkA: 'touche blanche entre la deuxième et la troisième touche du groupe de 3 touches noires',
    landmarkB: 'touche blanche immédiatement à droite du groupe de 3 touches noires',
    landmarkCs: 'touche gauche du groupe de 2 touches noires',
    landmarkDs: 'touche droite du groupe de 2 touches noires',
    landmarkFs: 'première touche du groupe de 3 touches noires',
    landmarkGs: 'touche centrale du groupe de 3 touches noires',
    landmarkAs: 'troisième touche du groupe de 3 touches noires',
    feedbackDefault:
      'Sélectionnez n’importe quelle touche pour écouter sa hauteur (lorsque l’audio est actif) et voir son repère. Vous pouvez continuer sans effectuer ce contrôle.',
    feedbackMiddleC:
      'C’est le Do central (C4). Ce même repère de deux touches noires aide à situer C à chaque octave, à placer les mains dans la Leçon 1 et à se repérer sur la portée.',
    feedbackOtherKey:
      'Vous avez sélectionné {label} ({landmark}). Pour le Do central (C4), cherchez la touche blanche immédiatement à gauche du groupe de 2 touches noires.',
    audioFallbackNote:
      'Les touches jouent un son lorsque l’audio est disponible ; le nom des notes et les repères s’affichent toujours par écrit.',
    whereThisLeadsLabel: 'La suite du parcours :',
    whereThisLeadsPath:
      'Repère clavier → Trouver C4 → Motif C4–G4 (Leçon 1) → Main gauche C3–G3, lecture en clé de Sol et Étude d’étude n° 1.',
    step2Title: 'Comment se déroule chaque leçon',
    step2Subtitle:
      'Chaque leçon suit le même cycle en trois étapes, sans questionnaire ni création de compte.',
    step2Card1Title: '01. Observer et écouter',
    step2Card1Body:
      'Lisez la courte explication et observez ou écoutez l’exemple musical lorsque l’audio est fourni.',
    step2Card2Title: '02. Jouer et appliquer',
    step2Card2Body:
      'Exécutez l’exercice sur le clavier à l’écran, le clavier d’ordinateur ou un clavier USB MIDI pris en charge.',
    step2Card3Title: '03. Vérifier et ajuster',
    step2Card3Body:
      'Dans les exercices guidés, le Wait Mode vérifie les hauteurs attendues et Tempo Flow mesure la précision rythmique sur une pulsation régulière ; les autres bilans indiquent les réussites et les points à revoir.',
    step2Disclaimer:
      'Les vérifications automatisées portent uniquement sur la justesse et le tempo — la posture des mains, la souplesse du poignet et le confort restent sous votre vigilance.',
    step3Title: 'Leçon 1 : Trouver C4 et les repères des touches noires',
    step3Body:
      'Repérez le Do central (C4) à partir du groupe de deux touches noires, puis jouez main droite le motif ascendant et descendant C4–G4 (doigts 1–5) en Wait Mode. Valider le repère C4 et atteindre 70 % de précision termine la leçon. Une consigne créative facultative invite à répondre par 4 à 6 notes sur C4–G4.',
    step3Continuation:
      'Les leçons et morceaux suivants prolongent directement cette position : Main gauche C3–G3, Deux mains ensemble, Lecture en clé de Sol, Étude n° 1 et gamme de Do majeur sur une octave.',
    step3Meta: "~3 min · Wait Mode · Écran, QWERTY (A–') ou USB MIDI",
    step3HelpHint: 'Aide (?) ouvre les commandes à tout moment',
    alreadyFamiliar: 'Déjà à l’aise avec les bases ?',
    browseAcademyCta: 'Parcourez l’Académie et choisissez où commencer.',
    back: 'Retour',
    next: 'Suivant',
    startLesson1: 'Commencer la Leçon 1',
    privacyNote:
      'La progression reste locale sur cet appareil : aucun compte, aucune synchronisation cloud, aucun suivi.',
  },
  it: {
    regionAriaLabel: 'Guida introduttiva di Clave',
    skipGuide: 'Salta guida',
    stepCounter: 'Passaggio {current} di {total}',
    stepsAriaLabel: 'Passaggi introduttivi',
    goToStepAriaLabel: 'Vai al passaggio {step}',
    step1Title: 'Geografia della tastiera: trova il Do centrale (C4)',
    step1Body:
      'I tasti neri si ripetono in gruppi alternati di due e tre. Il tasto bianco subito a sinistra di qualsiasi gruppo di due tasti neri è Do (C).',
    step1CheckPrompt: 'Verifica facoltativa: trova il Do centrale (C4) sulla tastiera qui sotto',
    step1FoundC: 'C4 individuato',
    step1GroupsBadge: 'Gruppi di 2 e 3 tasti neri',
    keyboardAriaLabel: 'Tastiera interattiva di un’ottava da C4 a B4',
    whiteKeyAriaLabel: 'Tasto bianco {index} di {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Tasto nero: {label}, {landmark}',
    landmarkC: 'tasto bianco subito a sinistra del gruppo di 2 tasti neri',
    landmarkD: 'tasto bianco tra i 2 tasti neri',
    landmarkE: 'tasto bianco subito a destra del gruppo di 2 tasti neri',
    landmarkF: 'tasto bianco subito a sinistra del gruppo di 3 tasti neri',
    landmarkG: 'tasto bianco tra il primo e il secondo tasto del gruppo di 3 tasti neri',
    landmarkA: 'tasto bianco tra il secondo e il terzo tasto del gruppo di 3 tasti neri',
    landmarkB: 'tasto bianco subito a destra del gruppo di 3 tasti neri',
    landmarkCs: 'tasto sinistro del gruppo di 2 tasti neri',
    landmarkDs: 'tasto destro del gruppo di 2 tasti neri',
    landmarkFs: 'primo tasto del gruppo di 3 tasti neri',
    landmarkGs: 'tasto centrale del gruppo di 3 tasti neri',
    landmarkAs: 'terzo tasto del gruppo di 3 tasti neri',
    feedbackDefault:
      'Seleziona qualsiasi tasto per ascoltarne l’altezza (quando l’audio è attivo) e vederne il riferimento. Puoi proseguire senza completare questa prova.',
    feedbackMiddleC:
      'Questo è il Do centrale (C4). Lo stesso riferimento dei due tasti neri ti aiuta a individuare C in ogni ottava, posizionare le mani nella Lezione 1 e orientarti sul pentagramma.',
    feedbackOtherKey:
      'Hai selezionato {label} ({landmark}). Per il Do centrale (C4), cerca il tasto bianco subito a sinistra del gruppo di 2 tasti neri.',
    audioFallbackNote:
      'I tasti riproducono suono quando l’audio è disponibile; nomi delle note e riferimenti compaiono sempre in testo.',
    whereThisLeadsLabel: 'Dove porta:',
    whereThisLeadsPath:
      'Riferimento tastiera → Trova C4 → Schema C4–G4 (Lezione 1) → Mano sinistra C3–G3, lettura in chiave di violino e Studio n. 1.',
    step2Title: 'Come funziona ogni lezione',
    step2Subtitle:
      'Ogni lezione segue lo stesso ciclo in tre fasi, senza questionari né account.',
    step2Card1Title: '01. Osserva e ascolta',
    step2Card1Body:
      'Leggi la breve spiegazione e osserva o ascolta l’esempio musicale dove l’audio è disponibile.',
    step2Card2Title: '02. Suona e applica',
    step2Card2Body:
      'Esegui il compito sui tasti a schermo, sulla tastiera del computer o su una tastiera USB MIDI compatibile.',
    step2Card3Title: '03. Verifica e perfeziona',
    step2Card3Body:
      'Negli esercizi guidati, Wait Mode controlla le altezze attese e Tempo Flow misura il ritmo rispetto a un battito costante; gli altri controlli mostrano ciò che corrisponde e cosa rivedere.',
    step2Disclaimer:
      'I controlli automatici valutano solo intonazione e tempo — postura delle mani, scioltezza del polso e comfort fisico restano affidati alla tua attenzione.',
    step3Title: 'Lezione 1: Trovare C4 e riferimenti dei tasti neri',
    step3Body:
      'Individua il Do centrale (C4) dal gruppo di due tasti neri, poi suona con la mano destra l’esercizio ascendente e discendente C4–G4 (dita 1–5) in Wait Mode. Completare il controllo su C4 e raggiungere il 70% di precisione conclude la lezione. Uno spunto creativo facoltativo propone una risposta di 4–6 note su C4–G4.',
    step3Continuation:
      'Le lezioni e i brani successivi proseguono da questa posizione: Mano sinistra C3–G3, Mani insieme, Lettura in chiave di violino, Studio n. 1 e scala di Do maggiore su un’ottava.',
    step3Meta: "~3 min · Wait Mode · Schermo, QWERTY (A–') o USB MIDI",
    step3HelpHint: 'Aiuto (?) apre i comandi in qualsiasi momento',
    alreadyFamiliar: 'Conosci già le basi?',
    browseAcademyCta: 'Esplora l’Accademia e scegli da dove iniziare.',
    back: 'Indietro',
    next: 'Avanti',
    startLesson1: 'Inizia Lezione 1',
    privacyNote:
      'I progressi restano locali su questo dispositivo: nessun account, sincronizzazione cloud o tracciamento.',
  },
  pt: {
    regionAriaLabel: 'Guia inicial do Clave',
    skipGuide: 'Pular guia',
    stepCounter: 'Etapa {current} de {total}',
    stepsAriaLabel: 'Etapas da introdução',
    goToStepAriaLabel: 'Ir para a etapa {step}',
    step1Title: 'Geografia do teclado: localize o Dó central (C4)',
    step1Body:
      'As teclas pretas se repetem em grupos alternados de duas e três. A tecla branca imediatamente à esquerda de qualquer grupo de duas teclas pretas é Dó (C).',
    step1CheckPrompt: 'Verificação opcional: encontre o Dó central (C4) no teclado abaixo',
    step1FoundC: 'C4 localizado',
    step1GroupsBadge: 'Grupos de 2 e 3 teclas pretas',
    keyboardAriaLabel: 'Teclado interativo de uma oitava de C4 a B4',
    whiteKeyAriaLabel: 'Tecla branca {index} de {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Tecla preta: {label}, {landmark}',
    landmarkC: 'tecla branca imediatamente à esquerda do grupo de 2 teclas pretas',
    landmarkD: 'tecla branca entre as 2 teclas pretas',
    landmarkE: 'tecla branca imediatamente à direita do grupo de 2 teclas pretas',
    landmarkF: 'tecla branca imediatamente à esquerda do grupo de 3 teclas pretas',
    landmarkG: 'tecla branca entre a primeira e a segunda tecla do grupo de 3 teclas pretas',
    landmarkA: 'tecla branca entre a segunda e a terceira tecla do grupo de 3 teclas pretas',
    landmarkB: 'tecla branca imediatamente à direita do grupo de 3 teclas pretas',
    landmarkCs: 'tecla esquerda do grupo de 2 teclas pretas',
    landmarkDs: 'tecla direita do grupo de 2 teclas pretas',
    landmarkFs: 'primeira tecla do grupo de 3 teclas pretas',
    landmarkGs: 'tecla do meio do grupo de 3 teclas pretas',
    landmarkAs: 'terceira tecla do grupo de 3 teclas pretas',
    feedbackDefault:
      'Toque qualquer tecla para ouvir sua altura (quando o áudio estiver disponível) e conferir sua referência visual. Você pode continuar sem concluir esta verificação.',
    feedbackMiddleC:
      'Este é o Dó central (C4). A mesma referência de duas teclas pretas ajuda a localizar C em cada oitava, posicionar as mãos na Lição 1 e se orientar na pauta.',
    feedbackOtherKey:
      'Você selecionou {label} ({landmark}). Para o Dó central (C4), procure a tecla branca imediatamente à esquerda do grupo de 2 teclas pretas.',
    audioFallbackNote:
      'As teclas tocam áudio quando o som está disponível; nomes de notas e referências visuais sempre aparecem em texto.',
    whereThisLeadsLabel: 'Aonde isso leva:',
    whereThisLeadsPath:
      'Referência no teclado → Encontrar C4 → Padrão C4–G4 (Lição 1) → Mão esquerda C3–G3, leitura na clave de Sol e Estudo n.º 1.',
    step2Title: 'Como cada lição funciona',
    step2Subtitle:
      'Cada lição segue o mesmo ciclo de três etapas — sem questionários nem contas.',
    step2Card1Title: '01. Observe e ouça',
    step2Card1Body:
      'Leia a explicação breve e veja ou ouça o exemplo musical, quando houver áudio disponível.',
    step2Card2Title: '02. Toque e aplique',
    step2Card2Body:
      'Experimente a tarefa nas teclas da tela, no teclado do computador ou em um teclado USB MIDI compatível.',
    step2Card3Title: '03. Confira e ajuste',
    step2Card3Body:
      'Nos exercícios guiados, o Wait Mode verifica as alturas esperadas e o Tempo Flow mede a precisão rítmica em um pulso estável; outras verificações mostram o que acertou e o que revisar.',
    step2Disclaimer:
      'Verificações automáticas cobrem apenas altura e tempo — postura das mãos, leveza do pulso e conforto físico permanecem sob sua observação.',
    step3Title: 'Lição 1: Encontrando C4 e referências de teclas pretas',
    step3Body:
      'Localize o Dó central (C4) a partir do grupo de duas teclas pretas e depois toque com a mão direita o exercício ascendente e descendente C4–G4 (dedos 1–5) em Wait Mode. Concluir a verificação de C4 e atingir 70% de precisão encerra a lição. Um desafio criativo opcional convida a responder com 4–6 notas em C4–G4.',
    step3Continuation:
      'As próximas lições e peças partem diretamente dessa posição: Mão esquerda C3–G3, Duas mãos juntas, Leitura na clave de Sol, Estudo n.º 1 e escala de Dó maior em 1 oitava.',
    step3Meta: "~3 min · Wait Mode · Tela, QWERTY (A–') ou USB MIDI",
    step3HelpHint: 'Ajuda (?) abre os controles a qualquer momento',
    alreadyFamiliar: 'Já conhece o básico?',
    browseAcademyCta: 'Explore a Academia e escolha por onde começar.',
    back: 'Voltar',
    next: 'Avançar',
    startLesson1: 'Iniciar Lição 1',
    privacyNote:
      'O progresso fica local neste dispositivo — sem conta, sincronização na nuvem ou rastreamento.',
  },
  pl: {
    regionAriaLabel: 'Przewodnik startowy Clave',
    skipGuide: 'Pomiń przewodnik',
    stepCounter: 'Krok {current} z {total}',
    stepsAriaLabel: 'Kroki przewodnika',
    goToStepAriaLabel: 'Przejdź do kroku {step}',
    step1Title: 'Geografia klawiatury: znajdź środkowe C (C4)',
    step1Body:
      'Czarne klawisze powtarzają się naprzemiennie w grupach po dwa i trzy. Biały klawisz bezpośrednio po lewej stronie dowolnej grupy dwóch czarnych klawiszy to C.',
    step1CheckPrompt: 'Opcjonalny test: znajdź środkowe C (C4) na poniższej klawiaturze',
    step1FoundC: 'C4 znalezione',
    step1GroupsBadge: 'Grupy po 2 i 3 czarne klawisze',
    keyboardAriaLabel: 'Interaktywna klawiatura jednej oktawy od C4 do B4',
    whiteKeyAriaLabel: 'Biały klawisz {index} z {total}: {label}, {landmark}',
    blackKeyAriaLabel: 'Czarny klawisz: {label}, {landmark}',
    landmarkC: 'biały klawisz bezpośrednio na lewo od grupy 2 czarnych klawiszy',
    landmarkD: 'biały klawisz między 2 czarnymi klawiszami',
    landmarkE: 'biały klawisz bezpośrednio na prawo od grupy 2 czarnych klawiszy',
    landmarkF: 'biały klawisz bezpośrednio na lewo od grupy 3 czarnych klawiszy',
    landmarkG: 'biały klawisz między pierwszym a drugim klawiszem grupy 3 czarnych',
    landmarkA: 'biały klawisz między drugim a trzecim klawiszem grupy 3 czarnych',
    landmarkB: 'biały klawisz bezpośrednio na prawo od grupy 3 czarnych klawiszy',
    landmarkCs: 'lewy klawisz grupy 2 czarnych klawiszy',
    landmarkDs: 'prawy klawisz grupy 2 czarnych klawiszy',
    landmarkFs: 'pierwszy klawisz grupy 3 czarnych klawiszy',
    landmarkGs: 'środkowy klawisz grupy 3 czarnych klawiszy',
    landmarkAs: 'trzeci klawisz grupy 3 czarnych klawiszy',
    feedbackDefault:
      'Wybierz dowolny klawisz, aby usłyszeć jego wysokość (gdy dźwięk jest dostępny) i sprawdzić punkt odniesienia. Możesz przejść dalej bez kończenia tego testu.',
    feedbackMiddleC:
      'To środkowe C (C4). Ten sam punkt odniesienia z dwoma czarnymi klawiszami pomaga odnaleźć C w każdej oktawie, ułożyć ręce w Lekcji 1 i orientować się na pięciolinii.',
    feedbackOtherKey:
      'Wybrano {label} ({landmark}). Aby znaleźć środkowe C (C4), poszukaj białego klawisza bezpośrednio po lewej stronie grupy 2 czarnych klawiszy.',
    audioFallbackNote:
      'Klawisze grają dźwięk, gdy audio jest dostępne; nazwy dźwięków i opisy punktów odniesienia zawsze wyświetlają się w tekście.',
    whereThisLeadsLabel: 'Dokąd to prowadzi:',
    whereThisLeadsPath:
      'Punkt odniesienia → Znajdź C4 → Układ C4–G4 (Lekcja 1) → Lewa ręka C3–G3, czytanie w kluczu wiolinowym i Etiuda nr 1.',
    step2Title: 'Jak działa każda lekcja',
    step2Subtitle:
      'Każda lekcja opiera się na tym samym cyklu trzech kroków — bez ankiet i zakładania kont.',
    step2Card1Title: '01. Obserwuj i słuchaj',
    step2Card1Body:
      'Przeczytaj krótkie wyjaśnienie oraz obejrzyj lub posłuchaj przykładu muzycznego, gdy dźwięk jest dostępny.',
    step2Card2Title: '02. Zagraj i zastosuj',
    step2Card2Body:
      'Wypróbuj zadanie na klawiszach ekranowych, klawiaturze komputera lub klawiaturze USB MIDI, gdzie jest to obsługiwane.',
    step2Card3Title: '03. Sprawdź i popraw',
    step2Card3Body:
      'W ćwiczeniach prowadzonych Wait Mode sprawdza oczekiwane dźwięki, a Tempo Flow mierzy rytm względem stałego pulsu; pozostałe testy wskazują trafienia i miejsca do powtórki.',
    step2Disclaimer:
      'Automatyczna ocena obejmuje wyłącznie wysokość dźwięku i czas — układ dłoni, rozluźnienie nadgarstka i wygodę kontrolujesz samodzielnie.',
    step3Title: 'Lekcja 1: Odnajdywanie C4 i punkty odniesienia czarnych klawiszy',
    step3Body:
      'Znajdź środkowe C (C4) na podstawie grupy dwóch czarnych klawiszy, a następnie zagraj prawą ręką wznoszące i opadające ćwiczenie C4–G4 (palce 1–5) w trybie Wait Mode. Zaliczenie testu C4 oraz osiągnięcie 70% dokładności kończy lekcję. Opcjonalne zadanie twórcze zachęca do odpowiedzi złożonej z 4–6 nut w zakresie C4–G4.',
    step3Continuation:
      'Kolejne lekcje i utwory rozwijają tę pozycję: Lewa ręka C3–G3, Obie ręce razem, Czytanie w kluczu wiolinowym, Etiuda nr 1 oraz gama C-dur w jednej oktawie.',
    step3Meta: "~3 min · Wait Mode · Ekran, QWERTY (A–') lub USB MIDI",
    step3HelpHint: 'Pomoc (?) otwiera sterowanie w dowolnym momencie',
    alreadyFamiliar: 'Znasz już podstawy?',
    browseAcademyCta: 'Przeglądaj Akademię i wybierz, od czego zacząć.',
    back: 'Wstecz',
    next: 'Dalej',
    startLesson1: 'Rozpocznij Lekcję 1',
    privacyNote:
      'Postępy pozostają lokalnie na tym urządzeniu — bez konta, synchronizacji w chmurze i śledzenia.',
  },
};
