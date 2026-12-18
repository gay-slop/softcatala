// Guesses the base forms of an inflected English word ("went" → "go", "running" → "run",
// "knives" → "knife"). Candidates are checked against the dictionary by the caller.

// base past participle (alternatives separated by '/')
const IRREGULAR_VERBS = `
arise arose arisen
awake awoke awoken
be was/were been
bear bore borne/born
beat beat beaten
become became become
begin began begun
bend bent bent
bet bet bet
bind bound bound
bite bit bitten
bleed bled bled
blow blew blown
break broke broken
breed bred bred
bring brought brought
broadcast broadcast broadcast
build built built
burn burnt/burned burnt/burned
burst burst burst
buy bought bought
cast cast cast
catch caught caught
choose chose chosen
cling clung clung
come came come
cost cost cost
creep crept crept
cut cut cut
deal dealt dealt
dig dug dug
do did done
draw drew drawn
dream dreamt/dreamed dreamt/dreamed
drink drank drunk
drive drove driven
dwell dwelt dwelt
eat ate eaten
fall fell fallen
feed fed fed
feel felt felt
fight fought fought
find found found
flee fled fled
fling flung flung
fly flew flown
forbid forbade forbidden
forecast forecast forecast
forget forgot forgotten
forgive forgave forgiven
freeze froze frozen
get got got/gotten
give gave given
go went gone
grind ground ground
grow grew grown
hang hung hung
have had had
hear heard heard
hide hid hidden
hit hit hit
hold held held
hurt hurt hurt
keep kept kept
kneel knelt knelt
know knew known
lay laid laid
lead led led
lean leant/leaned leant/leaned
leap leapt/leaped leapt/leaped
learn learnt/learned learnt/learned
leave left left
lend lent lent
let let let
lie lay lain
light lit lit
lose lost lost
make made made
mean meant meant
meet met met
mislead misled misled
mistake mistook mistaken
overcome overcame overcome
overtake overtook overtaken
pay paid paid
put put put
quit quit quit
read read read
rid rid rid
ride rode ridden
ring rang rung
rise rose risen
run ran run
saw sawed sawn
say said said
see saw seen
seek sought sought
sell sold sold
send sent sent
set set set
sew sewed sewn
shake shook shaken
shed shed shed
shine shone shone
shoot shot shot
show showed shown
shrink shrank shrunk
shut shut shut
sing sang sung
sink sank sunk
sit sat sat
sleep slept slept
slide slid slid
sling slung slung
slit slit slit
smell smelt/smelled smelt/smelled
sow sowed sown
speak spoke spoken
speed sped sped
spell spelt/spelled spelt/spelled
spend spent spent
spill spilt/spilled spilt/spilled
spin spun spun
spit spat spat
split split split
spoil spoilt/spoiled spoilt/spoiled
spread spread spread
spring sprang sprung
stand stood stood
steal stole stolen
stick stuck stuck
sting stung stung
stink stank stunk
stride strode stridden
strike struck struck
string strung strung
strive strove striven
swear swore sworn
sweep swept swept
swell swelled swollen
swim swam swum
swing swung swung
take took taken
teach taught taught
tear tore torn
tell told told
think thought thought
throw threw thrown
thrust thrust thrust
tread trod trodden
undergo underwent undergone
understand understood understood
undertake undertook undertaken
undo undid undone
upset upset upset
wake woke woken
wear wore worn
weave wove woven
weep wept wept
win won won
wind wound wound
withdraw withdrew withdrawn
withhold withheld withheld
withstand withstood withstood
wring wrung wrung
write wrote written
`;

// Irregular forms that aren't past tenses: present forms and plurals.
const OTHER = `
am be
is be
are be
has have
does do
men man
women woman
children child
feet foot
teeth tooth
geese goose
mice mouse
people person
lice louse
oxen ox
`;

const irregular = new Map();
for (const line of IRREGULAR_VERBS.split('\n')) {
  const [base, ...rest] = line.split(/\s+/).filter(Boolean);
  if (!base) continue;
  for (const forms of rest) {
    for (const f of forms.split('/')) {
      if (f === base) continue;
      if (!irregular.has(f)) irregular.set(f, []);
      const v = irregular.get(f);
      if (!v.includes(base)) v.push(base);
    }
  }
}
for (const line of OTHER.split('\n')) {
  const [form, base] = line.split(' ');
  if (!base) continue;
  if (!irregular.has(form)) irregular.set(form, []);
  irregular.get(form).push(base);
}

const isVowel = (c) => 'aeiou'.includes(c);

// Bases from regular suffix rules for one word; may include non-words.
function regular(w, out) {
  const strip = (suffix) => (w.endsWith(suffix) ? w.slice(0, w.length - suffix.length) : null);
  const undouble = (stem) => {
    const n = stem.length;
    if (n >= 3 && stem[n - 1] === stem[n - 2] && !isVowel(stem[n - 1])) out.push(stem.slice(0, -1));
  };
  let s;
  if ((s = strip('ies')) !== null) out.push(`${s}y`, `${s}ie`);
  if ((s = strip('ves')) !== null) out.push(`${s}f`, `${s}fe`);
  if ((s = strip('es')) !== null) out.push(s);
  if ((s = strip('s')) !== null && !s.endsWith('s')) out.push(s);
  if ((s = strip('ied')) !== null) out.push(`${s}y`);
  if ((s = strip('ed')) !== null) {
    out.push(s, `${s}e`);
    undouble(s);
    if (s.endsWith('k')) out.push(s.slice(0, -1));
  }
  if ((s = strip('ying')) !== null) out.push(`${s}ie`);
  if ((s = strip('ing')) !== null) {
    out.push(s, `${s}e`);
    undouble(s);
    if (s.endsWith('k')) out.push(s.slice(0, -1));
  }
}

// Possible base forms of `phrase` (already normalised), most likely first, not including
// `phrase` itself. Only the first word is inflected: "gave up" → "give up".
export function bases(phrase) {
  const sp = phrase.indexOf(' ');
  const first = sp < 0 ? phrase : phrase.slice(0, sp);
  const rest = sp < 0 ? null : phrase.slice(sp + 1);
  const firsts = [...(irregular.get(first) || [])];
  regular(first, firsts);
  const out = [];
  for (const f of firsts) {
    if (f.length < 2 || f === first) continue;
    const full = rest === null ? f : `${f} ${rest}`;
    if (!out.includes(full)) out.push(full);
  }
  return out;
}
