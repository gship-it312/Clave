import { LOCALE_CATALOGS } from './catalogs';
import {
  ACTIVE_LOCALE_CODES,
  SUPPORTED_LOCALES,
  type ActiveLocaleCode,
  type AnyLocaleCode,
  type PluralForms,
  type TextDirection,
  type TranslationCatalog,
} from './types';

export * from './types';
export { LOCALE_CATALOGS } from './catalogs';

export function isActiveLocaleCode(code: string): code is ActiveLocaleCode {
  return (ACTIVE_LOCALE_CODES as readonly string[]).includes(code);
}

export function resolveLocale(input?: string | null): ActiveLocaleCode {
  if (!input) return 'en';
  const normalized = input.trim().toLowerCase();
  if (isActiveLocaleCode(normalized)) return normalized;
  const base = normalized.split(/[-_]/)[0];
  if (base && isActiveLocaleCode(base)) return base;
  return 'en';
}

export function getLocaleDirection(code: AnyLocaleCode | string): TextDirection {
  const normalized = code.trim().toLowerCase().split(/[-_]/)[0];
  const found = SUPPORTED_LOCALES.find((l) => l.code === normalized);
  return found?.direction ?? 'ltr';
}

export function getCatalog(locale: ActiveLocaleCode): TranslationCatalog {
  return LOCALE_CATALOGS[locale] ?? LOCALE_CATALOGS.en;
}

export function formatPlural(
  forms: PluralForms,
  count: number,
  locale: ActiveLocaleCode,
  fallbackForms?: PluralForms
): string {
  const safeCount = Number.isFinite(count) ? count : 0;
  let template: string;
  if (safeCount === 0 && forms.zero) {
    template = forms.zero;
  } else {
    try {
      const rule = new Intl.PluralRules(locale).select(safeCount);
      template =
        (rule === 'one' ? forms.one : undefined) ??
        (rule === 'few' ? forms.few : undefined) ??
        (rule === 'many' ? forms.many : undefined) ??
        forms.other ??
        fallbackForms?.other ??
        '{count}';
    } catch {
      template = safeCount === 1 ? forms.one : forms.other;
    }
  }
  return template.replace('{count}', formatNumber(safeCount, locale));
}

export function formatPluralKey(
  key: keyof TranslationCatalog['plurals'],
  count: number,
  locale: ActiveLocaleCode
): string {
  const catalog = getCatalog(locale);
  const fallback = LOCALE_CATALOGS.en.plurals[key];
  return formatPlural(catalog.plurals[key] ?? fallback, count, locale, fallback);
}

export function formatNumber(
  value: number,
  locale: ActiveLocaleCode,
  options?: Intl.NumberFormatOptions
): string {
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

export function formatDate(
  value: Date | number | string,
  locale: ActiveLocaleCode,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(locale, options ?? { dateStyle: 'medium' }).format(date);
  } catch {
    return String(value);
  }
}
