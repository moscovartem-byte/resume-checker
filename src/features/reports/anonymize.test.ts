import { describe, expect, it } from 'vitest';
import { anonymizeText } from './anonymize';

describe('anonymizeText — ФИО в заголовке', () => {
  it('удаляет ФИО целой строкой и сохраняет описание должности', () => {
    const role = 'Менеджер продукта / Product Manager\nЭлектронная коммерция • Повторные продажи • Личный кабинет';
    expect(anonymizeText('СОКОЛОВ МАКСИМ ИЛЬИЧ\n' + role)).toBe(role);
  });

  it('распознаёт смешанный регистр, обратный порядок и разметку', () => {
    expect(anonymizeText('**СОКОЛОВ Максим Ильич** — Аналитик')).toBe('Аналитик');
    expect(anonymizeText('Контакты\r\nАННА СЕРГЕЕВНА ПЕТРОВА\r\nSQL')).toBe('Контакты\r\nSQL');
  });

  it('сохраняет названия разделов и обычный текст', () => {
    const text = 'КОНТАКТЫ И ЛИЧНЫЕ ДАННЫЕ\nОПЫТ РАБОТЫ\nРазработка личного кабинета';
    expect(anonymizeText(text)).toBe(text);
  });
});
