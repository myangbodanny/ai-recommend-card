// Share card: a 1200×630 PNG drawn on a canvas in the browser (no server, no dependencies).
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", "Noto Sans KR", sans-serif';

// Word-based wrap (Korean keep-all style); a single over-long word falls back to character breaks.
function wrap(ctx, text, maxWidth, maxLines) {
  const fits = (t) => ctx.measureText(t).width <= maxWidth;
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) { line = next; continue; }
    if (line) lines.push(line);
    line = word;
    while (!fits(line)) { // break a long word
      let i = line.length;
      while (i > 1 && !fits(line.slice(0, i))) i--;
      lines.push(line.slice(0, i));
      line = line.slice(i);
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && !fits(`${last}…`)) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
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

/**
 * Show the card in a preview dialog with share (when the platform can share files), save and close.
 * notify(msg) reports the outcome (toast).
 */
export async function shareCard(card, filename, notify = () => {}) {
  const canvas = drawCard(card);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const canShare = !!navigator.canShare?.({ files: [file] });
  document.getElementById('share-dialog')?.remove();
  const d = document.createElement('dialog');
  d.id = 'share-dialog';
  d.className = 'share-dialog';
  d.setAttribute('aria-labelledby', 'share-dialog-title');
  d.innerHTML = `<div class="sd-head"><h2 id="share-dialog-title">공유 이미지</h2><button class="icon-btn" type="button" data-act="close" aria-label="닫기">✕</button></div>
    <img class="sd-img" alt="" width="1200" height="630">
    <p class="sd-note">1200×630 · 링크 미리보기와 SNS에 맞는 크기예요</p>
    <div class="sd-actions">
      ${canShare ? '<button class="btn" type="button" data-act="share">공유하기</button>' : ''}
      <a class="btn ${canShare ? 'ghost' : ''}" data-act="save" download="${filename}">이미지 저장</a>
      <button class="btn ghost" type="button" data-act="close">닫기</button>
    </div>`;
  const img = d.querySelector('img');
  img.src = url;
  img.alt = `${card.title}: ${card.verdict}`;
  d.querySelector('[data-act="save"]').href = url;
  document.body.appendChild(d);
  const close = () => d.close();
  d.addEventListener('close', () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  d.addEventListener('click', async (e) => {
    if (e.target === d) return close(); // backdrop
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    if (act === 'save') { notify('이미지를 저장했어요'); setTimeout(close, 300); }
    if (act === 'share') {
      try { await navigator.share({ files: [file], title: card.title, text: card.verdict }); notify('공유했어요'); close(); } catch { /* cancelled */ }
    }
  });
  d.showModal();
  return 'previewed';
}
