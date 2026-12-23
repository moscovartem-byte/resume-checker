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

describe('anonymizeText — город, метро и гражданство', () => {
  it('удаляет строки с личными данными без заглушек', () => {
    const input = [
      'Город проживания: Москва, район Аэропорт',
      'Ближайшее метро: Аэропорт',
      'Портфолио: https://example.com/product',
      'Гражданство: Российская Федерация',
    ].join('\n');
    expect(anonymizeText(input)).toBe('Портфолио: https://example.com/product');
  });

  it('распознаёт варианты оформления полей', () => {
    for (const field of [
      'ГоРоД — Тула', 'г.Уфа', 'Проживаю в Перми', 'Москва, м. Аэропорт',
      '• **Ближайшая станция метро:** Парк культуры', 'м. «Курская»',
      'ст. м. Беговая', 'МЕТРО=ВДНХ', 'гражданин РФ', 'ГР-ВО РФ',
      'ГРАЖДАНСТВО РФ', 'City: London', 'Citizenship: UK', 'Nearest metro: Oxford Circus',
    ]) {
      expect(anonymizeText(field + '\r\nSQL')).toBe('SQL');
    }
  });

  it('сохраняет соседние поля и профессиональную лексику', () => {
    expect(anonymizeText('Аналитик | г. Омск | метро: Парк | SQL')).toBe('Аналитик | SQL');
    expect(anonymizeText('Аналитик, гражданство РФ')).toBe('Аналитик');
    expect(anonymizeText('Город:\nТомск\nМетро:\nПарк культуры\nГражданство:\nРФ\nОпыт: 2 года')).toBe('Опыт: 2 года');
    expect(anonymizeText('Город:\nОпыт работы\nАналитик')).toBe('Опыт работы\nАналитик');
    const text = 'Метрология и контроль качества\nРазработка для городских сервисов\nРабота по Москве';
    expect(anonymizeText(text)).toBe(text);
  });
});
