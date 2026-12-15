// Tiny synthetic workbooks for the importer tests. No input files or dependencies.
import { writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function zip(files) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [path, xml] of Object.entries(files)) {
    const name = Buffer.from(path),
      data = Buffer.from(xml);
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(~crc >>> 0, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += header.length + name.length + data.length;
  }
  const end = Buffer.alloc(22),
    directory = Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);
  for (const i of [8, 10]) end.writeUInt16LE(central.length / 2, i);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const options = ['06-start', '07-append', '08-conflict', '09-staff', '10-replace', '11-custom'];
export function sampleBook(name) {
  if (!options.includes(name)) throw Error('Unknown sample');
  const append = name === '07-append',
    replaced = name === '10-replace',
    custom = name === '11-custom',
    staff = name === '09-staff';
  const date = append ? '2027-02-11' : replaced ? '2027-03-11' : '2027-02-10';
  const people = append ? ['Оператор 02', 'Оператор 01'] : [replaced ? 'Оператор 03' : 'Оператор 01'];
  const dep = 'Север';
  const tabs = {
    [custom ? 'Команда' : 'Персонал']: [
      ['Отдел', 'Статус', custom ? 'Оператор' : 'ФИО', 'Ставка'],
      ...people.map((p) => [dep, 'Активен', p, staff ? 400 : 350]),
    ],
  };
  if (!staff) {
    tabs.График = [
      [
        'Отдел',
        'ФИО',
        'Дата',
        'Статус',
        'Начало смены',
        'Окончание смены',
        'Начало перерыва',
        'Окончание перерыва',
      ],
      ...people.map((p, i) =>
        name === '08-conflict'
          ? [dep, p, date, 'Больничный']
          : [dep, p, date, 'Рабочая смена', '09:00', '12:00', i ? '10:30' : '10:00', i ? '11:00' : '10:30'],
      ),
    ];
    tabs.Нормативы = [
      ['Дата', 'Норматив', 'Отдел'],
      [date, 2, dep],
    ];
    if (!replaced)
      tabs.Прогноз = [
        ['Отдел', 'Дата', 'Час', 'Звонки'],
        ...['09:00', '10:00', '11:00'].map((h) => [dep, date, h, 10]),
      ];
  }
  const ns = 'http://schemas.openxmlformats.org/',
    rel = ns + 'officeDocument/2006/relationships',
    sheet = ns + 'spreadsheetml/2006/main';
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const relationships = (rows) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships">' +
    rows
      .map(([t, path], i) => `<Relationship Id="r${i + 1}" Type="${rel}/${t}" Target="${path}"/>`)
      .join('') +
    '</Relationships>';
  const entries = Object.entries(tabs);
  const files = {
    '_rels/.rels': relationships([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets>${entries.map(([label], i) => `<sheet name="${label}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relationships(
      entries.map((_, i) => ['worksheet', 'worksheets/sheet' + (i + 1) + '.xml']),
    ),
    '[Content_Types].xml': `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/>${entries.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${types}worksheet+xml"/>`).join('')}</Types>`,
  };
  for (const [i, [, rows]] of entries.entries()) {
    const content = rows
      .map(
        (row, j) =>
          `<row r="${j + 1}">${row
            .map((v, k) => {
              const ref = String.fromCharCode(65 + k) + (j + 1);
              return typeof v === 'number'
                ? `<c r="${ref}"><v>${v}</v></c>`
                : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
            })
            .join('')}</row>`,
      )
      .join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet xmlns="${sheet}"><cols><col min="1" max="8" width="24" customWidth="1"/></cols><sheetData>${content}</sheetData></worksheet>`;
  }
  return zip(files);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of options) {
    const path = new URL('./acceptance/' + name + '.xlsx', import.meta.url);
    if (!existsSync(path)) writeFileSync(path, sampleBook(name), { flag: 'wx' });
  }
  console.log('Готово · wfm-node/examples/acceptance');
}
