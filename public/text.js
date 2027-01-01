// Every word the traveller reads, in Finnish and English. The code itself thinks in the English words.

const EXCEPT = {
  Tampere: 'Tampereen', Turku: 'Turun', Helsinki: 'Helsingin', Hanko: 'Hangon', Lahti: 'Lahden', Vihti: 'Vihdin', Loppi: 'Lopen', Lieto: 'Liedon', Luoto: 'Luodon', Hailuoto: 'Hailuodon',
  Raahe: 'Raahen', Muurame: 'Muuramen', Rautalampi: 'Rautalammin', Outokumpu: 'Outokummun', Pihtipudas: 'Pihtiputaan', Punkalaidun: 'Punkalaitumen', Virrat: 'Virtain', Juuka: 'Juuan',
  Varkaus: 'Varkauden', Alavus: 'Alavuden', Nurmes: 'Nurmeksen', Muhos: 'Muhoksen', Kannus: 'Kannuksen', Kaustinen: 'Kaustisen', Vesanto: 'Vesannon', Harjavalta: 'Harjavallan', Pedersöre: 'Pedersören',
  Uusikaupunki: 'Uudenkaupungin', Uusikaarlepyy: 'Uudenkaarlepyyn', Kristiinankaupunki: 'Kristiinankaupungin', Liminka: 'Limingan', Puolanka: 'Puolangan', Luhanka: 'Luhangan', 'Koski Tl': 'Koski Tl:n',
};
const ENDINGS = [[/niemi$/, 'niemen'], [/järvi$/, 'järven'], [/joki$/, 'joen'], [/koski$/, 'kosken'], [/mäki$/, 'mäen'], [/lahti$/, 'lahden'], [/saari$/, 'saaren'], [/ranta$/, 'rannan'], [/salmi$/, 'salmen'], [/nummi$/, 'nummen'], [/lampi$/, 'lammen'], [/virta$/, 'virran'], [/vesi$/, 'veden'], [/kangas$/, 'kankaan'], [/inen$/, 'isten'], [/kk([aäiou])$/, 'k$1n'], [/tt([aäiou])$/, 't$1n'], [/pp([aäiou])$/, 'p$1n'], [/([^e])e$/, '$1een'], [/([aeiouyäöå])$/, '$1n']];
/** "Kuopio" to "Kuopion", as in "Kuopion kautta". Null when the ending is not one we know. */
export function genitive(name) {
  if (EXCEPT[name]) return EXCEPT[name];
  const e = ENDINGS.find(([r]) => r.test(name));
  return e ? name.replace(e[0], e[1]) : null;
}

const FI_WORDS = {
  Clear: 'Selkeää', Cloudy: 'Pilvistä', 'Partly cloudy': 'Puolipilvistä', Rain: 'Sadetta', Sleet: 'Räntää', Snow: 'Lumisadetta', Fog: 'Sumua', Thunder: 'Ukkosta',
  'Heavy snow': 'Sakeaa lumisadetta', 'Light snow': 'Heikkoa lumisadetta', 'Blowing snow': 'Tuiskuavaa lunta', 'Light sleet': 'Heikkoa räntää',
  'Freezing rain': 'Jäätävää sadetta', 'Rain near freezing': 'Sadetta nollan tuntumassa', 'Heavy rain': 'Rankkaa sadetta', 'Light rain': 'Heikkoa sadetta',
  'Possible ice or slush': 'Mahdollisesti jäätä tai sohjoa', 'Storm gusts': 'Myrskypuuskia', 'Strong gusts': 'Voimakkaita puuskia', Gusty: 'Puuskaista',
  'Very poor road surface': 'Erittäin huono tienpinta', 'Very poor road surface at last report': 'Viimeksi erittäin huono tienpinta', 'Poor road surface at last report': 'Viimeksi huono tienpinta', 'Poor road surface': 'Huono tienpinta', 'No road-surface data': 'Ei tietoa tienpinnasta', 'Fog possible': 'Mahdollisesti sumua',
  'Yellow warning area': 'Keltainen varoitusalue', 'Orange warning area': 'Oranssi varoitusalue', 'Red warning area': 'Punainen varoitusalue',
  'Slippery road warning': 'Huono ajokeli -varoitus', 'FMI warning': 'Ilmatieteen laitoksen varoitus', 'No forecast': 'Ei ennustetta',
};
const SIDES = { western: 'läntinen reitti', eastern: 'itäinen reitti', southern: 'eteläinen reitti', northern: 'pohjoinen reitti', middle: 'keskimmäinen reitti' };

const en = {
  locale: 'en-GB', other: 'Suomeksi', look: 'Appearance', looks: { auto: 'Automatic', light: 'Light', dark: 'Dark' }, levels: ['Good', 'Take care', 'Poor', 'Avoid'],
  word: (w) => w, route: (n) => n, number: (n) => n.toFixed(1),
  map: 'Map of the routes and the weather on them', trip: 'Your trip', from: 'From', to: 'Where to?', here: 'Your location', swap: 'Swap start and destination', when: 'Leaving', leaveNow: 'Leave now', find: 'Search', prev: 'Previous day', next: 'Next day', go: 'Find the best drive',
  picks: 'Day, with its best departure', slider: 'Departure time', key: 'Tall bar = worse drive', small: 'Sources and small print', info: 'Warnings and sources', close: 'Close',
  hello: 'Finds the best hour and road for any drive in Finland.',
  checking: 'Checking every road…', preview: 'This preview holds one saved trip.', silent: 'No answer from the server. Try again.',
  still: (a, b) => `Still showing ${a} to ${b}.`, none: 'No full forecast for those days yet.', bestDay: 'best day',
  closed: 'Road closed', dark: 'Dark',
  early: (day) => `Early forecast, check again ${day}`, spot: (w, t, p) => `${w} ${t} near ${p}`, soFar: 'Looks good so far', blind: (t) => `Road forecast only to ${t}`, sky: 'Weather', way: 'Road', state: { DRY: 'dry', MOIST: 'moist', WET: 'wet', SLUSH: 'slush', SNOW: 'snow', ICE: 'ice', PARTLY_ICY: 'icy patches', FROST: 'frost' }, surface: { Normal: 'normal', Poor: 'poor', 'Very poor': 'very poor' }, noData: 'no data', notYet: 'no forecast yet', gap: (t) => `no data ${t}`, roadMap: 'Fintraffic’s map of road conditions', calm: 'No trouble on the way',
  works: (m) => `Road works, about ${m} min`, best: 'Best road', same: (n) => `${n > 2 ? 'All roads' : 'Both roads'} much the same`, switchTo: (r, why) => `Switch to ${r}: ${why}`, better: 'better', alike: 'much the same', quicker: (t) => `${t} quicker`,
  less: (t, k) => `${t} less ${{ rain: 'rain', icy: 'rain near freezing', snow: 'snow', sleet: 'sleet', ice: 'ice or slush', surface: 'poor road', unknown: 'road without data', fog: 'fog', wind: 'strong wind', warning: 'warned road', works: 'road works', dark: 'dark' }[k]}`,
  milder: 'milder weather', shutElsewhere: 'the other is closed',
  wait: (day, t, l) => `${day} ${t} would be better: ${l}`, late: (t, l, dark, b) => `${t}: ${l}${dark ? ' but dark' : ''}, arriving ${b}`, tentative: 'Early forecast', others: 'Other warnings near your roads', least: 'Least bad time', breaks: (t) => (t ? `Stops ${t}` : 'No stops'), stopAt: (p, t) => `Stop in ${p}, ${t}`, forStop: (r) => `${r}, for your stop`, stopHere: 'Stop here', yourStop: 'it passes your stop', stop: 'Stops on the way', place: 'Where', length: 'How long', along: 'Halfway', auto: 'Automatic', nothing: 'No stops', restNote: 'Weather, darkness and arrival are worked out with the stop included.', bestAt: (t) => `Best at ${t}`,
  warnings: (n) => `${n} warning${n > 1 ? 's' : ''}`, warningsTitle: 'Warnings', change: 'Change the trip', more: 'Details', fewer: 'Less',
  spoken: (day, a, b, r, l, s) => `${day} ${a}, arriving ${b}, ${r}. ${l}. ${s}`, near: (w, p) => `${w} near ${p}.`,
  road: (n) => `Road ${n}`, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], everyDay: 'every day',
  detour: 'Detour in use', stops: 'Traffic stopped at times', lights: 'Temporary lights, one direction at a time', narrow: 'Lanes narrowed or closed', limit: (v, far) => `${v} km/h${far ? ` for ${far}` : ''}`,
  crew: (when, busy) => `Work on ${when}. ${busy ? 'Expect it when you pass.' : 'Nobody working when you pass.'}`, site: { works: 'Road works', accident: 'Accident', notice: 'Traffic notice' },
  gusts: (v) => `Gusts ${v} m/s`, sight: (v) => `Visibility ${v}`, disputed: 'FMI’s forecasts disagree',
  absent: (x) => `Not available just now: ${x}.`, missing: { warnings: 'FMI’s official warnings', field: 'the weather layer on the map', works: 'Fintraffic’s road works', roads: 'Fintraffic’s road-surface forecast', second: 'FMI’s visibility forecast' },
  colours: 'The map is dark where you will drive in the dark. Drops are rain, stars are snow and lines are fog: the more marks, the heavier. Yellow areas have an FMI warning. Everything is shown as it will be when you are nearest to it. Weather is only checked around your roads, so an empty edge of the map does not mean fair weather.', issued: (t) => `Forecast issued by FMI ${t}.`, fetched: (t) => `Forecast fetched ${t}.`, guide: 'A guide, not a guarantee.',
  sources: '<a href="https://en.ilmatieteenlaitos.fi/open-data">Finnish Meteorological Institute</a>. Road surfaces, road works and closures: <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a>, CC BY 4.0. Routes by <a href="https://www.graphhopper.com/">GraphHopper</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Coastline and lakes from Natural Earth.',
  // from the server
  noTo: 'Where are you going?', noFrom: 'Where are you starting from?', noHere: 'I could not get your location. Type where you start from.', abroad: 'You seem to be outside Finland, which is all I cover. Type where you start from.',
  noKey: 'The server has no GRAPHHOPPER_API_KEY yet. See the README.', busy: 'The map service only allows a few searches a minute. Wait a minute and try again.', changing: 'FMI is changing forecasts just now. Try again in a minute.', down: 'A map or weather service did not answer. Try again in a moment.',
 
  unknown: (p) => `I could not find “${p}” in Finland, which is all I cover.`, noRoad: (a, b) => `I could not find a road from ${a} to ${b}.`,
};

const fi = {
  locale: 'fi-FI', other: 'In English', look: 'Ulkoasu', looks: { auto: 'Automaattinen', light: 'Vaalea', dark: 'Tumma' }, levels: ['Hyvä', 'Varovasti', 'Huono', 'Vältä'],
  word: (w) => FI_WORDS[w] ?? w,
  route: (n) => {
    const via = /^via (.+)$/.exec(n)?.[1];
    if (via) { const g = genitive(via); return g ? `${g} kautta` : `reitti ${via}`; }
    if (n === 'direct') return 'suora reitti';
    return SIDES[/^(\w+) road$/.exec(n)?.[1]] ?? n.replace(/^road /, 'tie ');
  },
  number: (n) => n.toFixed(1).replace('.', ','),
  map: 'Kartta reiteistä ja niiden säästä', trip: 'Matkasi', from: 'Mistä', to: 'Mihin?', here: 'Oma sijainti', swap: 'Vaihda lähtöpaikka ja määränpää', when: 'Lähtö', leaveNow: 'Lähde nyt', find: 'Etsi', prev: 'Edellinen päivä', next: 'Seuraava päivä', go: 'Etsi paras ajankohta ja reitti',
  picks: 'Päivä ja sen paras lähtöaika', slider: 'Lähtöaika', key: 'Korkea = huonompi keli', small: 'Lähteet ja lisätiedot', info: 'Varoitukset ja lähteet', close: 'Sulje',
  hello: 'Etsii parhaan lähtöajan ja reitin mille tahansa ajomatkalle Suomessa.',
  checking: 'Tarkistan kaikki reitit…', preview: 'Esikatselussa on yksi tallennettu matka.', silent: 'Palvelin ei vastannut. Yritä uudelleen.',
  still: (a, b) => `Näkyvissä on yhä ${a}–${b}.`, none: 'Näille päiville ei ole vielä koko ennustetta.', bestDay: 'paras päivä',
  closed: 'Tie suljettu', dark: 'Pimeää',
  early: (day) => `Alustava ennuste, tarkista ${day}`, spot: (w, t, p) => `${w} ${t}, ${p}`, soFar: 'Näyttää toistaiseksi hyvältä', blind: (t) => `Tie-ennuste vain klo ${t} asti`, sky: 'Sää', way: 'Tie', state: { DRY: 'kuiva', MOIST: 'kostea', WET: 'märkä', SLUSH: 'sohjoa', SNOW: 'lunta', ICE: 'jäätä', PARTLY_ICY: 'osin jäätä', FROST: 'kuuraa' }, surface: { Normal: 'normaali', Poor: 'huono', 'Very poor': 'erittäin huono' }, noData: 'ei tietoa', notYet: 'ei vielä ennustetta', gap: (t) => `ei tietoa ${t}`, roadMap: 'Fintrafficin ajokelikartta', calm: 'Matkalla ei ole ongelmia',
  works: (m) => `Tietöitä, noin ${m} min`, best: 'Paras', same: (n) => `${n > 2 ? 'Kaikki reitit' : 'Molemmat reitit'} lähes yhtä hyviä`, switchTo: (r, why) => `Vaihda: ${r}, ${why}`, better: 'parempi', alike: 'lähes yhtä hyvä', quicker: (t) => `${t} nopeampi`,
  less: (t, k) => `${t} vähemmän ${{ rain: 'sadetta', icy: 'sadetta nollan tuntumassa', snow: 'lumisadetta', sleet: 'räntää', ice: 'jäätä tai sohjoa', surface: 'huonoa tietä', unknown: 'tietä ilman kelitietoa', fog: 'sumua', wind: 'kovaa tuulta', warning: 'varoitusaluetta', works: 'viivettä tietöistä', dark: 'pimeää' }[k]}`,
  milder: 'helpompi keli', shutElsewhere: 'toinen on suljettu',
  wait: (day, t, l) => `${day} ${t} olisi parempi: ${l}`, late: (t, l, dark, b) => `Klo ${t}: ${l}${dark ? ', mutta pimeää' : ''}, perillä ${b}`, tentative: 'Alustava', others: 'Muut varoitukset reittien lähellä', least: 'Vähiten huono aika', breaks: (t) => (t ? `Tauot ${t}` : 'Ei taukoja'), stopAt: (p, t) => `Tauko: ${p}, ${t}`, forStop: (r) => `${r}, taukosi takia`, stopHere: 'Pidä tauko tässä', yourStop: 'taukosi on sen varrella', stop: 'Tauot matkalla', place: 'Missä', length: 'Kuinka pitkä', along: 'Puolivälissä', auto: 'Automaattinen', nothing: 'Ei taukoja', restNote: 'Sää, pimeys ja saapumisaika lasketaan tauko mukaan lukien.', bestAt: (t) => `Paras klo ${t}`,
  warnings: (n) => (n > 1 ? `${n} varoitusta` : '1 varoitus'), warningsTitle: 'Varoitukset', change: 'Vaihda matkaa', more: 'Lisää', fewer: 'Vähemmän',
  spoken: (day, a, b, r, l, s) => `${day} klo ${a}, perillä ${b}, ${r}. ${l}. ${s}`, near: (w, p) => `${w}, ${p}.`,
  road: (n) => `Tie ${n}`, days: ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'], everyDay: 'joka päivä',
  detour: 'Kiertotie käytössä', stops: 'Liikenne pysäytetään ajoittain', lights: 'Liikennevalot, yksi suunta kerrallaan', narrow: 'Kaistoja kavennettu tai suljettu', limit: (v, far) => `${v} km/h${far ? `, matka ${far}` : ''}`,
  crew: (when, busy) => `Työpäivät: ${when}. ${busy ? 'Työt ovat luultavasti käynnissä, kun ajat ohi.' : 'Töitä ei tehdä, kun ajat ohi.'}`, site: { works: 'Tietyö', accident: 'Onnettomuus', notice: 'Liikennetiedote' },
  gusts: (v) => `Puuskat ${v} m/s`, sight: (v) => `Näkyvyys ${v}`, disputed: 'Ilmatieteen laitoksen ennusteet eroavat toisistaan',
  absent: (x) => `Juuri nyt ei saatavilla: ${x}.`, missing: { warnings: 'Ilmatieteen laitoksen varoitukset', field: 'kartan säätaso', works: 'Fintrafficin tietyöt', roads: 'Fintrafficin tienpintaennuste', second: 'Ilmatieteen laitoksen näkyvyysennuste' },
  colours: 'Kartta on tumma siellä, missä ajat pimeässä. Pisarat ovat sadetta, tähdet lunta ja viivat sumua: mitä enemmän merkkejä, sitä sakeampaa. Keltaisilla alueilla on Ilmatieteen laitoksen varoitus. Kaikki näkyy sellaisena kuin se on, kun olet lähimpänä paikkaa. Sää on haettu vain reittien ympäriltä, joten tyhjä kartan reuna ei tarkoita poutaa.', issued: (t) => `Ilmatieteen laitoksen ennuste, julkaistu ${t}.`, fetched: (t) => `Ennuste haettu ${t}.`, guide: 'Arvio, ei tae.',
  sources: '<a href="https://www.ilmatieteenlaitos.fi/avoin-data">Ilmatieteen laitos</a>. Tienpinnat, tietyöt ja suljetut tiet: <a href="https://www.digitraffic.fi/">Fintraffic / digitraffic.fi</a>, CC BY 4.0. Reitit: <a href="https://www.graphhopper.com/">GraphHopper</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMapin tekijät</a>. Rantaviiva ja järvet: Natural Earth.',
  noTo: 'Mihin olet menossa?', noFrom: 'Mistä lähdet?', noHere: 'En saanut sijaintiasi. Kirjoita lähtöpaikka.', abroad: 'Näytät olevan Suomen ulkopuolella, enkä tunne muita maita. Kirjoita lähtöpaikka.', noKey: 'Palvelimelta puuttuu GRAPHHOPPER_API_KEY. Katso README.', busy: 'Karttapalvelu sallii vain muutaman haun minuutissa. Odota hetki ja yritä uudelleen.', changing: 'Ilmatieteen laitos vaihtaa juuri ennustetta. Yritä uudelleen minuutin päästä.', down: 'Kartta- tai sääpalvelu ei vastannut. Yritä hetken päästä uudelleen.',
 
  unknown: (p) => `En löytänyt paikkaa ”${p}” Suomesta. Muita maita en tunne.`, noRoad: (a, b) => `En löytänyt reittiä ${a}–${b}.`,
};

export const TEXT = { fi, en };
