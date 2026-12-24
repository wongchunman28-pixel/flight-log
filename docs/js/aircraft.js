// What an aircraft's name says: its maker, its type and its ICAO type code. Flighty exports only the name.

const MAKERS = /^(Airbus|Boeing|Embraer|Bombardier|ATR|De Havilland(?: Canada)?|McDonnell Douglas|COMAC|Sukhoi|Fokker|Saab|British Aerospace|Cessna|Mitsubishi)\s+(.+)$/i;

/** "Boeing 787-9" as its maker and type. The type alone when the maker isn't one of these. */
export function aircraft(name) {
  const [, maker = '', type = name || ''] = MAKERS.exec(name ?? '') ?? [];
  return { maker, type };
}

// Airliners, by ICAO Doc 8643. The first rule that fits wins. In a code, $ stands for what the rule
// caught, or for its entry in the list beside it. A name that leaves the variant open has no code.
const RULES = [
  // Airbus
  [/\bA-?3(19|20|21)(?=.*(?:NEO|LR\b|-2[57]\dN))/, 'A$N'],
  [/\bA-?3(18|19|20|21)(?!\d)/, 'A3$'],
  [/\bA-?330-?([2389])\d\d/, 'A33$'],
  [/\bA-?340-?([2356])\d\d/, 'A34$'],
  [/\bA-?350-?(9|10)\d\d?/, '$', { 9: 'A359', 10: 'A35K' }],
  [/\bA-?380/, 'A388'],
  [/\bA-?310/, 'A310'],
  [/\bA-?300-?(?:[BCF]4-?)?6\d\d/, 'A306'],
  [/\bA-?300-?[BCF][24]/, 'A30B'],
  [/\b(?:A-?220-?|CS)([13])00/, 'BCS$'],
  // Boeing
  [/\b737[ -]?MAX[ -]?(7|8|9|10)(?!\d)|\b737[ -]?MAX[ -]?(8)200/, '$', { 7: 'B37M', 8: 'B38M', 9: 'B39M', 10: 'B3XM' }],
  [/\b737-(7|8|9|10)(?!\w)|\b737-(8)200/, '$', { 7: 'B37M', 8: 'B38M', 9: 'B39M', 10: 'B3XM' }],
  [/\b737-?([2-9])\w\w/, 'B73$'],
  [/\b747-?SP/, 'B74S'],
  [/\b747-?([1-4])\w\w/, 'B74$'],
  [/\b747-?8/, 'B748'],
  [/\b777-?(?:2\w\w ?LR|(?:200)?F\b)/, 'B77L'],
  [/\b777-?3\w\w ?ER/, 'B77W'],
  [/\b777-?([23])\w\w/, 'B77$'],
  [/\b777-?([89])/, 'B77$'],
  [/\b787-?(8|9|10)/, '$', { 8: 'B788', 9: 'B789', 10: 'B78X' }],
  [/\b757-?([23])\w\w/, 'B75$'],
  [/\b767-?([234])\w\w/, 'B76$'],
  [/\b717/, 'B712'],
  [/\b727-?([12])\w\w/, 'B72$'],
  // Embraer. An E175 has a different code for each wing, so it needs the wing named.
  [/\b(?:E|EMBRAER |ERJ-?)?1(75|90|95)[ -]?E2/, '$', { 75: 'E275', 90: 'E290', 95: 'E295' }],
  [/175.*(LONG|SHORT) WING/, '$', { LONG: 'E75L', SHORT: 'E75S' }],
  [/\bERJ[ -]?190-200/, 'E195'],
  [/\b(?:E-?|EMB[ -]?|ERJ[ -]?|EMBRAER )(1[79]0|195)(?!-[2-9]|\d)/, 'E$'],
  [/\b(?:E-?|EMB[ -]?|ERJ[ -]?|EMBRAER )(?:RJ)?145XR/, 'E45X'],
  [/\b(?:E-?|EMB[ -]?|ERJ[ -]?|EMBRAER )(?:RJ)?(120|135|140|145)/, '$', { 120: 'E120', 135: 'E135', 140: 'E135', 145: 'E145' }],
  // Regional jets and propellers
  [/\b(?:CRJ|REGIONAL JET)[ -]?(1000|[1279]00|440|550|70[15])/, '$', { 1000: 'CRJX', 100: 'CRJ1', 200: 'CRJ2', 440: 'CRJ2', 550: 'CRJ7', 700: 'CRJ7', 701: 'CRJ7', 705: 'CRJ9', 900: 'CRJ9' }],
  [/(?:\bDASH[ -]?8|\bDHC-?8|\bQ)[ -]*Q?([1-4])\d\d/, '$', { 1: 'DH8A', 2: 'DH8B', 3: 'DH8C', 4: 'DH8D' }],
  [/\bDHC-?6|TWIN OTTER/, 'DHC6'],
  [/\bATR[ -]?42[ -]([3-6])\d\d/, 'AT4$'],
  [/\bATR[ -]?72.*([56])00/, 'AT7$', { 5: '5', 6: '6' }],
  [/\bATR[ -]?72[ -]20\d/, 'AT72'],
  [/\bATR[ -]?72[ -]21\d(?!A)/, 'AT73'],
  [/\bMD-?(11|8[12378]|90)(?!\d)/, 'MD$'],
  [/\bDC-?10/, 'DC10'],
  [/\bDC-?9-([1-5])\d/, 'DC9$'],
  [/\bFOKKER (?:F-?)?(50|70|100)(?!\d)/, 'F$'],
  [/\bSAAB (?:SF-?)?340/, 'SF34'],
  [/\bSAAB 2000/, 'SB20'],
  [/\bARJ-?21|\bC-?909/, 'AJ27'],
  [/\bC-?919/, 'C919'],
  [/SUPERJET|\bSSJ-?100/, 'SU95'],
  [/\b146-([123])00/, 'B46$'],
  [/\bRJ-?(70|85|100)(?!\d)/, '$', { 70: 'RJ70', 85: 'RJ85', 100: 'RJ1H' }],
  [/\bCESSNA (?:C-?)?208/, 'C208'],
];
// Codes that no rule reads as they stand, for anyone who types the code itself.
const TYPED = /^(A(19N|2[01]N|33[2389]|34[2356]|359|35K|388|306|30B)|BCS[13]|B(3[789]M|3XM|7[1-8]\d|74S|77[LW]|78X|46[123])|E(75[LS]|2[79][05]|45X)|CRJ[1279X]|DH8[A-D]|AT[47]\d|DC9\d|F(50|70|100)|SF34|SB20|AJ27|SU95|RJ1H|C208)$/;

/** The ICAO type code, like B789, or '' when the name doesn't settle it. */
export function icaoType(name) {
  const s = (name ?? '').trim().toUpperCase();
  if (TYPED.test(s)) return s;
  for (const [rule, code, list] of RULES) {
    const m = rule.exec(s);
    if (!m) continue;
    const caught = m.slice(1).find(Boolean) ?? '';
    return code.replace('$', list ? list[caught] : caught);
  }
  return '';
}

/** What a list shows: the code, or else the shortest name that still says what it is. */
export function shortType(name) {
  const { type } = aircraft(name);
  return icaoType(name) || (/[A-Z]|-/i.test(type) ? type : name ?? '');
}
