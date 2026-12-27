// Only recorded relations establish a connection. Names and patronymics are never evidence.
// Terminology is documented in kinship-terms.json and research/kinship-sources.md.
export function normalizeText(value = '') {
  return String(value).normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

const directions = {
  parent: ['child', 'parent'], partner: ['partner', 'partner'], sibling: ['sibling', 'sibling'],
  'step-parent': ['step-child', 'step-parent'], 'adoptive-parent': ['adoptive-child', 'adoptive-parent'],
  godparent: ['godchild', 'godparent'], spiritual: ['spiritual', 'spiritual']
};
const inverseRole = Object.fromEntries(Object.values(directions).flatMap(([a, b]) => [[a, b], [b, a]]));
const knownMaps = {
  parent: ['children', 'parents'], partner: ['partners', 'partners'], sibling: ['siblings', 'siblings'],
  'step-parent': ['stepChildren', 'stepParents'], 'adoptive-parent': ['adoptiveChildren', 'adoptiveParents'],
  godparent: ['godchildren', 'godparents'], spiritual: ['spiritualLinks', 'spiritualLinks']
};

export function buildFamilyIndex(data) {
  const people = new Map(data.persons.map(person => [person.id, person]));
  const maps = Object.fromEntries([...new Set(Object.values(knownMaps).flat()), 'adjacency'].map(key => [key, new Map()]));
  for (const id of people.keys()) for (const map of Object.values(maps)) map.set(id, []);
  const add = (map, a, b) => { if (!map.get(a).includes(b)) map.get(a).push(b); };
  const relationByPair = new Map();
  for (const relation of data.relations) {
    const { from, to, type } = relation;
    if (!people.has(from) || !people.has(to) || from === to || !directions[type]) continue;
    const uncertain = relation.status === 'uncertain';
    const [outward, inward] = directions[type];
    if (!uncertain) {
      add(maps[knownMaps[type][0]], from, to);
      add(maps[knownMaps[type][1]], to, from);
    }
    // "via" is the destination person's role relative to the preceding node.
    maps.adjacency.get(from).push({ id: to, via: outward, uncertain, relation });
    maps.adjacency.get(to).push({ id: from, via: inward, uncertain, relation });
    relationByPair.set(from + '|' + to, relation);
    if (outward === inward) relationByPair.set(to + '|' + from, relation);
  }
  for (const [key, map] of Object.entries(maps)) for (const list of map.values()) {
    list.sort(key === 'adjacency'
      ? (a, b) => a.id.localeCompare(b.id) || Number(a.uncertain) - Number(b.uncertain) || a.via.localeCompare(b.via)
      : (a, b) => a.localeCompare(b));
  }
  const searchIndex = new Map();
  for (const person of people.values()) {
    const aliases = Array.isArray(person.aliases) ? person.aliases : [];
    const birth = person.birthDate || '';
    const reverseDate = /^\d{4}-\d{2}-\d{2}$/.test(birth) ? birth.split('-').reverse().join('.') : birth;
    searchIndex.set(person.id, normalizeText([person.name, ...aliases, birth, reverseDate,
      person.deathDate, person.birthPlace, person.residence, person.documentPlace].filter(Boolean).join(' ')));
  }
  return { people, ...maps, relationByPair, searchIndex, relations: data.relations, data };
}

export function searchPeople(index, query = '') {
  const normalized = normalizeText(query), tokens = normalized.split(' ').filter(Boolean);
  const matches = [...index.people.values()].filter(person => tokens.every(token => index.searchIndex.get(person.id).includes(token)));
  const score = person => {
    const name = normalizeText(person.name), aliases = (person.aliases || []).map(normalizeText);
    if (name === normalized) return 1000;
    if (aliases.includes(normalized)) return 950;
    let value = name.startsWith(normalized) ? 100 : 0;
    value += tokens.filter(token => name.split(' ').some(word => word.startsWith(token))).length * 20;
    value += tokens.filter(token => name.includes(token)).length * 10;
    return value;
  };
  return matches.sort((a, b) => (normalized ? score(b) - score(a) : 0)
    || a.name.localeCompare(b.name, 'ru') || (a.birthDate || '').localeCompare(b.birthDate || '') || a.id.localeCompare(b.id));
}

const gendered = (gender, male, female, unknown = male + ' / ' + female.toLocaleLowerCase('ru')) =>
  gender === 'm' ? male : gender === 'f' ? female : unknown;
const capitalize = text => text ? text[0].toLocaleUpperCase('ru') + text.slice(1) : text;
const nameOf = (index, id) => index.people.get(id)?.name || 'Человек без имени';
const genderOf = (index, id) => index.people.get(id)?.gender || 'u';
const generations = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'поколение'
  : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'поколения' : 'поколений');

// Юродность is not a legal degree of kinship. Above twenty the numeral is kept as a numeral.
const cousinStems = {
  2: 'двоюродн', 3: 'троюродн', 4: 'четвероюродн', 5: 'пятиюродн', 6: 'шестиюродн',
  7: 'семиюродн', 8: 'восьмиюродн', 9: 'девятиюродн', 10: 'десятиюродн',
  11: 'одиннадцатиюродн', 12: 'двенадцатиюродн', 13: 'тринадцатиюродн',
  14: 'четырнадцатиюродн', 15: 'пятнадцатиюродн', 16: 'шестнадцатиюродн',
  17: 'семнадцатиюродн', 18: 'восемнадцатиюродн', 19: 'девятнадцатиюродн', 20: 'двадцатиюродн'
};
function adjective(stem, gender, grammaticalCase = 'nominative') {
  return stem + (grammaticalCase === 'genitive' ? gender === 'f' ? 'ой' : 'ого' : gender === 'f' ? 'ая' : 'ый');
}
function cousinAdjective(degree, gender, grammaticalCase) {
  return degree <= 1 ? '' : adjective(cousinStems[degree] || degree + '-юродн', gender, grammaticalCase);
}
const nounForms = {
  parent: { m: ['отец', 'отца'], f: ['мать', 'матери'], u: ['родитель', 'родителя'] },
  child: { m: ['сын', 'сына'], f: ['дочь', 'дочери'], u: ['ребёнок', 'ребёнка'] },
  grandparent: { m: ['дедушка', 'дедушки'], f: ['бабушка', 'бабушки'], u: ['предок', 'предка'] },
  grandchild: { m: ['внук', 'внука'], f: ['внучка', 'внучки'], u: ['потомок', 'потомка'] },
  sibling: { m: ['брат', 'брата'], f: ['сестра', 'сестры'], u: ['брат или сестра', 'брата или сестры'] },
  uncle: { m: ['дядя', 'дяди'], f: ['тётя', 'тёти'], u: ['дядя или тётя', 'дяди или тёти'] },
  nephew: { m: ['племянник', 'племянника'], f: ['племянница', 'племянницы'], u: ['племянник или племянница', 'племянника или племянницы'] }
};
function noun(kind, gender, grammaticalCase = 'nominative') {
  return (nounForms[kind][gender] || nounForms[kind].u)[grammaticalCase === 'genitive' ? 1 : 0];
}
function termFor(a, b) {
  if (b === 0) return { family: 'ancestor', depth: a, degree: 1, direct: true };
  if (a === 0) return { family: 'descendant', depth: b, degree: 1, direct: true };
  if (a === b) return { family: 'sibling', degree: a };
  if (a === b + 1) return { family: 'uncle', degree: b };
  if (b === a + 1) return { family: 'nephew', degree: a };
  return a > b ? { family: 'ancestor', depth: a - b, degree: b + 1, direct: false }
    : { family: 'descendant', depth: b - a, degree: a + 1, direct: false };
}
function termText(term, gender, grammaticalCase = 'nominative') {
  if (gender === 'u' && !['ancestor', 'descendant'].includes(term.family)) {
    return termText(term, 'm', grammaticalCase) + ' или ' + termText(term, 'f', grammaticalCase);
  }
  let body;
  if (term.family === 'ancestor' || term.family === 'descendant') {
    const up = term.family === 'ancestor';
    if (term.depth === 1) body = noun(up ? 'parent' : 'child', gender, grammaticalCase);
    else if (gender === 'u') {
      body = (term.direct ? up ? 'предок' : 'потомок' : 'родственник') +
        (grammaticalCase === 'genitive' ? 'а' : '') + ' на ' + generations(term.depth) + ' ' + (up ? 'выше' : 'ниже');
    } else body = 'пра'.repeat(term.depth - 2) + noun(up ? 'grandparent' : 'grandchild', gender, grammaticalCase);
  } else body = noun(term.family, gender, grammaticalCase);
  let prefix = cousinAdjective(term.degree, gender, grammaticalCase);
  if (term.siblingKind === 'maternal-half') prefix = adjective('единоутробн', gender, grammaticalCase);
  else if (term.siblingKind === 'paternal-half') prefix = adjective('единокровн', gender, grammaticalCase);
  else if (term.siblingKind === 'half') prefix = adjective('неполнородн', gender, grammaticalCase);
  return [prefix, body].filter(Boolean).join(' ');
}
function possessiveTerm(term, gender) {
  if (gender === 'u') return 'вашего родственника (' + termText(term, gender) + ')';
  return (gender === 'f' ? 'вашей ' : 'вашего ') + termText(term, gender, 'genitive');
}

function ancestors(index, personId) {
  const found = new Map([[personId, { depth: 0, path: [personId] }]]), queue = [personId];
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head], current = found.get(id);
    for (const parent of index.parents.get(id) || []) {
      if (found.has(parent)) continue;
      found.set(parent, { depth: current.depth + 1, path: [...current.path, parent] });
      queue.push(parent);
    }
  }
  return found;
}
function recordedStep(index, fromId, toId, via) {
  const edge = index.adjacency.get(fromId)?.find(item => item.id === toId && item.via === via && !item.uncertain);
  return { id: toId, via, ...(edge ? { uncertain: false, relation: edge.relation } : {}) };
}
function pathFromIds(index, ids, roles) {
  return ids.map((id, i) => i === 0 ? { id, via: null } : recordedStep(index, ids[i - 1], id, roles[i - 1]));
}
function siblingDetails(index, fromId, toId) {
  const ap = index.parents.get(fromId) || [], bp = index.parents.get(toId) || [];
  const shared = ap.filter(id => bp.includes(id));
  if (shared.length >= 2) return { kind: 'full', note: 'В древе установлены оба общих родителя.' };
  if (shared.length === 1 && ap.length === 2 && bp.length === 2) {
    const gender = genderOf(index, shared[0]);
    return gender === 'f' ? { kind: 'maternal-half', note: 'Общая мать, а отцы в семейных записях разные.' }
      : gender === 'm' ? { kind: 'paternal-half', note: 'Общий отец, а матери в семейных записях разные.' }
      : { kind: 'half', note: 'Установлен один общий родитель; другие родители указаны разными людьми.' };
  }
  return { kind: 'unspecified', note: shared.length
    ? 'В источниках установлен один общий родитель. Сведения о втором родителе есть не для обоих людей; полнородность не определена.'
    : 'Родство брата и сестры указано прямо. Общий родитель и полнородность пока не установлены.' };
}

function literalBloodExplanation(index, toId, a, b) {
  const targetName = nameOf(index, toId), gender = genderOf(index, toId);
  if (b.depth === 0) {
    if (a.depth === 1) return targetName + ' — ваш родитель по рождению.';
    const anchor = a.path[a.depth - 1];
    return targetName + ' — ' + noun('parent', gender) + ' ' +
      possessiveTerm({ family: 'ancestor', depth: a.depth - 1, degree: 1, direct: true }, genderOf(index, anchor)) + '.';
  }
  if (a.depth === 0) {
    if (b.depth === 1) return targetName + ' — ваш ребёнок по рождению.';
    const anchor = b.path[1];
    return targetName + ' — ' + noun('child', gender) + ' ' +
      possessiveTerm({ family: 'descendant', depth: b.depth - 1, degree: 1, direct: true }, genderOf(index, anchor)) + '.';
  }
  if (a.depth === b.depth) return a.depth === 1 ? '' :
    targetName + ' относится к тому же поколению в этой родственной линии.';
  if (a.depth > b.depth) {
    const gap = a.depth - b.depth, anchor = a.path[gap];
    return targetName + ' — ' + termText({ family: 'sibling', degree: b.depth }, gender) + ' ' +
      possessiveTerm({ family: 'ancestor', depth: gap, degree: 1, direct: true }, genderOf(index, anchor)) + '.';
  }
  const gap = b.depth - a.depth, anchor = b.path[gap];
  return targetName + ' — ' + termText({ family: 'descendant', depth: gap, degree: 1, direct: true }, gender) + ' ' +
    possessiveTerm({ family: 'sibling', degree: a.depth }, genderOf(index, anchor)) + '.';
}
function collateralNote(term) {
  return term.family === 'descendant' && !term.direct && term.depth >= 2
    ? 'Названия дальних внуков различаются в словарях. Здесь используется симметрия «двоюродный дедушка — двоюродный внук»; точная связь раскрыта в объяснении.'
    : '';
}
function resultForCommonAncestor(index, fromId, toId, chosen, common) {
  const { id, a, b } = chosen, term = termFor(a.depth, b.depth);
  const sameGenerationAncestors = common.filter(item => item.a.depth === a.depth && item.b.depth === b.depth).map(item => item.id);
  const commonAncestorIds = a.depth === 0 || b.depth === 0 ? [id] : sameGenerationAncestors;
  const notes = [];
  if (term.family === 'sibling' && term.degree === 1) {
    const details = siblingDetails(index, fromId, toId);
    term.siblingKind = details.kind;
    notes.push(details.note);
  }
  notes.push(collateralNote(term));
  if (common.some(item => item.id !== id && item.a.depth + item.b.depth === a.depth + b.depth &&
    (item.a.depth !== a.depth || item.b.depth !== b.depth))) {
    notes.push('В древе есть несколько ближайших родственных линий. Показана одна из них.');
  }
  const ids = [...a.path, ...b.path.slice(0, -1).reverse()];
  const path = pathFromIds(index, ids, [...Array(a.depth).fill('parent'), ...Array(b.depth).fill('child')]);
  let explanation = literalBloodExplanation(index, toId, a, b);
  if (b.depth === 0) explanation += ' Прямая линия предков: ' + generations(a.depth) + ' от вас.';
  else if (a.depth === 0) explanation += ' Прямая линия потомков: ' + generations(b.depth) + ' от вас.';
  else {
    const plural = commonAncestorIds.length > 1;
    explanation += (explanation ? ' ' : '') + (plural ? 'Ближайшие общие предки' : 'Ближайший общий предок') +
      ' в этой линии: ' + commonAncestorIds.map(ancestor => nameOf(index, ancestor)).join('; ') + '. ' +
      'От вас до ' + (plural ? 'них' : 'него') + ' — ' + generations(a.depth) +
      ', от выбранного человека — ' + generations(b.depth) + '.';
  }
  return { label: capitalize(termText(term, genderOf(index, toId))), path, kind: 'blood', category: 'blood',
    explanation, note: notes.filter(Boolean).join(' '), commonAncestorId: id, commonAncestorIds,
    distances: { from: a.depth, to: b.depth }, generationGap: a.depth - b.depth,
    cousinDegree: term.direct ? null : term.degree, siblingKind: term.siblingKind || null, term };
}
function resultForSiblingBridge(index, fromId, toId, bridge) {
  const { left, right, a, b } = bridge;
  const virtualA = { depth: a.depth + 1, path: a.path }, virtualB = { depth: b.depth + 1, path: b.path };
  const term = termFor(virtualA.depth, virtualB.depth);
  const ids = [...a.path, ...b.path.slice().reverse()];
  const path = pathFromIds(index, ids, [...Array(a.depth).fill('parent'), 'sibling', ...Array(b.depth).fill('child')]);
  const pair = genderOf(index, left) === 'm' && genderOf(index, right) === 'm' ? 'братья'
    : genderOf(index, left) === 'f' && genderOf(index, right) === 'f' ? 'сёстры' : 'брат и сестра';
  const knownPair = genderOf(index, left) === 'u' || genderOf(index, right) === 'u' ? 'брат или сестра друг другу' : pair;
  let explanation = literalBloodExplanation(index, toId, virtualA, virtualB);
  explanation += (explanation ? ' ' : '') + 'В семейных сведениях ' + nameOf(index, left) + ' и ' + nameOf(index, right) +
    ' указаны как ' + knownPair + '.';
  if (a.depth || b.depth) {
    explanation += ' ' + (a.depth ? 'От вас до этой пары — ' + generations(a.depth) : 'Вы входите в эту пару') +
      '; ' + (b.depth ? 'от выбранного человека до неё — ' + generations(b.depth) : 'выбранный человек входит в эту пару') + '.';
  }
  return { label: capitalize(termText(term, genderOf(index, toId))), path, kind: 'blood', category: 'blood',
    explanation, note: ['Общий родитель этой пары пока не установлен. Полнородность не определена; родители не добавляются по предположению.',
      collateralNote(term)].filter(Boolean).join(' '), commonAncestorId: null, commonAncestorIds: [],
    distances: null, generationGap: a.depth - b.depth, cousinDegree: term.degree,
    siblingKind: term.family === 'sibling' && term.degree === 1 ? 'unspecified' : null,
    siblingBridge: { fromId: left, toId: right, fromDistance: a.depth, toDistance: b.depth }, term };
}
function bloodRelationship(index, fromId, toId) {
  const fromAncestors = ancestors(index, fromId), toAncestors = ancestors(index, toId);
  const common = [...fromAncestors.entries()].filter(([id]) => toAncestors.has(id))
    .map(([id, a]) => ({ id, a, b: toAncestors.get(id) }))
    .sort((x, y) => x.a.depth + x.b.depth - y.a.depth - y.b.depth
      || Math.max(x.a.depth, x.b.depth) - Math.max(y.a.depth, y.b.depth) || x.id.localeCompare(y.id));
  // Direct ancestry keeps priority even when another, shorter cousin line exists.
  const direct = common.find(item => item.id === toId || item.id === fromId);
  if (direct) return resultForCommonAncestor(index, fromId, toId, direct, common);
  const bridges = [];
  for (const [left, a] of fromAncestors) for (const right of index.siblings.get(left) || []) {
    const b = toAncestors.get(right);
    if (b) bridges.push({ left, right, a, b, key: [left, right].sort().join('|') });
  }
  bridges.sort((x, y) => x.a.depth + x.b.depth - y.a.depth - y.b.depth
    || Math.max(x.a.depth, x.b.depth) - Math.max(y.a.depth, y.b.depth) || x.key.localeCompare(y.key));
  const bridge = bridges[0], nearest = common[0];
  // One explicit sibling link implies a shared parent, without inventing a parent record.
  // Two sibling links cannot be composed: a person's half siblings may be unrelated.
  if (bridge && (!nearest || bridge.a.depth + bridge.b.depth + 2 < nearest.a.depth + nearest.b.depth)) {
    return resultForSiblingBridge(index, fromId, toId, bridge);
  }
  return nearest ? resultForCommonAncestor(index, fromId, toId, nearest, common) : null;
}

function reversePath(path) {
  const reversed = [{ id: path[path.length - 1].id, via: null }];
  for (let i = path.length - 1; i > 0; i--) {
    reversed.push({ ...path[i], id: path[i - 1].id, via: inverseRole[path[i].via] });
  }
  return reversed;
}
function shortestPath(index, fromId, toId, allowUncertain = false) {
  // Canonical direction makes even equal-length paths reversible.
  if (fromId.localeCompare(toId) > 0) {
    const path = shortestPath(index, toId, fromId, allowUncertain);
    return path ? reversePath(path) : null;
  }
  const queue = [fromId], previous = new Map([[fromId, null]]);
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    if (id === toId) break;
    for (const edge of index.adjacency.get(id) || []) {
      if ((!allowUncertain && edge.uncertain) || previous.has(edge.id)) continue;
      previous.set(edge.id, { from: id, ...edge });
      queue.push(edge.id);
    }
  }
  if (!previous.has(toId)) return null;
  const path = [];
  for (let id = toId; id !== fromId;) {
    const edge = previous.get(id);
    path.push({ id, via: edge.via, uncertain: edge.uncertain, relation: edge.relation });
    id = edge.from;
  }
  return [{ id: fromId, via: null }, ...path.reverse()];
}
function compactSiblingSteps(path) {
  const compact = [path[0]];
  for (let i = 1; i < path.length; i++) {
    if (path[i].via === 'parent' && path[i + 1]?.via === 'child') {
      compact.push({ ...path[i + 1], via: 'sibling' });
      i++;
    } else compact.push(path[i]);
  }
  return compact;
}
function stepLabel(index, step) {
  const g = genderOf(index, step.id);
  return {
    parent: noun('parent', g), child: noun('child', g), sibling: noun('sibling', g),
    partner: gendered(g, 'супруг / партнёр', 'супруга / партнёр', 'супруг или партнёр'),
    'adoptive-parent': gendered(g, 'приёмный отец', 'приёмная мать', 'приёмный родитель'),
    'adoptive-child': gendered(g, 'приёмный сын', 'приёмная дочь', 'приёмный ребёнок'),
    'step-parent': gendered(g, 'отчим', 'мачеха', 'отчим или мачеха'),
    'step-child': gendered(g, 'пасынок', 'падчерица', 'пасынок или падчерица'),
    godparent: gendered(g, 'крёстный отец', 'крёстная мать', 'крёстный родитель'),
    godchild: gendered(g, 'крестник', 'крестница', 'крестник или крестница'),
    spiritual: 'записанная духовная связь'
  }[step.via] || 'семейная связь';
}
function pathExplanation(index, path) {
  return 'Цепочка семейных сведений: ' + path.map((step, i) =>
    (i ? stepLabel(index, step) + ': ' : '') + nameOf(index, step.id)).join(' → ') + '.';
}
function unionContext(path) {
  const unions = path.filter(step => step.relation?.type === 'partner').map(step => step.relation);
  const cohabitation = unions.some(relation => relation.relationshipStatus === 'cohabitation');
  const former = unions.some(relation => ['former', 'divorced'].includes(relation.relationshipStatus));
  let note = '';
  if (unions.some(relation => relation.relationshipStatus === 'divorced')) note = 'В источнике для этой цепочки отмечен развод.';
  else if (former) note = 'Один из семейных союзов в этой цепочке отмечен как прежний.';
  else if (cohabitation) note = 'В источнике указано совместное проживание; название официального брака не предполагается.';
  else if (unions.length) note = 'Название дано по семейному союзу, записанному в древе; его нынешний статус может быть не указан.';
  return { unions, cohabitation, former, note };
}
function spouseGenitive(gender, cohabitation = false) {
  return cohabitation ? gendered(gender, 'партнёра', 'партнёрши', 'партнёра')
    : gendered(gender, 'мужа', 'жены', 'супруга или партнёра');
}
function spouseNominative(gender, cohabitation = false) {
  return cohabitation ? gendered(gender, 'партнёр', 'партнёрша', 'партнёр')
    : gendered(gender, 'муж', 'жена', 'супруг или партнёр');
}
function possessiveNoun(kind, gender) {
  return (gender === 'f' ? 'вашей ' : 'вашего ') + noun(kind, gender, 'genitive');
}
function ordinaryFamilyRelationship(index, fromId, toId, path) {
  const compact = compactSiblingSteps(path), roles = compact.slice(1).map(step => step.via);
  const pattern = roles.join(','), targetGender = genderOf(index, toId);
  const g = position => genderOf(index, compact[position]?.id);
  const union = unionContext(path), formal = !union.cohabitation;
  let label = union.unions.length ? 'Связь через семейные союзы' : 'Связь через семью';
  let definition = '', category = union.unions.length ? 'affinity' : 'family', note = union.note;
  if (pattern === 'partner') {
    label = union.former ? gendered(targetGender, 'Бывший супруг', 'Бывшая супруга', 'Бывший супруг или партнёр')
      : union.cohabitation ? gendered(targetGender, 'Партнёр', 'Партнёрша', 'Партнёр')
      : gendered(targetGender, 'Супруг / партнёр', 'Супруга / партнёр', 'Супруг или партнёр');
    definition = 'Между вами и этим человеком прямо записан семейный союз.';
  } else if (pattern === 'partner,parent') {
    definition = capitalize(noun('parent', targetGender)) + ' ' + (g(1) === 'f' ? 'вашей ' : 'вашего ') + spouseGenitive(g(1), !formal) + '.';
    label = formal && g(1) === 'f' ? gendered(targetGender, 'Тесть', 'Тёща', 'Родитель жены')
      : formal && g(1) === 'm' ? gendered(targetGender, 'Свёкор', 'Свекровь', 'Родитель мужа')
      : capitalize(noun('parent', targetGender) + ' ' + spouseGenitive(g(1), !formal));
  } else if (pattern === 'child,partner') {
    definition = capitalize(spouseNominative(targetGender, !formal)) + ' ' + possessiveNoun('child', g(1)) + '.';
    label = formal && g(1) === 'f' && targetGender === 'm' ? 'Зять'
      : formal && g(1) === 'm' && targetGender === 'f' ? 'Сноха' : definition.slice(0, -1);
    if (label === 'Сноха') note += ' Также употребляется более широкое название «невестка».';
  } else if (pattern === 'partner,sibling') {
    definition = capitalize(noun('sibling', targetGender)) + ' ' + (g(1) === 'f' ? 'вашей ' : 'вашего ') + spouseGenitive(g(1), !formal) + '.';
    label = formal && g(1) === 'm' ? gendered(targetGender, 'Деверь', 'Золовка', 'Брат или сестра мужа')
      : formal && g(1) === 'f' ? gendered(targetGender, 'Шурин', 'Свояченица', 'Брат или сестра жены')
      : definition.slice(0, -1);
  } else if (pattern === 'sibling,partner') {
    definition = capitalize(spouseNominative(targetGender, !formal)) + ' ' + possessiveNoun('sibling', g(1)) + '.';
    label = formal && g(1) === 'f' && targetGender === 'm' ? 'Зять'
      : formal && g(1) === 'm' && targetGender === 'f' ? 'Невестка' : definition.slice(0, -1);
  } else if (pattern === 'partner,sibling,partner') {
    definition = capitalize(spouseNominative(targetGender, !formal)) + ' ' + noun('sibling', g(2), 'genitive') + ' ' +
      (g(1) === 'f' ? 'вашей ' : 'вашего ') + spouseGenitive(g(1), !formal) + '.';
    label = formal && g(1) === 'f' && g(2) === 'f' && targetGender === 'm' && genderOf(index, fromId) === 'm' ? 'Свояк'
      : formal && g(1) === 'm' && g(2) === 'f' && targetGender === 'm' ? 'Зять'
      : formal && g(2) === 'm' && targetGender === 'f' ? 'Невестка' : definition.slice(0, -1);
  } else if (pattern === 'child,partner,parent') {
    definition = capitalize(noun('parent', targetGender)) + ' ' + spouseGenitive(g(2), !formal) + ' ' + possessiveNoun('child', g(1)) + '.';
    label = formal ? gendered(targetGender, 'Сват', 'Сватья', 'Родитель супруга вашего ребёнка') : definition.slice(0, -1);
  } else if (pattern === 'parent,partner') {
    definition = capitalize(spouseNominative(targetGender, !formal)) + ' ' + possessiveNoun('parent', g(1)) + '.';
    label = definition.slice(0, -1);
    note += ' Этот союз сам по себе не устанавливает ни родительство по рождению, ни роль отчима или мачехи.';
  } else if (pattern === 'partner,child') {
    definition = capitalize(noun('child', targetGender)) + ' ' + (g(1) === 'f' ? 'вашей ' : 'вашего ') + spouseGenitive(g(1), !formal) + '.';
    label = definition.slice(0, -1);
    note += ' Из одного семейного союза не выводится ваше родительство по отношению к ребёнку.';
  } else if (pattern === 'parent,partner,child') {
    definition = capitalize(noun('child', targetGender)) + ' ' + spouseGenitive(g(2), !formal) + ' ' + possessiveNoun('parent', g(1)) + '.';
    const ap = index.parents.get(fromId), bp = index.parents.get(toId);
    const distinctParentsKnown = ap.length === 2 && bp.length === 2 && !ap.some(id => bp.includes(id));
    if (formal && distinctParentsKnown) {
      label = gendered(targetGender, 'Сводный брат', 'Сводная сестра', 'Сводный брат или сестра');
      category = 'step';
      note += ' Оба набора родителей известны и различаются; связь проходит через союз родителей.';
    } else {
      label = definition.slice(0, -1);
      note += ' Данных недостаточно, чтобы утверждать сводное или неполнородное родство.';
    }
  } else if (pattern === 'child,parent') {
    label = 'Другой родитель вашего ребёнка';
    definition = 'У вас указан общий ребёнок. Это не подтверждает брак или общее происхождение.';
    note = '';
  } else if (pattern === 'parent,sibling,partner' && formal &&
    ((g(2) === 'f' && targetGender === 'm') || (g(2) === 'm' && targetGender === 'f'))) {
    label = gendered(targetGender, 'Дядя по браку', 'Тётя по браку');
    definition = capitalize(spouseNominative(targetGender)) + ' ' + possessiveTerm({ family: 'uncle', degree: 1 }, g(2)) + '.';
  } else if (pattern === 'partner,sibling,child' && formal) {
    label = gendered(targetGender, 'Племянник по браку', 'Племянница по браку', 'Племянник или племянница по браку');
    definition = capitalize(noun('nephew', targetGender)) + ' ' + (g(1) === 'f' ? 'вашей ' : 'вашего ') + spouseGenitive(g(1)) + '.';
  }
  if (roles.filter(role => role === 'sibling').length > 1 && !union.unions.length) {
    note = 'Две связи брата или сестры подряд не доказывают общего родителя: эти люди могут быть родственниками по разным родителям.';
  }
  if (!definition && roles[roles.length - 1] === 'partner') {
    const spouseId = compact[compact.length - 2].id, relatedSpouse = bloodRelationship(index, fromId, spouseId);
    if (relatedSpouse) {
      definition = capitalize(spouseNominative(targetGender, !formal)) + ' ' + possessiveTerm(relatedSpouse.term, genderOf(index, spouseId)) + '.';
      label = definition.slice(0, -1);
    }
  }
  if (union.former && pattern !== 'partner' && definition) label += ' по прежнему союзу';
  return { label, category, explanation: [definition, pathExplanation(index, path)].filter(Boolean).join(' '), note: note.trim() };
}
function nonBloodRelationship(index, fromId, toId, path) {
  const roles = path.slice(1).map(step => step.via), gender = genderOf(index, toId);
  let result;
  if (roles.some(role => role === 'adoptive-parent' || role === 'adoptive-child')) {
    result = {
      label: roles.length === 1 ? roles[0] === 'adoptive-parent'
        ? gendered(gender, 'Приёмный отец', 'Приёмная мать', 'Приёмный родитель')
        : gendered(gender, 'Приёмный сын', 'Приёмная дочь', 'Приёмный ребёнок') : 'Родство через приёмную семью',
      category: 'adoptive', explanation: pathExplanation(index, path),
      note: 'Приёмная связь указана отдельно. Она не устанавливает общего предка по рождению и сама по себе не уточняет юридическую форму устройства ребёнка.'
    };
  } else if (roles.some(role => role === 'step-parent' || role === 'step-child')) {
    result = {
      label: roles.length === 1 ? roles[0] === 'step-parent'
        ? gendered(gender, 'Отчим', 'Мачеха', 'Отчим или мачеха')
        : gendered(gender, 'Пасынок', 'Падчерица', 'Пасынок или падчерица') : 'Связь через семью родителя',
      category: 'step', explanation: pathExplanation(index, path),
      note: 'В цепочке есть прямо записанная связь с отчимом или мачехой. Она не заменяет родителя по рождению.'
    };
  } else if (roles.some(role => ['godparent', 'godchild', 'spiritual'].includes(role))) {
    let label = 'Связь через крёстных';
    if (roles.length === 1) {
      if (roles[0] === 'godparent') label = gendered(gender, 'Крёстный отец', 'Крёстная мать', 'Крёстный родитель');
      else if (roles[0] === 'godchild') label = gendered(gender, 'Крестник', 'Крестница', 'Крестник или крестница');
      else label = path[1].relation.spiritualRole === 'kum'
        ? gendered(gender, 'Кум', 'Кума', 'Кум или кума') : 'Записанная духовная связь';
    }
    result = { label, category: 'spiritual', explanation: pathExplanation(index, path),
      note: 'Духовная связь показана только по отдельной семейной записи. Имена, родительство и семейные союзы не устанавливают кумовство.' };
  } else result = ordinaryFamilyRelationship(index, fromId, toId, path);
  return { ...result, path, kind: 'affinity', commonAncestorId: null, commonAncestorIds: [], distances: null };
}

export function getRelationship(index, fromId, toId) {
  if (!index.people.has(fromId) || !index.people.has(toId)) return {
    label: 'Выберите себя в древе', path: [], kind: 'unknown', category: 'unknown', note: '', explanation: ''
  };
  if (fromId === toId) return { label: 'Это вы', path: [{ id: fromId, via: null }], kind: 'self', category: 'self', note: '',
    explanation: 'От этого человека сейчас определяется родство.' };
  const blood = bloodRelationship(index, fromId, toId);
  const directBirthLink = index.parents.get(fromId).includes(toId) || index.children.get(fromId).includes(toId);
  const priority = ['partner', 'adoptive-parent', 'adoptive-child', 'step-parent', 'step-child', 'godparent', 'godchild', 'spiritual'];
  const directFamilyEdge = index.adjacency.get(fromId)
    .filter(edge => edge.id === toId && !edge.uncertain && priority.includes(edge.via))
    .sort((a, b) => priority.indexOf(a.via) - priority.indexOf(b.via))[0];
  if (blood && (directBirthLink || !directFamilyEdge)) return blood;
  const path = directFamilyEdge ? [{ id: fromId, via: null }, { id: toId, via: directFamilyEdge.via,
    uncertain: false, relation: directFamilyEdge.relation }]
    : shortestPath(index, fromId, toId) || shortestPath(index, fromId, toId, true);
  if (!path) return { label: 'Связь пока не установлена', path: [], kind: 'unknown', category: 'unknown',
    explanation: 'В имеющихся семейных сведениях нет цепочки между этими людьми.',
    note: 'Совпадение фамилии, отчества или места проживания не устанавливает родство.' };
  if (path.some(step => step.uncertain)) return { label: 'Возможная связь — требует уточнения', path, kind: 'unknown', category: 'unknown',
    explanation: pathExplanation(index, path),
    note: 'Цепочка содержит неподтверждённую связь. Её нельзя считать установленным родством.' };
  const result = nonBloodRelationship(index, fromId, toId, path);
  if (blood) {
    result.note += ' Родство по рождению: ' + blood.label.toLocaleLowerCase('ru') + '.' + (blood.note ? ' ' + blood.note : '');
    result.additionalBloodRelationship = blood;
  }
  return result;
}

