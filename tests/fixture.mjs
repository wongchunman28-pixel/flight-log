// Invented flights in the shape of a Flighty export. Nobody took these.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const HEADER = ['Date', 'Airline', 'Flight', 'From', 'To', 'Dep Terminal', 'Dep Gate', 'Arr Terminal', 'Arr Gate', 'Canceled', 'Diverted To',
  'Gate Departure (Scheduled)', 'Gate Departure (Actual)', 'Take off (Scheduled)', 'Take off (Actual)', 'Landing (Scheduled)', 'Landing (Actual)', 'Gate Arrival (Scheduled)', 'Gate Arrival (Actual)',
  'Aircraft Type Name', 'Tail Number', 'PNR', 'Seat', 'Seat Type', 'Cabin Class', 'Flight Reason', 'Notes',
  'Flight Flighty ID', 'Airline Flighty ID', 'Departure Airport Flighty ID', 'Arrival Airport Flighty ID', 'Diverted To Airport Flighty ID', 'Aircraft Type Flighty ID'];

const cell = (v) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
export const toCsv = (rows, header = HEADER) => [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))].map((r) => r.map((v) => cell(String(v))).join(',')).join('\n') + '\n';

const plus = (wall, min) => new Date(Date.parse(`${wall}Z`) + min * 60000).toISOString().slice(0, 16);

/** dep and arr are scheduled gate times on each airport's own clock. */
export function flight(id, airline, number, from, to, dep, arr, x = {}) {
  const { depDelay = 0, arrDelay = 0, future = false, ...rest } = x;
  const r = {
    'Date': dep.slice(0, 10), 'Airline': airline, 'Flight': number, 'From': from, 'To': to, 'Canceled': 'false',
    'Gate Departure (Scheduled)': dep, 'Take off (Scheduled)': plus(dep, 15), 'Landing (Scheduled)': plus(arr, -10), 'Gate Arrival (Scheduled)': arr,
    'Flight Flighty ID': id, 'Airline Flighty ID': `al-${airline}`,
  };
  if (!future) {
    Object.assign(r, { 'Gate Departure (Actual)': plus(dep, depDelay), 'Take off (Actual)': plus(dep, depDelay + 18), 'Landing (Actual)': plus(arr, arrDelay - 8), 'Gate Arrival (Actual)': plus(arr, arrDelay) });
  }
  return { ...r, ...rest };
}

const seat = (s, type, cabin, reason) => ({ 'Seat': s, 'Seat Type': type, 'Cabin Class': cabin, 'Flight Reason': reason });
const plane = (type, tail) => ({ 'Aircraft Type Name': type, 'Tail Number': tail.replace('-', '') }); // Flighty leaves the hyphen out

export const SAMPLE = [
  flight('a01', 'EVA', '198', 'TPE', 'NRT', '2022-03-04T08:50', '2022-03-04T13:15', { depDelay: 6, arrDelay: -12, ...seat('23K', 'Window', 'Economy', 'Leisure'), ...plane('Boeing 787-10', 'B-17811'), 'Dep Terminal': '2', 'Dep Gate': 'C6', 'Arr Terminal': '1', 'Arr Gate': '35', 'PNR': 'ZZTEST', 'Notes': 'Fuji on the left, "clear", first snow\nof the season' }),
  flight('a02', 'EVA', '197', 'NRT', 'TPE', '2022-03-09T14:15', '2022-03-09T17:10', { depDelay: 35, arrDelay: 28, ...seat('24K', 'Window', 'Economy', 'Leisure'), ...plane('Boeing 787-10', 'B-17811') }),
  flight('a03', 'CPA', '465', 'TPE', 'HKG', '2022-06-11T11:20', '2022-06-11T13:15', { depDelay: 2, arrDelay: 4, ...seat('11C', 'Aisle', 'Business', 'Business'), ...plane('Airbus A350-900', 'B-LRA') }),
  flight('a04', 'CPA', '251', 'HKG', 'LHR', '2022-06-11T23:05', '2022-06-12T05:40', { depDelay: 70, arrDelay: 95, ...seat('12A', 'Window', 'Business', 'Business'), ...plane('Airbus A350-1000', 'B-LXA') }),
  flight('a05', 'BAW', '304', 'LHR', 'CDG', '2022-06-15T07:20', '2022-06-15T09:40', { depDelay: 12, arrDelay: 9, ...seat('7D', 'Aisle', 'Economy', 'Business'), ...plane('Airbus A320', 'G-EUUA') }),
  flight('a06', 'EVA', '88', 'CDG', 'TPE', '2022-06-19T11:20', '2022-06-20T07:00', { depDelay: 0, arrDelay: -20, ...seat('30A', 'Window', 'Premium Economy', 'Business'), ...plane('Boeing 777-300ER', 'B-16740') }),
  flight('b01', 'EVA', '18', 'TPE', 'SFO', '2023-01-14T19:40', '2023-01-14T15:05', { depDelay: 10, arrDelay: -31, ...seat('45A', 'Window', 'Economy', 'Business'), ...plane('Boeing 777-300ER', 'B-16740'), 'Arr Terminal': 'I', 'Arr Gate': 'G97' }),
  flight('b02', 'UAL', '2210', 'SFO', 'JFK', '2023-01-17T08:00', '2023-01-17T16:35', { depDelay: 140, arrDelay: 151, ...seat('19E', 'Middle', 'Economy', 'Business'), ...plane('Boeing 757-200', 'N12125') }),
  flight('b03', 'EVA', '31', 'JFK', 'TPE', '2023-01-22T01:25', '2023-01-23T06:20', { depDelay: 15, arrDelay: 3, ...seat('46K', 'Window', 'Economy', 'Business'), ...plane('Boeing 777-300ER', 'B-16703') }),
  flight('b04', 'SJX', '800', 'TPE', 'NRT', '2023-04-28T08:35', '2023-04-28T13:00', { depDelay: -4, arrDelay: -9, ...seat('9A', 'Window', 'Economy', 'Leisure'), ...plane('Airbus A330-900neo', 'B-58301') }),
  flight('b05', 'ANA', '993', 'HND', 'OKA', '2023-05-02T08:10', '2023-05-02T10:55', { depDelay: 3, arrDelay: 1, ...seat('28A', 'Window', 'Economy', 'Leisure'), ...plane('Boeing 787-9', 'JA871A') }),
  flight('b06', 'TTW', '231', 'OKA', 'TPE', '2023-05-06T13:20', '2023-05-06T14:00', { depDelay: 41, arrDelay: 38, ...seat('15B', 'Middle', 'Economy', 'Leisure'), ...plane('Airbus A320neo', 'B-50031') }),
  flight('b07', 'SIA', '879', 'TPE', 'SIN', '2023-09-12T17:20', '2023-09-12T22:05', { depDelay: 0, arrDelay: -5, ...seat('17K', 'Window', 'Business', 'Business'), ...plane('Airbus A350-900', '9V-SHA') }),
  flight('b08', 'SIA', '221', 'SIN', 'SYD', '2023-09-13T20:45', '2023-09-14T06:20', { depDelay: 9, arrDelay: 12, ...seat('18A', 'Window', 'Business', 'Business'), ...plane('Airbus A380-800', '9V-SKU') }),
  flight('b09', 'CAL', '52', 'SYD', 'TPE', '2023-09-18T21:55', '2023-09-19T05:20', { depDelay: 20, arrDelay: 6, ...seat('31D', 'Aisle', 'Economy', 'Business'), ...plane('Airbus A350-900', 'B-18901') }),
  flight('c01', 'THY', '25', 'TPE', 'IST', '2024-02-10T21:35', '2024-02-11T05:20', { depDelay: 25, arrDelay: 14, ...seat('22A', 'Window', 'Economy', 'Leisure'), ...plane('Boeing 777-300ER', 'TC-JJE') }),
  flight('c02', 'THY', '1937', 'IST', 'LHR', '2024-02-11T08:05', '2024-02-11T09:15', { depDelay: 5, 'Diverted To': 'LGW', 'Gate Arrival (Actual)': '2024-02-11T10:20', 'Landing (Actual)': '2024-02-11T10:08', ...seat('14F', 'Window', 'Economy', 'Leisure'), ...plane('Airbus A321neo', 'TC-LSA') }),
  flight('c03', 'EVA', '68', 'LHR', 'TPE', '2024-02-20T21:35', '2024-02-21T21:15', { depDelay: 8, arrDelay: 16, ...seat('47K', 'Window', 'Economy', 'Leisure'), ...plane('Boeing 777-300ER', 'B-16740') }),
  flight('c04', 'EVA', '198', 'TPE', 'NRT', '2024-04-03T08:50', '2024-04-03T13:15', { future: true, 'Canceled': 'true', ...seat('20A', 'Window', 'Economy', 'Business') }),
  flight('c05', 'EVA', '198', 'TPE', 'NRT', '2024-04-04T08:50', '2024-04-04T13:15', { depDelay: 50, arrDelay: 47, ...seat('20A', 'Window', 'Economy', 'Business'), ...plane('Boeing 787-10', 'B-17811') }),
  flight('c06', 'JAL', '97', 'HND', 'TSA', '2024-04-08T08:45', '2024-04-08T11:35', { depDelay: 0, arrDelay: -8, ...seat('5H', 'Aisle', 'Business', 'Business'), ...plane('Boeing 787-8', 'JA840J') }),
  flight('d01', 'CPA', '469', 'TPE', 'HKG', '2025-10-02T14:40', '2025-10-02T16:40', { depDelay: 5, arrDelay: 2, ...seat('40A', 'Window', 'Economy', 'Leisure'), ...plane('Airbus A330-300', 'B-LAX') }),
  flight('d02', 'CPA', '408', 'HKG', 'TPE', '2025-10-06T19:10', '2025-10-06T21:00', { depDelay: 30, arrDelay: 22, ...seat('41A', 'Window', 'Economy', 'Leisure'), ...plane('Airbus A330-300', 'B-LAX') }),
  flight('e01', 'EVA', '192', 'TSA', 'HND', '2026-05-01T07:20', '2026-05-01T11:15', { depDelay: 0, arrDelay: -6, ...seat('8K', 'Window', 'Business', 'Leisure'), ...plane('Boeing 787-9', 'B-17881') }),
  flight('e02', 'EVA', '189', 'HND', 'TSA', '2026-05-06T12:45', '2026-05-06T15:20', { depDelay: 22, arrDelay: 18, ...seat('8K', 'Window', 'Business', 'Leisure'), ...plane('Boeing 787-9', 'B-17881') }),
  flight('z01', 'EVA', '12', 'TPE', 'LAX', '2099-02-01T19:20', '2099-02-01T14:20', { future: true, ...seat('9A', 'Window', 'Business', 'Leisure') }),
];

/** Many flights, for checking speed. */
export const many = (n) => Array.from({ length: n }, (_, i) => {
  const [from, to, h] = [['TPE', 'NRT', 4], ['NRT', 'TPE', 2], ['TPE', 'HKG', 2], ['HKG', 'LHR', 7], ['LHR', 'JFK', 3], ['JFK', 'SFO', 4], ['SFO', 'SYD', 38], ['SYD', 'SIN', 6], ['SIN', 'TPE', 5]][i % 9];
  const dep = plus('2008-01-01T06:00', i * 9000);
  return flight(`m${i}`, ['EVA', 'CPA', 'BAW', 'UAL', 'SIA'][i % 5], String(100 + (i % 300)), from, to, dep, plus(dep, h * 60), { depDelay: (i * 7) % 50, arrDelay: ((i * 13) % 90) - 25 });
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) writeFileSync(new URL('./FlightyExport-2026-12-24.csv', import.meta.url), toCsv(SAMPLE));
