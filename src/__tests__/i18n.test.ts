/**
 * Localisation contract.
 *
 * Completeness is enforced by the type system (`ru` is typed as `Messages`), so
 * these tests cover what types cannot: that no English leaked into the Russian
 * catalogue, that Russian plural forms are actually correct, that every domain
 * key the UI looks up by id exists, and that numbers are formatted the way each
 * language expects.
 */
import { describe, expect, it } from 'vitest';
import { PROFILES } from '../../core/profiles';
import { SETTING_SPECS } from '../../core/settings';
import type { ValidationCode } from '../../core/safety';
import { BATTERY_TYPE_LABEL } from '../../core/protocols/renogy';
import { en } from '../i18n/en';
import { ru } from '../i18n/ru';
import { createFormatter, localizeNumber } from '../i18n/format';
import { detectLocale, LOCALES, messagesFor, resolveLocale } from '../i18n';

const CATALOGUES = { en, ru };

describe('catalogue coverage', () => {
  it('ships a catalogue for every advertised locale', () => {
    for (const code of LOCALES) expect(messagesFor(code)).toBeDefined();
  });

  it('translates every writable setting in both languages', () => {
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const spec of SETTING_SPECS) {
        const label = m.settingLabels[spec.id];
        expect(label, `${code}: missing label for ${spec.id}`).toBeTruthy();
        expect(label.length, `${code}: empty label for ${spec.id}`).toBeGreaterThan(2);
      }
    }
  });

  it('translates the risk text for every setting a profile can flag', () => {
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const profile of PROFILES) {
        for (const id of Object.keys(profile.risk) as (keyof typeof m.settingRisks)[]) {
          expect(m.settingRisks[id], `${code}: missing risk for ${String(id)}`).toBeTruthy();
        }
      }
    }
  });

  it('names and annotates every curated profile', () => {
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const profile of PROFILES) {
        expect(m.profiles[profile.id], `${code}: missing profile ${profile.id}`).toBeDefined();
        expect(m.profiles[profile.id].name.length).toBeGreaterThan(3);
      }
    }
  });

  it('translates every Renogy battery-type code', () => {
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const key of Object.keys(BATTERY_TYPE_LABEL)) {
        expect(m.batteryTypes[Number(key)], `${code}: missing battery type ${key}`).toBeTruthy();
      }
    }
  });

  it('has a message for every way the safety layer can reject a write', () => {
    const codes: ValidationCode[] = [
      'not_a_number',
      'out_of_range',
      'cell_ov_release',
      'cell_uv_release',
      'pack_ov_release',
      'pack_uv_release',
      'chg_ot_release',
      'chg_ut_release',
      'balance_below_ovp',
      'float_below_boost',
      'boost_below_limit',
      'limit_below_ov',
      'equalize_below_boost',
      'boost_return_below_float',
      'batt_type_integer',
      'cycle_exceeds_design',
      'above_cell_max',
      'below_cell_min',
      'charge_below_min_temp',
    ];
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const v of codes) {
        const text = m.validation[v]({ min: 1, max: 2, chemistry: 'LIFEPO4', mv: 20, deg: 2, volts: 0.2 });
        expect(text, `${code}: missing validation message ${v}`).toBeTruthy();
      }
    }
  });

  it('translates every device model line', () => {
    for (const [code, m] of Object.entries(CATALOGUES)) {
      for (const id of ['wattcycle-314', 'rover-40', 'smartshunt-500', 'dcc50s']) {
        expect(m.devices.models[id], `${code}: missing model for ${id}`).toBeTruthy();
      }
    }
  });
});

describe('no untranslated English in the Russian catalogue', () => {
  /** Walks the catalogue, calling functions with plausible arguments. */
  const collect = (node: unknown, path: string, out: [string, string][]) => {
    if (typeof node === 'string') {
      out.push([path, node]);
      return;
    }
    if (typeof node === 'function') {
      try {
        const value = (node as (...a: unknown[]) => unknown)(2, 'X', 'Y', 'Z');
        if (typeof value === 'string') out.push([path, value]);
      } catch {
        /* signature we cannot guess — covered by the coverage tests above */
      }
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) collect(value, `${path}.${key}`, out);
    }
  };

  it('contains Cyrillic wherever it contains prose', () => {
    const strings: [string, string][] = [];
    collect(ru, 'ru', strings);

    // Product names, protocol names, units, codes and cell chemistries are
    // legitimately Latin: Russian technical writing spells LiFePO₄ and Li-ion
    // exactly the way English does, and transliterating them would be wrong.
    const ALLOWED =
      /^(ru\.(app\.name|locale\.tag|locale\.decimal|units\.|devices\.models\.|profiles\.|scanner\.chemistries\.))/;
    const offenders = strings.filter(([path, text]) => {
      if (ALLOWED.test(path)) return false;
      const letters = text.replace(/[^A-Za-zА-Яа-яЁё]/g, '');
      if (letters.length < 6) return false;
      const latin = (text.match(/[A-Za-z]/g) ?? []).length;
      const cyrillic = (text.match(/[А-Яа-яЁё]/g) ?? []).length;
      // Technical terms (MPPT, boost, float, LiFePO4) are expected inside
      // otherwise-Russian sentences; a string with *no* Cyrillic is a miss.
      return cyrillic === 0 && latin > 5;
    });

    expect(offenders.map(([p, t]) => `${p}: ${t}`)).toEqual([]);
  });

  it('does not accidentally share a string with the English catalogue', () => {
    const enStrings: [string, string][] = [];
    const ruStrings: [string, string][] = [];
    collect(en, '', enStrings);
    collect(ru, '', ruStrings);

    const enByPath = new Map(enStrings);
    const shared = ruStrings.filter(([path, text]) => {
      const original = enByPath.get(path);
      if (original === undefined || original !== text) return false;
      // Identical is fine for units, codes, product names, cell chemistries
      // and short symbols — all of them are spelled the same in both languages.
      if (/^\.scanner\.chemistries\./.test(path)) return false;
      return /[A-Za-z]{6,}/.test(text) && !/^(VoltHelm|Renogy|Victron|LiFePO4)/.test(text);
    });

    expect(shared.map(([p, t]) => `${p}: ${t}`)).toEqual([]);
  });
});

describe('Russian plural forms', () => {
  it('picks one / few / many correctly for devices', () => {
    expect(ru.helm.live(1)).toContain('устройство');
    expect(ru.helm.live(2)).toContain('устройства');
    expect(ru.helm.live(5)).toContain('устройств');
    // the 11–14 exception
    expect(ru.helm.live(11)).toContain('устройств');
    expect(ru.helm.live(21)).toContain('устройство');
    expect(ru.helm.live(22)).toContain('устройства');
    expect(ru.helm.live(111)).toContain('устройств');
  });

  it('agrees the verb with the count of findings', () => {
    expect(ru.helm.healthDiffer(1)).toContain('настройка отличается');
    expect(ru.helm.healthDiffer(3)).toContain('настройки отличаются');
    expect(ru.helm.healthDiffer(7)).toContain('настроек отличаются');
  });

  it('declines the object of the write action', () => {
    expect(ru.health.wizardConfirm(1)).toContain('настройку');
    expect(ru.health.wizardConfirm(2)).toContain('настройки');
    expect(ru.health.wizardConfirm(5)).toContain('настроек');
  });

  it('handles English plurals too', () => {
    expect(en.helm.live(1)).toContain('1 device');
    expect(en.helm.live(2)).toContain('2 devices');
    expect(en.health.wizardConfirm(1)).toBe('Write 1 setting');
    expect(en.health.wizardConfirm(4)).toBe('Write 4 settings');
  });
});

describe('locale-aware formatting', () => {
  const enF = createFormatter(en);
  const ruF = createFormatter(ru);

  it('uses a decimal point in English and a comma in Russian', () => {
    expect(enF.volts(13.314)).toBe('13.31 V');
    expect(ruF.volts(13.314)).toBe('13,31 В');
    expect(enF.cellVolts(3.3268)).toBe('3.327');
    expect(ruF.cellVolts(3.3268)).toBe('3,327');
  });

  it('translates unit symbols', () => {
    expect(enF.watts(152)).toBe('152 W');
    expect(ruF.watts(152)).toBe('152 Вт');
    expect(enF.kwh(912)).toBe('0.91 kWh');
    expect(ruF.kwh(912)).toBe('0,91 кВт·ч');
    expect(ruF.ampsSigned(7.5)).toBe('+7,5 А');
    expect(ruF.celsius(21.4)).toBe('21,4 °C');
  });

  it('formats a setting with its own precision and unit', () => {
    expect(enF.setting('cell_ovp', 3.65)).toBe('3.650 V');
    expect(ruF.setting('cell_ovp', 3.65)).toBe('3,650 В');
    // dimensionless code — no unit suffix, no trailing space
    expect(ruF.setting('batt_type', 5)).toBe('5');
  });

  it('never leaves a stray separator in a localised number', () => {
    expect(localizeNumber('1.5', ',')).toBe('1,5');
    expect(localizeNumber('1.5', '.')).toBe('1.5');
    expect(localizeNumber('-0.05', ',')).toBe('-0,05');
  });

  it('describes runtime in the active language', () => {
    expect(enF.runtime(245, 13.3, 51)).toBe('est. 3 days left');
    expect(ruF.runtime(245, 13.3, 51)).toBe('хватит на 3 дня');
    expect(ruF.runtime(50, 13.3, 40)).toBe('хватит на 17 ч');
    expect(ruF.runtime(245, 13.3, 0)).toBe('потребления нет');
  });
});

describe('locale detection', () => {
  it('resolves an explicit preference verbatim', () => {
    expect(resolveLocale('ru')).toBe('ru');
    expect(resolveLocale('en')).toBe('en');
  });

  it('falls back to a language we ship', () => {
    // jsdom reports en-US, which is shippable; the contract is that whatever
    // comes back is always one of LOCALES.
    expect(LOCALES).toContain(detectLocale());
  });
});
