const personalData = [
  /^[ \t]*(?:Ф\.?\s*И\.?\s*О\.?|(?:полное\s+)?имя|фамилия|кандидат|контактное лицо|контакт|адрес(?: проживания)?|дата рождения|паспорт|СНИЛС|ИНН|full name|name|address|date of birth|contact person)[ \t]*:[^\r\n]+/gimu,
  /[\p{L}\d.!#$%&'*+/=?^_{|}~-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/giu,
  /(?<![\p{L}\d])(?:\+7|8)[ \t.-]*(?:\(\d{3}\)|\d{3})[ \t.-]*\d{3}[ \t.-]*\d{2}[ \t.-]*\d{2}(?!\d)/gu,
  /^[ \t]*(?:телефон|тел\.?|мобильный|phone|mobile|telegram|whatsapp)[ \t]*:[ \t]*[^\r\n]+/gimu,
  /(?:https?:\/\/)?(?:t\.me|wa\.me|(?:www\.)?linkedin\.com\/in|vk\.com)\/[^\s<>,;]+/giu,
  /(?<![\p{L}\d@])@[a-z\d_]{5,32}\b/gi,
  /^[ \t]*[А-ЯЁ][а-яё-]+[ \t]+[А-ЯЁ][а-яё-]+[ \t]+[А-ЯЁ][а-яё-]*(?:ович|евич|овна|евна|ична)[ \t]*\r?$/gmu,
];

export function anonymizeText(text: string): string {
  return personalData.reduce((result, pattern) => result.replace(pattern, '«Удалено»'), text);
}
