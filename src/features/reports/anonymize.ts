// Name headings may include Markdown, and the patronymic may precede the surname.
const nameWord = '[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)*';
const patronymic = '[А-ЯЁ][а-яё]*(?:ович|евич|ич|овна|евна|ична|инична|ьевна|ьич)';
const surname = '[А-ЯЁ][а-яё]*(?:ов|ев|ёв|ин|ын|ова|ева|ёва|ина|ына|ский|ская|цкий|цкая|енко|ко|ук|юк|чук|ян|дзе|швили)';
const initials = '[А-ЯЁ]\\.[ \\t]*[А-ЯЁ]\\.';
const nameHeading = new RegExp(
  '^[ \\t]*(?:#{1,6}[ \\t]+)?(?:\\*{1,2})?(?:' +
  [
    nameWord + '[ \\t]+' + nameWord + '[ \\t]+' + patronymic,
    nameWord + '[ \\t]+' + patronymic + '[ \\t]+' + nameWord,
    nameWord + '[ \\t]+' + nameWord + '[ \\t]+' + nameWord + '[ \\t]+(?:оглы|кызы)',
    nameWord + '[ \\t]+' + initials,
    initials + '[ \\t]*' + nameWord,
  ].join('|') +
  ')(?:\\*{1,2})?(?=[ \\t]*(?:$|\\r|[|—–]|,))',
  'gmu',
);

const shortNameHeading = new RegExp(
  '^[ \\t]*(?:#{1,6}[ \\t]+)?(?:\\*{1,2})?(?:' +
  nameWord + '[ \\t]+' + surname + '|' + surname + '[ \\t]+' + nameWord +
  ')(?:\\*{1,2})?(?=[ \\t]*(?:$|\\r|[|—–]|,))',
  'u',
);

const labelledName = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*{1,2})?(?:ф[.\t ]*и[.\t ]*о\.?|(?:полное[ \t]+)?имя(?:[ \t]+и[ \t]+фамилия)?|фамилия|отчество|кандидат|контактное[ \t]+лицо|full name|name|contact person)(?:\*{1,2})?[ \t]*(?::|[—–-])[^\r\n]+/gimu;

const personalData = [
  labelledName,
  nameHeading,
  /^[ \t]*(?:Ф\.?\s*И\.?\s*О\.?|(?:полное\s+)?имя|фамилия|кандидат|контактное лицо|контакт|адрес(?: проживания)?|дата рождения|паспорт|СНИЛС|ИНН|full name|name|address|date of birth|contact person)[ \t]*:[^\r\n]+/gimu,
  /[\p{L}\d.!#$%&'*+/=?^_{|}~-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/giu,
  /(?<![\p{L}\d])(?:\+7|8)[ \t.-]*(?:\(\d{3}\)|\d{3})[ \t.-]*\d{3}[ \t.-]*\d{2}[ \t.-]*\d{2}(?!\d)/gu,
  /^[ \t]*(?:телефон|тел\.?|мобильный|phone|mobile|telegram|whatsapp)[ \t]*:[ \t]*[^\r\n]+/gimu,
  /(?:https?:\/\/)?(?:t\.me|wa\.me|(?:www\.)?linkedin\.com\/in|vk\.com)\/[^\s<>,;]+/giu,
  /(?<![\p{L}\d@])@[a-z\d_]{5,32}\b/gi,
];

export function anonymizeText(text: string): string {
  const redacted = personalData.reduce((result, pattern) => result.replace(pattern, '«Удалено»'), text);
  const lines = redacted.split('\n');

  // Two-word names are more ambiguous, so check only the document header.
  for (let i = 0; i < Math.min(lines.length, 3); i++) {
    lines[i] = lines[i].replace(shortNameHeading, '«Удалено»');
  }
  return lines.join('\n');
}
