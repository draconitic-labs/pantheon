// What light leaving Earth would show you, by the year it left. Present tense: from out there it is happening now.
import { AU, EDGE, KPC, LY, MPC, lightYears } from './math.js';

const YEARS = [
  [2024, 'The Olympics are in Paris.'], [2022, 'The Webb telescope is sending its first pictures.'], [2021, 'A small helicopter is flying on Mars.'],
  [2020, 'The streets are empty.'], [2019, 'Everyone is looking at the first picture of a black hole.'], [2018, 'Twelve boys and their coach are brought out of a flooded cave.'],
  [2015, 'A probe is passing Pluto. It has a heart on it.'], [2012, 'A rover the size of a car lands on Mars.'], [2010, 'Thirty-three miners come up alive in Chile.'],
  [2007, 'The first iPhone goes on sale.'], [2006, 'Pluto stops being called a planet.'], [2005, 'YouTube has one video. It is about elephants.'],
  [2004, 'Two rovers land on Mars. They are meant to last ninety days.'], [2001, 'Wikipedia has its first articles.'], [2000, 'People move into the Space Station. Someone has been up there ever since.'],
  [1998, 'Google starts in a garage.'], [1996, 'A sheep called Dolly is born.'], [1995, 'The first planet around another sun like ours is found.'], [1994, 'Nelson Mandela becomes president.'],
  [1991, 'The World Wide Web opens to everyone.'], [1990, 'Voyager 1 turns round and photographs a pale blue dot.'], [1989, 'The Berlin Wall comes down.'], [1986, "Halley's Comet is back."],
  [1985, 'The wreck of the Titanic is found.'], [1982, 'The first CD goes on sale.'], [1981, 'The first Space Shuttle flies.'], [1980, 'Smallpox is gone.'], [1977, 'Two Voyagers leave. Star Wars opens.'],
  [1975, 'An American crew and a Soviet crew shake hands in orbit.'], [1974, "Lucy's bones are found in Ethiopia."], [1973, 'Someone makes the first call on a mobile phone.'], [1972, 'The last person to walk on the Moon for a very long time climbs back up the ladder.'],
  [1970, 'Apollo 13 is limping home.'], [1969, 'Two people are walking on the Moon.'], [1968, 'Three people see the Earth rise from behind the Moon.'], [1967, 'A human heart is moved from one person to another.'],
  [1965, 'Someone floats outside a spaceship for the first time.'], [1963, 'Martin Luther King says he has a dream.'], [1961, 'The first person goes to space.'], [1957, 'Sputnik is beeping. It is the only thing up there.'],
  [1955, 'Rosa Parks keeps her seat.'], [1953, 'Two people are standing on top of Everest.'], [1947, 'The first transistor works.'], [1945, 'The war is over.'], [1940, 'Four boys find the paintings at Lascaux.'],
  [1939, 'The Second World War begins.'], [1937, 'Amelia Earhart goes missing over the Pacific.'], [1930, 'Pluto is found.'], [1928, 'Someone notices what mould does to bacteria.'], [1927, 'Lindbergh lands in Paris after 33 hours alone.'],
  [1924, 'Andromeda turns out to be another galaxy.'], [1922, "Tutankhamun's tomb is opened."], [1918, 'The First World War is over.'], [1915, 'Einstein finishes his theory of gravity.'], [1912, 'The Titanic sinks.'],
  [1908, 'Something explodes over Siberia.'], [1903, 'The Wright brothers fly for twelve seconds.'], [1901, 'A radio signal crosses the Atlantic.'], [1895, 'X-rays are found by accident.'], [1889, 'The Eiffel Tower opens.'],
  [1879, "Edison's bulb stays lit."], [1876, 'The first telephone call is made.'], [1869, 'The elements are put in a table.'], [1865, 'Slavery ends in the United States.'], [1859, 'Darwin publishes.'],
  [1846, 'Neptune is found, right where the sums said it would be.'], [1838, 'Someone having his boots polished becomes the first person in a photograph.'], [1827, 'The first photograph is being taken. It takes all day.'],
  [1804, 'There are a billion of us.'], [1789, 'The Bastille falls.'], [1783, 'Two people float over Paris in a paper balloon.'], [1776, 'The United States declares independence.'], [1687, 'Newton writes down how gravity works.'],
  [1666, 'London is burning.'], [1610, 'Galileo sees moons going round Jupiter.'], [1564, 'Shakespeare is born.'], [1543, 'Copernicus puts the Sun in the middle.'], [1522, 'One ship gets home after sailing all the way round.'],
  [1492, 'Columbus reaches the Americas.'], [1455, 'Gutenberg is printing Bibles.'], [1347, 'The Black Death reaches Europe.'], [1271, 'Marco Polo sets out.'], [1215, 'Magna Carta is sealed.'], [1054, 'A star explodes. You can see it by day.'],
  [1000, 'Vikings have reached North America.'], [868, 'The oldest dated printed book is printed, in China.'], [537, 'The Hagia Sophia opens.'], [122, "Hadrian's Wall is going up."], [79, 'Vesuvius buries Pompeii.'],
  [-44, 'Julius Caesar is killed.'], [-240, 'Eratosthenes measures the whole Earth with a shadow.'], [-438, 'The Parthenon is finished.'], [-776, 'The first Olympic Games.'], [-1323, 'Tutankhamun is buried.'], [-1700, 'The last mammoths are dying out on an island.'],
  [-2560, 'The Great Pyramid is going up.'], [-3200, 'Someone is inventing writing.'], [-3500, 'The wheel is new.'], [-5000, 'Milk, cheese, bread and beer.'], [-7000, 'A few people live in towns. Most have never seen one.'], [-9600, 'The ice is melting.'],
];
const DEEP = [
  [13e3, 'Dogs already live with us.'], [17e3, 'Someone is painting a horse on a cave wall at Lascaux.'], [21e3, 'Ice two miles thick lies over Canada.'], [40e3, 'The last Neanderthals.'], [70e3, 'A few of us are walking out of Africa.'],
  [110e3, 'We share the Earth with at least four other kinds of people.'], [300e3, 'The first people like us.'], [8e5, 'Someone keeps a fire going.'], [2.0e6, 'Our ancestors have learned to walk a long way.'], [2.6e6, 'Our ancestors are chipping stones into knives.'],
  [6.5e6, "Our family and the chimpanzees' part ways."], [15e6, 'Apes everywhere, and no people.'], [34e6, 'Antarctica is freezing over.'], [48e6, "Whales' ancestors still have legs."], [62e6, 'The dinosaurs have just gone.'], [68e6, 'Tyrannosaurus is alive.'],
  [100e6, 'Dinosaurs, and the first bees.'], [130e6, 'The first flowers are opening.'], [150e6, 'The first birds.'], [230e6, 'The first dinosaurs.'], [252e6, 'Almost everything alive is dying.'], [300e6, 'Dragonflies as big as gulls.'],
  [375e6, 'A fish is learning to walk.'], [470e6, 'Plants are coming ashore.'], [520e6, 'The first eyes.'], [700e6, 'Ice from pole to pole.'], [1.2e9, 'Nothing alive is big enough to see.'], [2.4e9, 'The air is filling with oxygen.'],
  [3.5e9, 'Life is a film on the rocks.'], [4.3e9, 'New oceans under a much closer Moon.'], [4.55e9, 'The Earth is coming together out of dust.'], [7e9, 'There is no Earth yet, and no Sun.'], [12.6e9, 'The first galaxies are lighting up.'], [13.7e9, 'The first light there is. Nothing can be seen past it.'],
];
const HERE = [
  [3.0e8, 3.2e9, 'The Moon is as far as anyone has ever gone.'], [1.1e11, 9e11, 'The Sun and its four small, rocky planets.'], [2.4e12, 1.35e13, 'Every planet there is, as far as we know.'],
  [1.7e13, 9e13, 'Voyager 1 left in 1977. Nothing we have made is farther away.'], [2.5e14, 8e15, 'Comets, trillions of them. Nobody has ever seen one out here.'],
  [2.8e19, 2.6e20, 'Nearly every star you have ever seen is behind you.'], [6.5e20, 6e21, 'Our galaxy. Nobody has seen it from out here, so this is a map.'],
  [7e24, 5e25, 'Every dot is a galaxy.'], [5e25, 4.25e26, 'Every dot is a galaxy. The dark is where nobody has looked yet.'],
];

export const FACTS = {
  Sun: 'Nearly everything in the solar system is this. The planets are crumbs.', Mercury: 'A year here lasts 88 days.', Venus: 'Hot enough to melt lead, under clouds of acid.', Moon: 'It always shows the Earth the same face.',
  Mars: 'Rivers ran here once.', Phobos: 'It is slowly falling. One day Mars will have a ring.', Jupiter: 'Heavier than all the other planets put together.', Saturn: 'The rings are twenty times as wide as the Earth, and mostly thinner than a house.',
  Uranus: 'It goes round the Sun lying on its side.', Neptune: 'The last planet, and the windiest.', Pluto: 'It takes 248 years to go round once.', Io: 'More volcanoes than anywhere else we know.', Europa: 'There is an ocean under the ice.',
  Ganymede: 'A moon bigger than Mercury.', Callisto: 'The most cratered ground there is.', Titan: 'It rains here, but not water.', Enceladus: 'It sprays its ocean into space.', Iapetus: 'One side is black and the other white.', Triton: 'It goes round the wrong way.', Deimos: 'You could throw a ball off it and never see it again.', Mimas: 'One crater is a third as wide as it is.', Tethys: 'It is nearly all ice.',
  Dione: 'The bright streaks are cliffs of ice.', Rhea: 'Ice, with a little rock in it.', Charon: 'It and Pluto always keep the same face to each other.', Miranda: 'Its tallest cliff may be 20 km high.', Ariel: 'The brightest moon of Uranus, seen up close once, in 1986.',
  Umbriel: 'The darkest moon of Uranus, seen up close once, in 1986.', Titania: 'The largest moon of Uranus, seen up close once, in 1986.', Oberon: 'Seen up close once, in 1986.',
  'Voyager 1': 'It left in 1977. Nothing we have made is farther away.', 'Voyager 2': 'It left in 1977, and it is the only thing that has been to Uranus and Neptune.', 'New Horizons': 'It showed us Pluto in 2015.', 'Pioneer 10': 'The first to pass Jupiter. We last heard from it in 2003.', 'Pioneer 11': 'The first to pass Saturn. We last heard from it in 1995.',
};
const NF = new Intl.NumberFormat('en-US');
const sig = (x, n = 2) => { const p = 10 ** (Math.floor(Math.log10(x)) - n + 1); return Math.round(x / p) * p; };
const big = (x) => x >= 9.95e11 ? `${NF.format(sig(x / 1e12))} trillion` : x >= 9.95e8 ? `${NF.format(+(sig(x / 1e9, x > 1e10 && x < 1.4e10 ? 3 : 2)).toFixed(1))} billion` : x >= 9.95e5 ? `${NF.format(+(sig(x / 1e6)).toFixed(1))} million` : NF.format(sig(x));
const many = (n, unit) => `${n} ${unit}${n === '1' || n === 1 ? '' : 's'}`;

export function distance(m) {
  if (m < 3e13) return `${big(m / 1e3)} km`;
  const ly = m / LY;
  if (ly < 0.1) return `${big(m / 1e3)} km`;
  return `${ly < 9.95 ? +ly.toFixed(1) : big(ly)} light-years`;
}
// { when, text } for a camera `m` metres from Earth, on the date `d`
export function lookBack(m, d = new Date(), at_ = null) {
  const y = lightYears(m), s = y * 31557600, now = d.getUTCFullYear() + (d.getUTCMonth() + d.getUTCDate() / 31) / 12, at = now - y;
  let when;
  if (s < 9.95) when = many(s < 0.95 ? s.toFixed(s < 0.095 ? 2 : 1) : String(+s.toFixed(1)), 'second') + ' ago';
  else if (s < 60) when = many(Math.round(s), 'second') + ' ago';
  else if (s < 5400) when = many(Math.round(s / 60), 'minute') + ' ago';
  else if (s < 86400 * 1.5) when = many(Math.round(s / 3600), 'hour') + ' ago';
  else if (s < 86400 * 13) when = many(Math.round(s / 86400), 'day') + ' ago';
  else if (s < 86400 * 60) when = many(Math.round(s / 604800), 'week') + ' ago';
  else if (y < 1.6) when = many(Math.round(y * 12), 'month') + ' ago';
  else if (at >= 1) when = 'in ' + Math.floor(at);
  else if (at > -1e4) when = `in ${NF.format(at > -1000 ? Math.round(-at / 10) * 10 || 1 : Math.round(-at / 100) * 100)} BC`;
  else when = `${big(y)} years ago`;
  let text = '';
  const here = !at_ && HERE.find((h) => m >= h[0] && m <= h[1]);
  if (here) text = here[2];
  else if (y >= 1.6 && at > -1e4) {
    let best = 1e9;
    for (const [yr, t] of YEARS) {
      const gap = Math.abs(yr - Math.floor(at)), room = at > 1900 ? 0 : at > 1500 ? 3 : at > 0 ? 25 : at > -3500 ? 120 : 700;
      if (gap <= room && gap < best) { best = gap; text = t; if (gap && at < 1900) when = yr > 0 ? 'in ' + yr : `in ${NF.format(-yr)} BC`; }
    }
  } else if (y >= 1.2e4) { let best = 0.2; for (const [a, t] of DEEP) { const g = Math.abs(Math.log(a / y)); if (g < best) { best = g; text = t; } } }
  const far = at_ ? `From ${/^(Moon|Sun)$|Cluster|Cloud|dwarf/.test(at_) ? 'the ' : ''}${at_} you see ${y > 4.5e9 ? 'home' : 'Earth'}` : `${distance(m)} out, you see ${y > 4.5e9 ? 'home' : 'Earth'}`;
  if (at_ && FACTS[at_]) text = FACTS[at_];
  if (m > EDGE * 1.02) return { far: 'The oldest light, 13.8 billion years on its way', when: 'Everything', text: 'Nothing past this has had time to reach us.', years: y };
  return { far, when, text, years: y };
}
export const yearText = (y) => (YEARS.find((e) => e[0] === y) || [])[1] || '';
export { YEARS };
