// Builds the PDF a student can hand to the DOAA office once a petition reaches its goal.
// It never contains a signer's name, handle or email — only totals, group breakdowns (groups
// smaller than MIN_GROUP are folded into "Other") and anonymous comments.
import PDFDocument from 'pdfkit';

export const MIN_GROUP = 10;

// Built-in PDF fonts only cover Latin-1, so map the common extras and drop the rest (emoji).
export function pdfSafe(text) {
  return String(text ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\n\r\t\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

/** Folds groups below MIN_GROUP into "Other" so no small group of signers can be singled out. */
export function foldSmallGroups(rows) {
  const out = [];
  let other = 0;
  for (const r of rows) {
    if (!r.label || r.count < MIN_GROUP) other += r.count;
    else out.push(r);
  }
  out.sort((a, b) => b.count - a.count);
  if (other) out.push({ label: 'Other / not stated', count: other });
  return out;
}

const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function buildPetitionReport({ petition, appName, total, firstAt, lastAt, byYear, byHostel, comments, verifyUrl, generatedAt = new Date() }) {
  const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: pdfSafe(petition.title), Author: appName } });
  const ink = '#1a1a1b';
  const soft = '#576f76';
  const W = doc.page.width - 112;

  const heading = (t) => doc.moveDown(1).font('Helvetica-Bold').fontSize(12).fillColor(ink).text(pdfSafe(t)).moveDown(0.3);
  const para = (t, opts = {}) => doc.font('Helvetica').fontSize(10.5).fillColor(ink).text(pdfSafe(t), { lineGap: 2, ...opts });

  doc.font('Helvetica').fontSize(9).fillColor(soft).text(`${appName} - student petition report`, { align: 'left' });
  doc.text(`Generated ${fmtDate(generatedAt)}`, { align: 'right' }).moveDown(1.2);

  doc.font('Helvetica-Bold').fontSize(20).fillColor(ink).text(pdfSafe(petition.title), { lineGap: 2 });
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(11).text('What students are asking for');
  para(petition.ask);

  // Big number box
  doc.moveDown(1);
  const y = doc.y;
  doc.roundedRect(56, y, W, 64, 6).fillAndStroke('#f6f7f8', '#dfe3e6');
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(26).text(total.toLocaleString('en-IN'), 72, y + 12);
  doc.font('Helvetica').fontSize(10.5).fillColor(soft)
    .text(`verified Thapar students signed between ${fmtDate(firstAt)} and ${fmtDate(lastAt)}`, 72, y + 42, { width: W - 32 });
  doc.x = 56;
  doc.y = y + 76;

  if (petition.body) {
    heading('Why this matters');
    para(petition.body);
  }

  heading('How signatures were verified');
  para(
    `Every signature comes from a separate account verified with a one-time code sent to an @thapar.edu email address. ` +
      `Each account can sign once. To protect students, this report contains no names, handles or email addresses, ` +
      `and groups with fewer than ${MIN_GROUP} signers are combined under "Other".`,
  );

  const table = (title, rows) => {
    heading(title);
    for (const r of rows) {
      const pct = total ? Math.round((r.count / total) * 100) : 0;
      const rowY = doc.y;
      doc.font('Helvetica').fontSize(10.5).fillColor(ink).text(pdfSafe(r.label), 56, rowY, { width: W - 120 });
      doc.text(`${r.count.toLocaleString('en-IN')}  (${pct}%)`, 56, rowY, { width: W, align: 'right' });
      doc.moveDown(0.25);
    }
    doc.x = 56;
  };
  if (byYear.length) table('Signers by year', byYear);
  if (byHostel.length) table('Signers by hostel', byHostel);

  if (comments.length) {
    heading('What signers said (anonymous)');
    for (const c of comments) {
      para(`"${c}"`, { indent: 10 });
      doc.moveDown(0.3);
    }
  }

  heading('Check this report');
  para(`Anyone can confirm the current signature count and status of this petition at:`);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0045ac').text(verifyUrl, { link: verifyUrl, underline: true });
  doc.font('Helvetica').fontSize(10.5).fillColor(ink).text(`Verification code: ${petition.verifyCode}`);

  doc.end();
  return doc;
}
