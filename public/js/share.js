// Share card: a 1200×630 PNG drawn on a canvas in the browser (no server, no dependencies).
import { josa } from '../insights.js';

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

/** Cut text to maxWidth with an ellipsis (measure: text → width). */
export function clip(measure, text, maxWidth) {
  let t = String(text);
  if (measure(t) <= maxWidth) return t;
  while (t && measure(`${t}…`) > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

/**
 * The "named instead of us" line, split into a muted label and a highlighted value.
 * Prefers the full label with our name; drops our name, then clips their name, to fit one line.
 * Returns null when there is nothing to say.
 */
export function insteadLine(measure, maxWidth, { us, them, aheadOn } = {}) {
  if (!them) return null;
  const tail = aheadOn ? ` (AI ${aheadOn}곳)` : '';
  for (const label of [us && `AI가 ${us} 대신 꺼낸 이름 1위: `, 'AI가 대신 꺼낸 이름 1위: '].filter(Boolean)) {
    if (measure(label + them + tail) <= maxWidth) return { label, value: them + tail };
  }
  const label = 'AI가 대신 꺼낸 이름 1위: ';
  return { label, value: clip(measure, them, maxWidth - measure(label) - measure(tail)) + tail };
}

/**
 * The "10 customers ask an AI" caption: how many hear us, compared with the most-named other brand.
 * ten: outOfTen() result. Clips only the other brand's name. Returns null without data.
 */
export function tenLine(measure, maxWidth, ten) {
  if (!ten?.us || ten.us.of10 === null || ten.us.of10 === undefined) return null;
  const n = ten.us.of10, under = !n && ten.us.rate > 0;
  const head = '손님 10명이 AI에게 물으면';
  const t = ten.top;
  let tail = null;
  if (t && t.of10 !== null && t.of10 !== undefined) {
    tail = t.of10 > n ? ['· ', `${josa(t.name, '은', '는').slice(t.name.length)} ${t.of10}명`] : t.of10 === n ? ['· ', `도 ${t.of10}명`] : ['· 다음 ', ` ${t.of10}명`];
  }
  let caption = head;
  if (tail) {
    const room = maxWidth - measure(`${head} ${tail[0]}${tail[1]}`);
    caption = `${head} ${tail[0]}${clip(measure, t.name, Math.max(room, measure('…') + 1))}${tail[1]}`;
    if (measure(caption) > maxWidth) caption = head;
  }
  return { caption, n, under, per100: under ? Math.max(1, Math.round(ten.us.rate * 100)) : null };
}

/**
 * Head-to-head caption for two "out of 10" rows. vt: { a: {name, of10, rate}, b: {...} }.
 * Clips only the leading brand's name. Returns null without data.
 */
export function vsTenLine(measure, maxWidth, vt) {
  if (!vt?.a || !vt?.b || vt.a.of10 == null || vt.b.of10 == null) return null;
  const head = '손님 10명이 AI에게 물으면';
  const d = vt.a.of10 - vt.b.of10;
  let caption = `${head} · 둘 다 ${vt.a.of10}명`;
  if (d) {
    const w = d > 0 ? vt.a : vt.b, tail = `${josa(w.name, '이', '가').slice(w.name.length)} ${Math.abs(d)}명 더 들어요`;
    const nm = clip(measure, w.name, Math.max(maxWidth - measure(`${head} · ${tail}`), measure('…') + 1));
    caption = nm === '…' || measure(`${head} · ${nm}${tail}`) > maxWidth ? head : `${head} · ${nm}${tail}`;
  }
  const row = (x) => ({ name: x.name, n: x.of10, under: !x.of10 && x.rate > 0, per100: !x.of10 && x.rate > 0 ? Math.max(1, Math.round(x.rate * 100)) : null });
  return { caption, rows: [row(vt.a), row(vt.b)] };
}

// One person glyph (head + shoulders), w wide, top-left at (px, py).
function person(x, px, py, w, color) {
  x.fillStyle = color;
  x.beginPath(); x.arc(px + w / 2, py + w * 0.27, w * 0.27, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(px + w / 2, py + w * 1.33, w / 2, w * 0.66, 0, Math.PI, 0); x.fill();
}

/**
 * card: { kicker, title, verdict, rows: [{ name, a, b }], aLabel, bLabel, stat, url, instead?: { us, them, aheadOn }, ten?: outOfTen(), vsTen?: { a, b } }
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
  x.fillStyle = '#ffffff';
  let ts = 54; // shrink a long title down to 38px, then clip
  for (; ts > 38; ts -= 2) { x.font = `800 ${ts}px ${FONT}`; if (x.measureText(card.title).width <= 600) break; }
  x.font = `800 ${ts}px ${FONT}`;
  x.fillText(clip((t) => x.measureText(t).width, card.title, 600), 64, 148);
  x.font = `700 34px ${FONT}`; x.fillStyle = '#e6edf7';
  const tl = card.ten && tenLine((t) => { x.font = `600 22px ${FONT}`; return x.measureText(t).width; }, 600, card.ten);
  const vl = !tl && card.vsTen && vsTenLine((t) => { x.font = `600 22px ${FONT}`; return x.measureText(t).width; }, 600, card.vsTen);
  x.font = `700 34px ${FONT}`;
  wrap(x, card.verdict, 600, tl || vl ? 2 : 4).forEach((l, i) => x.fillText(l, 64, 218 + i * 48));
  if (tl) { // caption at 322, ten people 340–369, count to the right
    x.font = `600 22px ${FONT}`; x.fillStyle = '#9fb3d1'; x.fillText(tl.caption, 64, 322);
    for (let i = 0; i < 10; i++) person(x, 64 + i * 30, 340, 22, i < tl.n ? '#4d9bff' : 'rgba(255,255,255,.18)');
    x.font = `800 40px ${FONT}`; x.fillStyle = '#4d9bff'; const cx = 64 + 10 * 30 + 12; x.fillText(`${tl.n}명`, cx, 376);
    const cw = x.measureText(`${tl.n}명`).width;
    x.font = `600 22px ${FONT}`; x.fillStyle = '#9fb3d1'; x.fillText(tl.under ? `· 100명 중 ${tl.per100}명꼴` : '이 우리 이름을 들어요', cx + cw + (tl.under ? 10 : 3), 376);
  }
  if (vl) { // caption at 312, two rows of ten people (A blue, B orange), count + name to the right
    x.font = `600 22px ${FONT}`; x.fillStyle = '#9fb3d1'; x.fillText(vl.caption, 64, 312);
    vl.rows.forEach((r, k) => {
      const top = 328 + k * 42, color = k ? '#ff8a50' : '#4d9bff', base = top + 27;
      for (let i = 0; i < 10; i++) person(x, 64 + i * 26, top, 19, i < r.n ? color : 'rgba(255,255,255,.18)');
      const cx = 64 + 10 * 26 + 12;
      x.font = `800 28px ${FONT}`; x.fillStyle = color; x.fillText(`${r.n}명`, cx, base);
      const nx = cx + x.measureText(`${r.n}명`).width + 10;
      x.font = `600 20px ${FONT}`; x.fillStyle = '#c9d6ea';
      const m = (t) => x.measureText(t).width, extra = r.under ? ` · 100명 중 ${r.per100}명꼴` : '';
      x.fillText(clip(m, r.name, 664 - nx - m(extra)) + extra, nx, base);
    });
  }
  if (card.stat) { x.font = `600 26px ${FONT}`; x.fillStyle = '#9fb3d1'; x.fillText(clip((t) => x.measureText(t).width, card.stat, 600), 64, vl ? 466 : 438); }
  x.font = `700 24px ${FONT}`;
  const il = card.instead && insteadLine((t) => x.measureText(t).width, 600, card.instead);
  if (il) {
    x.fillStyle = '#9fb3d1'; x.fillText(il.label, 64, 486);
    x.fillStyle = '#ff8a50'; x.fillText(il.value, 64 + x.measureText(il.label).width, 486);
  }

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
    // Long brand names are clipped so both legend entries stay inside the bar column.
    const m = (t) => x.measureText(t).width;
    const aText = clip(m, card.aLabel, card.bLabel ? (bw - 72) / 2 : bw - 22);
    x.fillStyle = '#4d9bff'; x.fillRect(bx, ly - 12, 14, 14); x.fillStyle = '#c9d6ea'; x.fillText(aText, bx + 22, ly);
    if (card.bLabel) { const w = m(aText) + 50; x.fillStyle = '#ff8a50'; x.fillRect(bx + w, ly - 12, 14, 14); x.fillStyle = '#c9d6ea'; x.fillText(clip(m, card.bLabel, bw - w - 22), bx + w + 22, ly); }
  }

  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(64, H - 96, W - 128, 1);
  x.font = `600 22px ${FONT}`; x.fillStyle = '#9fb3d1';
  x.fillText('출처: GenRank.com · 최근 4주 AI 답변 중 언급 비율(앱 계산)', 64, H - 52);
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
