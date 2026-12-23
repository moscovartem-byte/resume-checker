// Name headings may include Markdown, and the patronymic may precede the surname.
const nameWord = '[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)*';
const patronymic = '[А-ЯЁ][а-яё]*(?:ович|евич|ич|овна|евна|ична|инична|ьевна|ьич)';
const fullNameWord = `(?:${nameWord}|${nameWord.toUpperCase()})`;
const fullPatronymic = `(?:${patronymic}|${patronymic.toUpperCase()})`;
const surname = '[А-ЯЁ][а-яё]*(?:ов|ев|ёв|ин|ын|ова|ева|ёва|ина|ына|ский|ская|цкий|цкая|енко|ко|ук|юк|чук|ян|дзе|швили)';
const initials = '[А-ЯЁ]\\.[ \\t]*[А-ЯЁ]\\.';
const nameHeading = new RegExp(
  '^[ \\t]*(?:#{1,6}[ \\t]+)?(?:\\*{1,2})?(?:' +
  [
    fullNameWord + '[ \\t]+' + fullNameWord + '[ \\t]+' + fullPatronymic,
    fullNameWord + '[ \\t]+' + fullPatronymic + '[ \\t]+' + fullNameWord,
    fullNameWord + '[ \\t]+' + fullNameWord + '[ \\t]+' + fullNameWord + '[ \\t]+(?:оглы|кызы|ОГЛЫ|КЫЗЫ)',
    fullNameWord + '[ \\t]+' + initials,
    initials + '[ \\t]*' + fullNameWord,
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

// Match profile fields at field boundaries, keeping adjacent skills and job details.
const locationField = /^(?:город(?:\s+(?:проживания|регистрации|пребывания|нахождения|работы))?|место\s+(?:жительства|проживания|регистрации)|адрес\s+проживания|проживание|проживаю|проживает|живу|живёт|живет|местоположение|местонахождение|локация|район\s+проживания|(?:ближайш(?:ее|ая)\s+)?(?:станция\s+метро|метро|ст\.?\s*м\.)|гражданство|гражданин|гражданка|подданство|city(?:\s+of\s+residence)?|location|based\s+in|(?:nearest\s+)?(?:metro|subway)(?:\s+station)?|citizenship|nationality)(?=$|[\s:：=,–—-])/iu;
const abbreviatedLocation = /^(?:г\.|м\.|ст\.\s*м\.|гр-во|гражд\.|📍|🚇)\s*[:=–—-]?\s*["«“]?\p{L}/iu;
const commonCity = /^(?:москва|мск|санкт[- ]петербург|спб|петербург|новосибирск|екатеринбург|казань|нижний новгород|краснодар|ростов-на-дону|moscow|saint petersburg)(?=$|\s*[,(/])/iu;
const fieldSeparator = /([ \t]*[|;•·][ \t]*|,[ \t]*(?=(?:город|метро|гражданство|г\.|м\.|станция метро|ближайшее метро|проживаю|живу|гражданин|гражданка)(?!\p{L})))/iu;
const standaloneLabel = /^(?:город(?: проживания)?|(?:ближайшее )?метро|(?:ближайшая )?станция метро|гражданство|city|citizenship|location)\s*[:：=]$/iu;

function stripLocationFields(line: string): string {
  const parts = line.split(fieldSeparator);
  let result = '';
  let removed = false;
  for (let i = 0; i < parts.length; i += 2) {
    const field = parts[i].replace(/^[\s#*–—-]+/u, '').replace(/\*{1,2}/gu, '').trim();
    if (locationField.test(field) || abbreviatedLocation.test(field) || commonCity.test(field)) {
      removed = true;
      continue;
    }
    if (parts[i].trim()) result += (result ? parts[i - 1] : '') + parts[i];
  }
  return removed ? result : line;
}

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

const emptyContactLabel = /^[ \t]*(?:e-?mail|почта|электронная почта|телефон|тел\.?|мобильный|phone|telegram|whatsapp)[ \t]*:?[ \t]*$/iu;

export function anonymizeText(text: string): string {
  const lines: string[] = [];
  let headerLines = 0;
  let awaitingLocation = false;
  for (const rawLine of text.split(/(?<=\n)/u)) {
    const original = rawLine.replace(/\r?\n$/u, '');
    if (awaitingLocation && original.trim()) {
      awaitingLocation = false;
      const section = /^(?:опыт(?: работы)?|образование|навыки|ключевые навыки|о себе|контакты|обязанности|требования|условия|проекты|портфолио|SQL|Python)$/iu;
      if (!section.test(original.trim()) && /^[\p{L}][\p{L} .,’()«»-]{0,80}$/u.test(original.trim())) continue;
    }
    awaitingLocation = standaloneLabel.test(original.replace(/\*/gu, '').trim());
    let clean = personalData.reduce((result, pattern) => result.replace(pattern, ''), original);
    if (headerLines < 3) clean = clean.replace(shortNameHeading, '');
    clean = stripLocationFields(clean);
    if (clean !== original) {
      clean = clean.trimEnd();
      if (!/^[ \t]*[|—–,]/u.test(original)) clean = clean.replace(/^[ \t]*[|—–,][ \t]*/u, '');
      if (!clean.trim() || emptyContactLabel.test(clean)) continue;
    }
    if (clean.trim()) headerLines++;
    lines.push(clean + rawLine.slice(original.length));
  }

  return lines.join('').replace(/\r?\n$/u, ending => text.endsWith('\n') ? ending : '');
}
