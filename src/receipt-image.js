import qrcode from 'qrcode-generator';

const ink = '#191520';
const muted = '#554e61';
const purple = '#b189f6';
const deep = '#5720a6';
const lime = '#e2f996';
const paper = '#f1e9ff';
const white = '#fff';
const display = '"Bricolage Grotesque Variable", sans-serif';
const body = '"DM Sans Variable", sans-serif';
const mono = 'Consolas, "Liberation Mono", monospace';
const width = 760;
const left = 62;
const right = width - left;
const scale = 2;

function wrap(ctx, input, maxWidth) {
  const title = input.replace(/[\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ');
  const lines = [];
  let current = '';
  for (const word of title.split(' ')) {
    const next = current ? current + ' ' + word : word;
    if (ctx.measureText(next).width <= maxWidth) { current = next; continue; }
    if (current) lines.push(current);
    current = '';
    for (const char of word) {
      if (ctx.measureText(current + char).width > maxWidth) { lines.push(current); current = ''; }
      current += char;
    }
  }
  return [...lines, current];
}

function drawCode(ctx, url, x, y) {
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  const count = code.getModuleCount();
  const cell = Math.floor(132 * scale / (count + 8)) / scale;
  const start = Math.floor((132 - count * cell) / 2);
  ctx.fillStyle = white;
  ctx.fillRect(x, y, 132, 132);
  ctx.fillStyle = ink;
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) ctx.fillRect(x + start + column * cell, y + start + row * cell, cell, cell);
    }
  }
}

export function drawReceipt(canvas, receipt) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image export is unavailable in this browser.');
  const { last, transfers, network } = receipt;
  const rows = [
    ['Project', receipt.project], ['Milestone', receipt.milestone],
    ['Client', receipt.client], ['Freelancer', receipt.freelancer],
    ['Escrow', receipt.escrow], ['USDC token', receipt.token],
  ].map(([label, value], index) => {
    const font = index < 2 ? '750 20px ' + body : '500 17px ' + mono;
    ctx.font = font;
    const lines = wrap(ctx, value, right - left - 140);
    return { label, font, lines, height: 46 + (lines.length - 1) * 26 };
  });
  const activity = 383 + rows.reduce((sum, row) => sum + row.height, 0);
  const footer = activity + 66 + transfers.length * 113;
  const height = footer + 208;
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';
  function box(x, y, w, h, fill, border = 0) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (border) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = border;
      ctx.strokeRect(x, y, w, h);
    }
  }
  function text(value, x, y, font, color = ink, align = 'left', max = right - left) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, max);
  }
  function line(x1, y1, x2, y2, color = ink, weight = 2, dashed = false) {
    ctx.beginPath();
    ctx.setLineDash(dashed ? [8, 7] : []);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = weight;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function circle(x, y, radius, fill, border = 0) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (border) { ctx.lineWidth = border; ctx.strokeStyle = ink; ctx.stroke(); }
  }

  // Paper, hard shadow and a vector version of the Milestone mark.
  box(0, 0, width, height, paper);
  box(32, 32, width - 48, height - 48, ink);
  box(24, 24, width - 48, height - 48, white, 3);
  box(24, 24, width - 48, 98, purple, 3);
  box(left, 49, 48, 48, ink);
  box(left + 3, 52, 42, 42, purple);
  for (let i = 0; i < 3; i++) box(left + 9 + i * 10, 74 - i * 9, 10, 11 + i * 9, ink);
  box(left + 9, 85, 30, 4, lime);
  box(left + 33, 59, 4, 4, white);
  text('Milestone.', 122, 75, '800 39px ' + display);
  box(right - 154, 55, 154, 36, white, 2);
  circle(right - 135, 73, 5, network === 'mainnet' ? lime : '#ffcc6b', 1.5);
  text(receipt.arcLabel.toUpperCase(), right - 68, 74, '850 15px ' + body, ink, 'center', 117);

  text(last.title.toUpperCase() + ' RECEIPT', left, 165, '900 16px ' + body, deep);
  text('MS-' + receipt.reference, right, 165, '600 16px ' + mono, muted, 'right');
  const amountFont = '800 66px ' + display;
  ctx.font = amountFont;
  const amountWidth = Math.min(ctx.measureText(receipt.amount).width, 349);
  text(receipt.amount, left, 226, amountFont, ink, 'left', amountWidth);
  text('USDC', left + amountWidth + 12, 237, '800 27px ' + display, deep);
  const statusColor = { Paid: lime, Funded: '#ffde8c', Refunded: '#ffc6db' }[last.name];
  ctx.save();
  ctx.translate(right - 80, 225);
  ctx.rotate(-0.06);
  box(-77, -21, 160, 48, ink);
  box(-80, -24, 160, 48, statusColor, 2.5);
  circle(-55, 0, 11, ink);
  line(-60, 0, -56, 4, white, 2.5);
  line(-56, 4, -49, -4, white, 2.5);
  text(last.status.toUpperCase(), 14, 1, '900 19px ' + body, ink, 'center', 108);
  ctx.restore();
  text(last.date, left, 287, '650 17px ' + body, muted);
  text('Project #' + receipt.projectId + '   /   Milestone ' + receipt.milestoneNumber, right, 287, '700 17px ' + body, muted, 'right', 305);
  line(40, 322, width - 40, 322, ink, 2, true);
  for (const x of [24, width - 24]) circle(x, 322, 11, paper, 2.5);

  let y = 343;
  for (const row of rows) {
    text(row.label, left, y + 23, '650 17px ' + body, muted);
    row.lines.forEach((value, i) => text(value, right, y + 23 + i * 26, row.font, ink, 'right', right - left - 140));
    y += row.height;
    line(left, y, right, y, '#e4deeb', 1);
  }

  text('Transaction history', left, activity, '800 27px ' + display);
  text('CHAIN ID  ' + receipt.arcId, right, activity, '800 14px ' + body, deep, 'right');
  y = activity + 54;
  transfers.forEach((transfer, i) => {
    if (i < transfers.length - 1) line(left + 9, y, left + 9, y + 113, '#af9dc7', 2);
    circle(left + 9, y, 8, i ? statusColor : purple, 2);
    text(transfer.name + '  ·  ' + transfer.route, left + 32, y, '800 19px ' + body);
    text(transfer.date, right, y, '650 16px ' + body, muted, 'right');
    text('Block ' + transfer.block + '   /   ' + receipt.amount + ' USDC', left + 32, y + 29, '700 16px ' + body, deep);
    text(transfer.hash, left + 32, y + 56, '500 15px ' + mono, ink, 'left', right - left - 32);
    y += 113;
  });

  box(24, footer, width - 48, 184, '#f7f2ff', 3);
  drawCode(ctx, last.url, left, footer + 26);
  box(right - 34, footer + 42, 34, 34, purple, 2);
  line(right - 24, footer + 66, right - 10, footer + 52);
  line(right - 23, footer + 52, right - 10, footer + 52);
  line(right - 10, footer + 51, right - 10, footer + 65);
  text('Verify on Arc Explorer', 219, footer + 58, '800 25px ' + display);
  text('Scan to open the ' + (last.name === 'Paid' ? 'payout' : last.name === 'Funded' ? 'funding' : 'refund') + ' transaction.', 219, footer + 91, '600 17px ' + body, muted);
  text(network === 'testnet' ? 'TESTNET  /  Test USDC only' : receipt.explorer, 219, footer + 126, '800 16px ' + body, deep);
}

export async function receiptImage(receipt) {
  const canvas = document.createElement('canvas');
  if (document.fonts) {
    const titles = receipt.project + ' ' + receipt.milestone;
    await Promise.allSettled([document.fonts.load('800 39px ' + display), document.fonts.load('750 20px ' + body, titles)]);
  }
  drawReceipt(canvas, receipt);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Could not create a PNG. Please try again.'));
  }, 'image/png'));
}
