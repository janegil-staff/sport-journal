// apps/api/src/services/journalPdf.js
// Writes the full journal or the access log as a PDF, straight to the answer.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { MEDICINE_FIELDS } from '../models/Item.js';
import { decrypt, decryptBytes } from '../lib/crypto.js';
import { renderPage } from './fileContent.js';
import { decryptJson, presentItem, presentNote } from './journal.js';
import { storage } from './storage.js';

// Covers Norwegian and other European names, which the built-in PDF fonts don't
const fonts = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
const MARGIN = 50;
const DANGER = '#B3261E';
const MUTED = '#546871';
const TEXT = '#12262F';

// about: who it concerns, at the bottom of every page
function startDocument(output, { title, about, made, texts }) {
  const { t } = texts;
  // PDF/A: fonts and colours are inside the file, so it can be read in many years
  const pdf = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    autoFirstPage: false,
    info: { Title: title },
    pdfVersion: '1.7',
    subset: 'PDF/A-2b',
  });
  pdf.registerFont('normal', join(fonts, 'DejaVuSans.ttf'));
  pdf.registerFont('bold', join(fonts, 'DejaVuSans-Bold.ttf'));

  let number = 0;
  pdf.on('pageAdded', () => {
    number += 1;
    const { bottom } = pdf.page.margins;
    pdf.page.margins.bottom = 0; // The footer is below the normal margin
    pdf
      .font('normal')
      .fontSize(8)
      .fillColor(MUTED)
      .text(
        `${t('CONFIDENTIAL')} · ${about} · ${t('PAGE', { page: number })}`,
        MARGIN,
        pdf.page.height - 34,
        { width: pdf.page.width - 2 * MARGIN, align: 'center', lineBreak: false }
      );
    pdf.page.margins.bottom = bottom;
    pdf.fillColor(TEXT).fontSize(10);
    pdf.x = MARGIN;
    pdf.y = MARGIN;
  });
  pdf.pipe(output);
  pdf.addPage();
  pdf.font('bold').fontSize(20).text(title);
  pdf.font('normal').fontSize(9).fillColor(MUTED).text(made).fillColor(TEXT).moveDown();
  return pdf;
}

const width = (pdf) => pdf.page.width - 2 * MARGIN;
const left = (pdf) => pdf.page.height - pdf.page.margins.bottom - pdf.y;

function needSpace(pdf, height) {
  if (left(pdf) < height) pdf.addPage();
}

function heading(pdf, text, size = 14) {
  needSpace(pdf, 70);
  pdf.moveDown(0.6).font('bold').fontSize(size).fillColor(TEXT).text(text, MARGIN).moveDown(0.3);
}

function row(pdf, label, value) {
  if (!value) return;
  needSpace(pdf, 34);
  pdf.font('normal').fontSize(8.5).fillColor(MUTED).text(label, MARGIN);
  pdf.fontSize(10).fillColor(TEXT).text(value).moveDown(0.35);
}

const small = (pdf, text, color = MUTED) =>
  pdf.font('normal').fontSize(8.5).fillColor(color).text(text, MARGIN).fillColor(TEXT).moveDown(0.4);

const aboutPatient = ({ name, birthDate }, { day }) => `${name}, ${day(birthDate)}`;

async function addFile(pdf, file, { t, time }) {
  const { caption, name } = decryptJson(file.info);
  // Documents start on their own page, so they are as large as possible
  if (file.kind === 'PDF') pdf.addPage();
  else needSpace(pdf, 370);
  pdf.font('bold').fontSize(10).text(caption || name || t('FILES'), MARGIN);
  small(pdf, t('FILE_BY', { date: time(file.addedAt), name: file.addedByName }));

  let bytes;
  try {
    bytes = decryptBytes(await storage.load(file.path), file._id);
  } catch {
    small(pdf, t('FILE_MISSING'), DANGER);
    return;
  }
  for (let page = 1; page <= file.pages; page += 1) {
    try {
      const { jpeg } = await renderPage(file.kind, bytes, page);
      const { data, info } = await sharp(jpeg)
        .resize(1600, 2300, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      if (page > 1 || left(pdf) < 320) pdf.addPage();
      if (file.pages > 1) small(pdf, t('FILE_PAGE', { page, pages: file.pages }));
      const space = Math.min(left(pdf) - 15, file.kind === 'PDF' ? Infinity : 420);
      const scale = Math.min(width(pdf) / info.width, space / info.height);
      const top = pdf.y;
      pdf.image(data, MARGIN, top, { width: info.width * scale, height: info.height * scale });
      // The library doesn't move past an image by itself
      pdf.x = MARGIN;
      pdf.y = top + info.height * scale + 12;
    } catch {
      small(pdf, t('FILE_MISSING'), DANGER);
    }
  }
}

function addNote(pdf, note, texts, earlier) {
  const { t, time } = texts;
  const { content } = note;
  const date = time(note.consultationAt);
  heading(pdf, earlier ? t('NOTE_EARLIER', { version: note.version, date }) : t('NOTE', { date }), earlier ? 10.5 : 12);
  if (!note.intact) small(pdf, t('BROKEN'), DANGER);
  row(pdf, t('REASON'), note.reason);
  row(pdf, t('PLACE'), content.place);
  row(pdf, t('CONTACT_TYPE'), content.contact && t(`CONTACT_${content.contact}`));
  row(pdf, t('HISTORY'), content.history);
  row(pdf, t('FINDINGS'), content.findings);
  row(pdf, t('ASSESSMENT'), content.assessment);
  row(pdf, t('DIAGNOSIS'), [content.diagnosis, content.diagnosisCode].filter(Boolean).join(' · '));
  row(pdf, t('PLAN'), content.plan);
  small(
    pdf,
    t('SIGNED', {
      date: time(note.signedAt),
      name: note.authorName,
      hpr: note.authorHpr,
      federation: note.federation,
      team: note.team,
      event: note.event,
    })
  );
}

// person: the patient as shown in the app. notes: every version, newest consultation first.
export async function writeJournal(output, { person, teams, federation, blocks, items, notes, files, by, purpose, texts }) {
  const { t, time, day } = texts;
  const made = t('MADE', { date: time(new Date()), name: by, purpose: t(`PURPOSE_${purpose}`) });
  const pdf = startDocument(output, { title: t('JOURNAL'), about: aboutPatient(person, texts), made, texts });

  heading(pdf, t('PATIENT'));
  row(pdf, t('NAME'), person.name);
  row(pdf, t('BIRTH_DATE'), day(person.birthDate));
  row(pdf, t('ID_NUMBER'), person.idNumber);
  row(pdf, t('FEDERATION'), federation);
  row(pdf, t('TEAMS'), teams.join(', '));
  row(pdf, t('CLUB'), person.club);
  if (person.phone || person.email) {
    heading(pdf, t('CONTACT'), 12);
    row(pdf, t('PHONE'), person.phone);
    row(pdf, t('EMAIL'), person.email);
  }
  if (Object.values(person.guardian).some(Boolean)) {
    heading(pdf, t('GUARDIAN'), 12);
    row(pdf, t('NAME'), person.guardian.name);
    row(pdf, t('RELATION'), person.guardian.relation);
    row(pdf, t('PHONE'), person.guardian.phone);
    row(pdf, t('EMAIL'), person.guardian.email);
  }

  if (Object.values(person.regularDoctor).some(Boolean)) {
    heading(pdf, t('REGULAR_DOCTOR'), 12);
    row(pdf, t('NAME'), person.regularDoctor.name);
    row(pdf, t('OFFICE'), person.regularDoctor.office);
    row(pdf, t('PHONE'), person.regularDoctor.phone);
  }

  for (const type of ['CAVE', 'MEDICATION', 'RESERVATION', 'CONSENT', 'REFUSAL', 'RETENTION']) {
    heading(pdf, t(type));
    const own = items.filter((item) => item.type === type).map(presentItem);
    if (!own.length) small(pdf, t('NONE'));
    for (const item of own) {
      needSpace(pdf, 45);
      pdf.font('bold').fontSize(10).text(item.name, MARGIN);
      const medicine = MEDICINE_FIELDS.filter((field) => item[field]).map((field) => `${t(`MEDICINE_${field}`)}: ${item[field]}`);
      for (const line of [...medicine, item.details].filter(Boolean)) pdf.font('normal').text(line);
      const ended = item.endedAt ? ` ${t('ENDED', { date: time(item.endedAt) })}.` : '';
      small(pdf, `${t('ITEM_BY', { date: time(item.addedAt), name: item.addedByName })}.${ended}`);
    }
  }

  // So whoever receives the journal also respects what the patient asked for
  if (blocks.length) {
    heading(pdf, t('BLOCKS'));
    for (const { note, everyone, wish, addedAt, addedByName } of blocks) {
      const found = notes.find(([newest]) => note?.equals(newest.root));
      const what = note ? t('BLOCK_NOTE', { date: found ? time(found[0].consultationAt) : '–' }) : t('BLOCK_ALL');
      needSpace(pdf, 45);
      pdf.font('bold').fontSize(10).text(what, MARGIN);
      pdf.font('normal').text(`${t(everyone ? 'BLOCK_EVERYONE' : 'BLOCK_SOME')} ${decrypt(wish)}`);
      small(pdf, `${t('ITEM_BY', { date: time(addedAt), name: addedByName })}.`);
    }
  }

  heading(pdf, t('NOTES'));
  if (!notes.length) small(pdf, t('NONE'));
  for (const versions of notes) {
    const [newest, ...earlier] = versions;
    const attached = files.filter((file) => file.note?.equals(newest.root));
    addNote(pdf, presentNote(newest, attached), texts, false);
    for (const file of attached) await addFile(pdf, file, texts);
    for (const version of earlier) addNote(pdf, presentNote(version, attached), texts, true);
  }

  const loose = files.filter((file) => !file.note);
  if (loose.length) heading(pdf, t('FILES'));
  for (const file of loose) await addFile(pdf, file, texts);
  pdf.end();
}

export async function writeAccessLog(output, { patient, federation, entries, describe, by, purpose, texts }) {
  const { t, time } = texts;
  const made = t('MADE', { date: time(new Date()), name: by, purpose: t(`PURPOSE_${purpose}`) });
  const pdf = startDocument(output, { title: t('ACCESS_LOG'), about: aboutPatient(patient, texts), made, texts });
  row(pdf, t('FEDERATION'), federation);

  const columns = [
    [t('TIME'), 95],
    [t('WHO'), 105],
    [t('BASIS'), 125],
    [t('EVENT'), 170],
  ];
  const line = (values, font) => {
    pdf.font(font).fontSize(8.5);
    const height = Math.max(...values.map((value, i) => pdf.heightOfString(value, { width: columns[i][1] - 8 })));
    needSpace(pdf, height + 10);
    pdf.font(font).fontSize(8.5).fillColor(TEXT);
    const { y } = pdf;
    let x = MARGIN;
    values.forEach((value, i) => {
      pdf.text(value, x, y, { width: columns[i][1] - 8 });
      x += columns[i][1];
    });
    pdf.x = MARGIN;
    pdf.y = y + height + 6;
    pdf.moveTo(MARGIN, pdf.y - 3).lineTo(MARGIN + width(pdf), pdf.y - 3).lineWidth(0.5).strokeColor('#C9D4D8').stroke();
  };

  pdf.moveDown(0.5);
  line(columns.map(([title]) => title), 'bold');
  let any = false;
  for await (const entry of entries) {
    any = true;
    const purposeText = entry.details?.purpose ? ` (${t(`PURPOSE_${entry.details.purpose}`)})` : '';
    const event = [t(`ACTION_${entry.action}`) + purposeText, ...describe(entry)].join('\n');
    line([time(entry.at), entry.actorName ?? '–', entry.basis ?? '–', event], 'normal');
  }
  if (!any) small(pdf, t('EMPTY_LOG'));
  pdf.end();
}

function describeItem(item) {
  const { name, details, substance, strength, dose, indication } = presentItem(item);
  const more = [substance, strength, dose, indication, details].filter(Boolean).join(', ');
  return more ? `${name} (${more})` : name;
}

function sheetLines({ patient, items, blocked }, { t, day }) {
  const { name, birthDate, phone, guardian, regularDoctor } = patient;
  const lines = [{ text: `${name}, ${day(birthDate)}`, font: 'bold', size: 12 }];
  const add = (label, parts) => {
    const value = parts.filter(Boolean).join(', ');
    if (value) lines.push({ text: `${t(label)}: ${value}` });
  };
  if (blocked) {
    lines.push({ text: t('SHEET_BLOCKED'), font: 'bold', color: DANGER });
  } else {
    const cave = items.filter(({ type }) => type === 'CAVE').map(describeItem);
    if (cave.length) lines.push({ text: `${t('CAVE')}: ${cave.join('; ')}`, font: 'bold', color: DANGER });
    else add('CAVE', [t('SHEET_NONE')]);
    const medicines = items.filter(({ type }) => type === 'MEDICATION').map(describeItem);
    add('MEDICATION', [medicines.join('; ') || t('SHEET_NONE')]);
  }
  add('PHONE', [phone]);
  add('GUARDIAN', [guardian?.name, guardian?.relation, guardian?.phone]);
  add('REGULAR_DOCTOR', [regularDoctor?.name, regularDoctor?.office, regularDoctor?.phone]);
  return lines;
}

// The most important things about several patients, for when there is no internet
export function writeEmergencySheet(output, { team, event, federation, people, by, texts }) {
  const { t, time } = texts;
  const made = t('MADE', { date: time(new Date()), name: by, purpose: t('PURPOSE_OFFLINE') });
  const about = `${team}, ${event}`;
  const pdf = startDocument(output, { title: t('SHEET'), about, made, texts });
  pdf.font('bold').fontSize(11).text(`${federation}, ${about}`, MARGIN);
  small(pdf, t('SHEET_CARE'));

  const page = pdf.page.height - 2 * MARGIN;
  for (const entry of people) {
    const lines = sheetLines(entry, texts);
    const style = ({ font = 'normal', size = 10, color = TEXT }) => pdf.font(font).fontSize(size).fillColor(color);
    const height = lines.reduce((sum, line) => sum + style(line).heightOfString(line.text, { width: width(pdf) }) + 3, 18);
    // A patient is never split between two pages, unless there is more than a page
    if (height > left(pdf) && height < page) pdf.addPage();
    const top = pdf.y + 5;
    pdf.moveTo(MARGIN, top).lineTo(MARGIN + width(pdf), top).lineWidth(0.5).strokeColor('#C9D4D8').stroke();
    pdf.y = top + 6;
    for (const line of lines) {
      style(line).text(line.text, MARGIN, pdf.y, { width: width(pdf) });
      pdf.y += 3;
    }
  }
  pdf.end();
}
