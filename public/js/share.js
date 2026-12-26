// Share card: a 1200×630 PNG drawn on a canvas in the browser (no server, no dependencies).
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", "Noto Sans KR", sans-serif';

function wrap(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = '';
  for (const ch of String(text)) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      lines.push(line);
      line = ch.trim() ? ch : '';
      if (lines.length === maxLines) break;
    } else line += ch;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && lines.join('').length < String(text).length) lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  return lines;
}

/**
 * card: { kicker, title, verdict, rows: [{ name, a, b }], aLabel, bLabel, stat, url }
 * a/b are 0–1. b is optional (comparison bar).
 */
export function drawCard(card) {
  const W = 1200, H = 630;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#0f1420'; x.fillRect(0, 0, W, H);
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(37,125,224,.30)'); g.addColorStop(1, 'rgba(0,184,148,.10)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  x.fillStyle = '#9fb3d1'; x.font = `600 26px ${FONT}`; x.fillText(card.kicker || 'AI 추천 성적표', 64, 78);
  x.fillStyle = '#ffffff'; x.font = `800 54px ${FONT}`;
  x.fillText(card.title, 64, 148);
  x.font = `700 34px ${FONT}`; x.fillStyle = '#e6edf7';
  wrap(x, card.verdict, 600, 4).forEach((l, i) => x.fillText(l, 64, 218 + i * 48));
  if (card.stat) { x.font = `600 26px ${FONT}`; x.fillStyle = '#9fb3d1'; x.fillText(card.stat, 64, 438); }

  // bars
  const bx = 720, bw = 400, top = 120, rowH = Math.min(64, 400 / Math.max(1, card.rows.length));
  x.font = `600 22px ${FONT}`;
  card.rows.forEach((r, i) => {
    const y = top + i * rowH;
    x.fillStyle = '#c9d6ea'; x.fillText(r.name, bx, y);
    const track = (yy, v, color) => {
      x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(bx, yy, bw, 12);
      x.fillStyle = color; x.fillRect(bx, yy, Math.max(3, (v ?? 0) * bw), 12);
    };
    track(y + 10, r.a, '#4d9bff');
    if (card.rows.some((q) => q.b != null)) track(y + 26, r.b, '#ff8a50');
    x.fillStyle = '#ffffff'; x.textAlign = 'right';
    x.fillText(`${Math.round((r.a ?? 0) * 100)}%${r.b != null ? ` · ${Math.round(r.b * 100)}%` : ''}`, bx + bw, y);
    x.textAlign = 'left';
  });
  if (card.aLabel) {
    const ly = top + card.rows.length * rowH + 8;
    x.font = `600 20px ${FONT}`;
    x.fillStyle = '#4d9bff'; x.fillRect(bx, ly - 12, 14, 14); x.fillStyle = '#c9d6ea'; x.fillText(card.aLabel, bx + 22, ly);
    if (card.bLabel) { const w = x.measureText(card.aLabel).width + 50; x.fillStyle = '#ff8a50'; x.fillRect(bx + w, ly - 12, 14, 14); x.fillStyle = '#c9d6ea'; x.fillText(card.bLabel, bx + w + 22, ly); }
  }

  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(64, H - 96, W - 128, 1);
  x.font = `600 22px ${FONT}`; x.fillStyle = '#9fb3d1';
  x.fillText('Source: GenRank.com · 최근 4주 AI 답변 중 언급 비율(앱 계산)', 64, H - 52);
  x.textAlign = 'right'; x.fillStyle = '#ffffff'; x.fillText(card.url || location.host, W - 64, H - 52); x.textAlign = 'left';
  return c;
}

/** Share the card as a file when the platform allows, otherwise download it. */
export async function shareCard(card, filename) {
  const canvas = drawCard(card);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: card.title, text: card.verdict }); return 'shared'; } catch { /* cancelled → download */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return 'downloaded';
}
