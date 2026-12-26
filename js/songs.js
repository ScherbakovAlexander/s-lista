// Мелодии: народные и классика в общественном достоянии, а также учебные мелодии, написанные для этого сайта.
// phrases — фразы; words — слоги по нотам (паузы не считаются). lvl 1…5.
import { parse, sung, pitch } from './music.js';

const S = [
  { id: 'buns', title: 'Горячие булочки', by: 'Английская народная песенка', lvl: 1, tonic: 'C4', time: [4, 4],
    phrases: ['E4h D4h C4w', 'E4h D4h C4w', 'C4q C4q C4q C4q D4q D4q D4q D4q', 'E4h D4h C4w'] },
  { id: 'luna', title: 'При лунном свете', by: 'Французская народная песня, XVIII век', lvl: 1, tonic: 'C4', time: [4, 4],
    phrases: ['C4q C4q C4q D4q E4h D4h', 'C4q E4q D4q D4q C4w'], words: ['Ти- хо све- тит ме- сяц,', 'за- сы- па- ет сад.'] },
  { id: 'steps', title: 'Ступеньки', by: 'Учебная мелодия', lvl: 1, tonic: 'C4', time: [4, 4],
    phrases: ['C4q D4q E4q F4q G4h G4h', 'G4q F4q E4q D4q E4h E4h', 'C4q D4q E4q F4q G4h E4h', 'F4q E4q D4q D4q C4w'] },
  { id: 'hans', title: 'Маленький Ганс', by: 'Немецкая народная песня', lvl: 2, tonic: 'C4', time: [4, 4],
    phrases: ['G4q E4q E4h F4q D4q D4h', 'C4q D4q E4q F4q G4q G4q G4h', 'G4q E4q E4h F4q D4q D4h', 'C4q E4q G4q G4q C4w'] },
  { id: 'mary', title: 'У Мэри был барашек', by: 'Американская песенка, 1830-е', lvl: 2, tonic: 'C4', time: [4, 4],
    phrases: ['E4q D4q C4q D4q E4q E4q E4h', 'D4q D4q D4h E4q G4q G4h', 'E4q D4q C4q D4q E4q E4q E4h', 'D4q D4q E4q D4q C4w'] },
  { id: 'ode', title: 'Ода к радости', by: 'Людвиг ван Бетховен', lvl: 2, tonic: 'C4', time: [4, 4],
    phrases: ['E4q E4q F4q G4q G4q F4q E4q D4q', 'C4q C4q D4q E4q E4q. D4e D4h', 'E4q E4q F4q G4q G4q F4q E4q D4q', 'C4q C4q D4q E4q D4q. C4e C4h'] },
  { id: 'geese', title: 'Два весёлых гуся', by: 'Народная песня', lvl: 2, tonic: 'C4', time: [2, 4],
    phrases: ['F4e E4e D4e C4e G4q G4q', 'F4e E4e D4e C4e G4q G4q', 'F4e A4e A4e F4e E4e G4e G4e E4e', 'D4e E4e F4e D4e C4q C4q'],
    words: ['Жи- ли у ба- бу- си', 'два ве- сё- лых гу- ся:', 'о- дин се- рый, дру- гой бе- лый,', 'два ве- сё- лых гу- ся.'] },
  { id: 'star', title: 'Звёздочка', by: 'Французская мелодия; на неё писал вариации Моцарт', lvl: 2, tonic: 'C4', time: [4, 4],
    phrases: ['C4q C4q G4q G4q A4q A4q G4h', 'F4q F4q E4q E4q D4q D4q C4h', 'G4q G4q F4q F4q E4q E4q D4h', 'G4q G4q F4q F4q E4q E4q D4h', 'C4q C4q G4q G4q A4q A4q G4h', 'F4q F4q E4q E4q D4q D4q C4h'] },
  { id: 'waltz', title: 'Вечерний вальс', by: 'Учебная мелодия', lvl: 2, tonic: 'C4', time: [3, 4],
    phrases: ['E4h D4q C4h D4q E4q F4q E4q D4h.', 'D4h E4q F4h E4q D4q E4q F4q G4h.', 'A4h G4q F4h E4q F4q E4q D4q E4h.', 'G4h E4q F4h D4q E4q D4q D4q C4h.'] },
  { id: 'birch', title: 'Во поле берёза стояла', by: 'Русская народная песня', lvl: 3, tonic: 'D4', time: [2, 4],
    phrases: ['A4e A4e A4e A4e G4q F4e F4e E4q D4q', 'A4e A4e C5e A4e G4e G4e F4e F4e E4q D4q', 'E4q. F4e G4q F4e F4e E4q D4q', 'E4q. F4e G4q F4e F4e E4q D4q'],
    words: ['Во по- ле бе- рё- за сто- я- ла,', 'во по- ле куд- ря- ва- я сто- я- ла.', 'Лю- ли, лю- ли, сто- я- ла.', 'Лю- ли, лю- ли, сто- я- ла.'] },
  { id: 'bells', title: 'Бубенцы', by: 'Джеймс Пирпонт, 1857', lvl: 3, tonic: 'C4', time: [4, 4],
    phrases: ['E4q E4q E4h E4q E4q E4h', 'E4q G4q C4q. D4e E4w', 'F4q F4q F4q. F4e F4q E4q E4h', 'E4q D4q D4q E4q D4h G4h', 'E4q E4q E4h E4q E4q E4h', 'E4q G4q C4q. D4e E4w', 'F4q F4q F4q. F4e F4q E4q E4h', 'G4q G4q F4q D4q C4w'] },
  { id: 'largo', title: 'Из Нового Света', by: 'Антонин Дворжак, тема из симфонии № 9', lvl: 3, tonic: 'C4', time: [4, 4],
    phrases: ['E4q. G4e G4h E4q. D4e C4h', 'D4q. E4e G4q. E4e D4w', 'E4q. G4e G4h E4q. D4e C4h', 'D4q. E4e D4q. C4e C4w'] },
  { id: 'jacob', title: 'Братец Яков', by: 'Французский канон', lvl: 4, tonic: 'G4', time: [4, 4],
    phrases: ['G4q A4q B4q G4q G4q A4q B4q G4q', 'B4q C5q D5h B4q C5q D5h', 'D5e E5e D5e C5e B4q G4q D5e E5e D5e C5e B4q G4q', 'G4q D4q G4h G4q D4q G4h'],
    words: ['Бра- тец Я- ков, бра- тец Я- ков,', 'спишь ли ты? спишь ли ты?', 'Слы- шен звон на баш- не, слы- шен звон на баш- не:', 'динь- дан- дон, динь- дан- дон.'] },
  { id: 'grace', title: 'О благодать', by: 'Старинный гимн, начало и окончание', lvl: 4, tonic: 'F4', time: [3, 4], pickup: 1,
    phrases: ['C4q F4h A4e F4e A4h G4q F4h D4q C4h', 'C4q F4h A4e F4e A4h G4q F4h'] },
  { id: 'lull', title: 'Колыбельная', by: 'Иоганнес Брамс', lvl: 4, tonic: 'C4', time: [3, 4], pickup: 1,
    phrases: ['E4e E4e G4q. E4e E4q G4q Rq', 'E4e G4e C5q B4q. A4e A4q G4q', 'D4e E4e F4q. D4e D4e E4e F4q Rq', 'D4e F4e B4e A4e G4q B4q C5h'] },
  { id: 'chizh', title: 'Чижик-пыжик', by: 'Русская народная песенка', lvl: 5, tonic: 'G4', key: 'G', time: [4, 4],
    phrases: ['B4q G4q B4q G4q C5q B4q A4h', 'D4q D4q D4e E4e F#4q G4q G4q G4h'], words: ['Чи- жик- пы- жик, где ты был?', 'На Фон- тан- _ ке вод- ку пил.'] },
  { id: 'korob', title: 'Коробейники', by: 'Русская народная песня', lvl: 5, tonic: 'D4', key: 'F', time: [4, 4],
    phrases: ['A4q E4e F4e G4q F4e E4e D4q D4e F4e A4q G4e F4e', 'E4q. F4e G4q A4q F4q D4q D4h', 'G4q. Bb4e D5q C5e Bb4e A4q. F4e A4q G4e F4e', 'E4q E4e F4e G4q A4q F4q D4q D4h'] },
];

export const SONGS = S.map(s => {
  const phrases = s.phrases.map(parse), words = s.words?.map(w => w.split(/\s+/).map(x => x === '_' ? '' : x));
  return { key: 'C', ...s, phrases, words, all: phrases.flat(), allWords: words?.flat(), ids: [...new Set(sung(phrases.flat()).map(n => n.id))].sort((a, b) => pitch(a).midi - pitch(b).midi) };
});
export const song = id => SONGS.find(s => s.id === id);
