// 판정 로직. 화면·카메라와 분리되어 있어 test.mjs로 따로 시험할 수 있다.
// 좌표 단위: 키보드 좌표는 키 한 칸 = 1 (Q가 원점, 오른쪽 +x, 아래쪽 +y)

const ROWS = [
  [0, 0, ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']],
  [0.25, 1, ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']],
  [0.75, 2, ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash']],
];
export const KEYS = {};
for (const [x0, y, codes] of ROWS) codes.forEach((c, i) => { KEYS[c] = [x0 + i, y]; });

const HANGUL = { Q: 'ㅂ', W: 'ㅈ', E: 'ㄷ', R: 'ㄱ', T: 'ㅅ', Y: 'ㅛ', U: 'ㅕ', I: 'ㅑ', O: 'ㅐ', P: 'ㅔ',
  A: 'ㅁ', S: 'ㄴ', D: 'ㅇ', F: 'ㄹ', G: 'ㅎ', H: 'ㅗ', J: 'ㅓ', K: 'ㅏ', L: 'ㅣ',
  Z: 'ㅋ', X: 'ㅌ', C: 'ㅊ', V: 'ㅍ', B: 'ㅠ', N: 'ㅜ', M: 'ㅡ' };
const SIGNS = { Semicolon: ';', Comma: ',', Period: '.', Slash: '/' };
export const label = c => SIGNS[c] || HANGUL[c.slice(3)] || c;

export const FINGERS = ['왼손 새끼', '왼손 약지', '왼손 중지', '왼손 검지', '오른손 검지', '오른손 중지', '오른손 약지', '오른손 새끼'];
export const HOME = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'];
export const ANCHORS = ['KeyQ', 'KeyP', 'Slash', 'KeyZ']; // 화면에서 맞추는 네 점(시계 방향)

const TIP = [20, 16, 12, 8, 8, 12, 16, 20], MCP = [17, 13, 9, 5, 5, 9, 13, 17];
const MID_X = 4.75;

export const T = {
  before: 260, after: 120,   // 타건 시각 앞뒤로 살펴볼 시간(ms)
  minMove: 0.13,             // 이보다 작은 움직임은 떨림으로 본다(키 칸)
  ratio: 1.45,               // 1등 손가락이 2등보다 이만큼은 더 움직여야 확신
  margin: 0.15,              // 가장 가까운 키와 두 번째 키의 거리 차이
  reach: 0.9,                // 어떤 키에서도 이보다 멀면 확인 불가
  gap: 300,                  // 연속 판정 최소 간격(ms)
};

export function homography(src, dst) {
  const m = [];
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return [...m.map((r, i) => r[8] / r[i]), 1];
}
export function project(h, [x, y]) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

// pts: 화면 픽셀 좌표의 네 점(ANCHORS 순서)
export function makeBoard(pts) {
  // 네 점이 같은 방향으로 도는 볼록 사각형이 아니면 순서를 잘못 찍은 것
  const cross = pts.map((p, i) => {
    const a = pts[(i + 1) % 4], b = pts[(i + 2) % 4];
    return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]);
  });
  if (!(cross.every(c => c > 1) || cross.every(c => c < -1))) return null;
  const keys = ANCHORS.map(c => KEYS[c]);
  const toKey = homography(pts, keys), toImg = homography(keys, pts);
  if (!toKey || !toImg) return null;
  const a = project(toImg, KEYS.KeyA), b = project(toImg, KEYS.Semicolon);
  return { toKey, toImg, pitch: Math.hypot(a[0] - b[0], a[1] - b[1]) / 9 };
}

// hands: 손마다 21개 관절의 [x, y] 픽셀 좌표
export function makeFrame(t, hands, board, offset) {
  const f = { t, tips: Array(8).fill(null), rel: Array(8).fill(null) };
  let list = hands.map(h => ({ h, x: [8, 12, 16, 20].reduce((s, i) => s + project(board.toKey, h[i])[0], 0) / 4 }))
    .sort((a, b) => a.x - b.x);
  if (list.length === 2 && list[1].x - list[0].x < 1.5) list = [list[0]]; // 한 손이 두 번 잡힌 경우
  list.forEach(({ h, x }, n) => {
    const right = list.length === 2 ? n === 1 : x > MID_X;
    for (let i = right ? 4 : 0; i < (right ? 8 : 4); i++) {
      const p = project(board.toKey, h[TIP[i]]), o = offset ? offset[i] : [0, 0];
      f.tips[i] = [p[0] - o[0], p[1] - o[1]];
      f.rel[i] = [(h[TIP[i]][0] - h[MCP[i]][0]) / board.pitch, (h[TIP[i]][1] - h[MCP[i]][1]) / board.pitch];
    }
  });
  return f;
}

const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
function spread(points) {
  if (points.length < 2) return 0;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}
const moves = (frames, a, b) => HOME.map((_, i) => spread(frames.filter(f => f.t >= a && f.t <= b && f.rel[i]).map(f => f.rel[i])));

// 기본 자리에 올린 손끝 8개만으로 키보드의 위치·크기·기울기를 계산한다(점을 손으로 맞추지 않아도 되게).
// raw: [{ t, hands }] 화면 픽셀 좌표. 반환: { points } 네 점(ANCHORS 순서) 또는 { error }
export function fitPoints(raw) {
  const both = raw.filter(f => f.hands.length === 2);
  if (raw.length < 8 || both.length < raw.length * 0.9) return { error: '두 손이 모두 화면에 보이게 해 주세요' };
  const mean = ps => [0, 1].map(a => ps.reduce((s, p) => s + p[a], 0) / ps.length);
  const tips = both.map(({ hands }) => {
    // 손목이 있는 쪽이 키보드 아래쪽. 그걸로 좌우를 정하므로 화면이 돌아가 있어도 된다.
    const tip = hands.map(h => mean([8, 12, 16, 20].map(i => h[i]))), wrist = mean(hands.map(h => h[0])), c = mean(tip);
    const down = [wrist[0] - c[0], wrist[1] - c[1]], along = p => p[0] * down[1] - p[1] * down[0];
    const [l, r] = along(tip[0]) < along(tip[1]) ? hands : [hands[1], hands[0]];
    return TIP.map((j, i) => (i < 4 ? l : r)[j]);
  });
  const w = HOME.map((_, i) => [0, 1].map(a => median(tips.map(t => t[i][a])))), z = HOME.map(c => KEYS[c]);
  const wm = mean(w), zm = mean(z);
  let re = 0, im = 0, n = 0; // 크기+회전만 있는 최소제곱 맞춤
  z.forEach((p, i) => {
    const x = p[0] - zm[0], y = p[1] - zm[1], u = w[i][0] - wm[0], v = w[i][1] - wm[1];
    re += x * u + y * v; im += x * v - y * u; n += x * x + y * y;
  });
  re /= n; im /= n;
  const at = ([x, y]) => [wm[0] + re * (x - zm[0]) - im * (y - zm[1]), wm[1] + im * (x - zm[0]) + re * (y - zm[1])];
  const pitch = Math.hypot(re, im), off = Math.max(...z.map((p, i) => { const q = at(p); return Math.hypot(q[0] - w[i][0], q[1] - w[i][1]); })) / pitch;
  if (!(pitch > 4) || off > 1) return { error: '손가락 8개를 ㅁㄴㅇㄹ ㅓㅏㅣ; 위에 하나씩 올려 주세요' };
  return { points: ANCHORS.map(c => at(KEYS[c])) };
}

// 기본 자리에 가만히 올린 손으로 손가락별 위치 차이와 떨림을 잰다. frames는 offset 없이 만든 것.
export function calibrate(frames) {
  if (frames.length < 8) return { error: '잠시만 그대로 계세요' };
  if (frames.filter(f => f.tips.every(Boolean)).length < frames.length * 0.9) return { error: '두 손이 모두 보이게 해 주세요' };
  const full = frames.filter(f => f.tips.every(Boolean));
  const pos = HOME.map((_, i) => [median(full.map(f => f.tips[i][0])), median(full.map(f => f.tips[i][1]))]);
  const offset = pos.map((p, i) => [p[0] - KEYS[HOME[i]][0], p[1] - KEYS[HOME[i]][1]]);
  if (offset.some(o => Math.hypot(...o) > 1.6)) return { error: '손끝이 기본 자리에서 멀어 보여요. 손이나 키보드 점 위치를 확인해 주세요' };
  if (pos.some((p, i) => i && p[0] - pos[i - 1][0] < 0.3)) return { error: '손가락이 겹쳐 보여요. 카메라 각도를 조금 바꿔 주세요' };
  const t0 = full[0].t, t1 = full[full.length - 1].t, win = T.before + T.after;
  const noise = HOME.map(() => 0);
  for (let a = t0; a + win <= t1 + 1; a += win / 2) moves(full, a, a + win).forEach((m, i) => { noise[i] = Math.max(noise[i], m); });
  if (noise.some(n => n > 0.5)) return { error: '손을 움직이지 말고 가만히 있어 주세요' };
  return { offset, threshold: noise.map(n => Math.max(T.minMove, n * 2.3)) };
}

// t 시각의 타건을 판정한다. 정답은 일부러 받지 않는다(정답 쪽으로 치우치지 않게).
// 반환: null(움직임 없음) | { sure:false, why } | { sure:true, finger, key }
// since: 움직임만으로 찾은 타건일 때 넘긴다. t가 손가락이 돌아온 뒤일 수 있어 since부터 넓게 본다.
export function judge(frames, t, threshold, since) {
  const motion = since !== undefined;
  const win = frames.filter(f => f.t >= (motion ? Math.max(since, t - 450) : t - T.before) && f.t <= t + T.after);
  if (win.length < 4) return { t, sure: false, why: '화면이 끊김' };
  const seen = side => win.filter(f => f.tips[side]).length / win.length;
  if (seen(0) < 0.6 || seen(7) < 0.6) return { t, sure: false, why: '손이 가려짐' };
  const score = moves(win, -Infinity, Infinity);
  const order = score.map((s, i) => i).sort((a, b) => score[b] - score[a]);
  const finger = order[0];
  if (score[finger] < threshold[finger]) return null;
  if (score[finger] < score[order[1]] * T.ratio) return { t, sure: false, why: '여러 손가락이 함께 움직임', moved: score.map((s, i) => s / threshold[i]) };
  let near = win.filter(f => Math.abs(f.t - t) <= 70 && f.tips[finger]);
  if (!near.length) near = win.filter(f => f.tips[finger]).slice(-2);
  { // 소리와 영상은 시간이 조금 어긋날 수 있다. 옆 키까지 뻗었다가 돌아왔으면 가장 멀리 간 곳이 친 자리. 제자리에서 들어 올린 것과는 거리로 구분한다.
    const home = KEYS[HOME[finger]], far = f => Math.hypot(f.tips[finger][0] - home[0], f.tips[finger][1] - home[1]);
    const seenTips = win.filter(f => f.tips[finger]), max = Math.max(...seenTips.map(far));
    if (max > 0.65) near = seenTips.filter(f => far(f) >= max * 0.85);
  }
  const p = [median(near.map(f => f.tips[finger][0])), median(near.map(f => f.tips[finger][1]))];
  // 연습하다 보면 손이 조금씩 밀린다. 치기 직전 쉬던 자리를 제자리로 보고 그만큼 바로잡는다.
  const before = frames.filter(f => f.t >= t - 1100 && f.t <= t - 480 && f.tips[finger]);
  if (before.length >= 5) {
    const home = KEYS[HOME[finger]], d = [0, 1].map(a => median(before.map(f => f.tips[finger][a])) - home[a]);
    if (Math.hypot(...d) < 0.6) { p[0] -= d[0]; p[1] -= d[1]; }
  }
  const d = Object.entries(KEYS).map(([c, k]) => [Math.hypot(k[0] - p[0], k[1] - p[1]), c]).sort((a, b) => a[0] - b[0]);
  if (d[0][0] > T.reach || d[1][0] - d[0][0] < T.margin) return { t, sure: false, why: '키 경계에 걸침' };
  return { t, sure: true, finger, key: d[0][1], moved: score.map((s, i) => s / threshold[i]) };
}

// 소리 없이 움직임만으로 타건 순간을 찾는다: 크게 움직인 뒤 멈추면 타건.
// 손가락을 들어 올린 꼭대기의 짧은 멈춤을 타건으로 착각하지 않을 만큼 길게 본다.
export const SETTLE = 165;
export function motionTap(frames, now, last, threshold) {
  if (now - last < T.gap + SETTLE) return null;
  const all = moves(frames, Math.max(now - 380, last + SETTLE), now), tail = moves(frames, now - SETTLE, now);
  const recent = frames.filter(f => f.t >= now - SETTLE).length;
  if (recent < 2) return null;
  const i = all.map((m, k) => m / threshold[k]).reduce((b, s, k, a) => s > a[b] ? k : b, 0);
  if (all[i] < threshold[i] * 1.3 || tail[i] >= all[i] * 0.28 || tail[i] >= threshold[i]) return null; // 아직 움직이는 중
  // 옆 키에 가 있는 손가락은 돌아올 때까지 기다린다(가는 것과 오는 것을 두 번 세지 않게). 너무 오래 머물면 그냥 센다.
  const away = f => f.tips[i] && Math.hypot(f.tips[i][0] - KEYS[HOME[i]][0], f.tips[i][1] - KEYS[HOME[i]][1]) > 0.6;
  if (away(frames[frames.length - 1]) && !frames.filter(f => f.t >= now - 330).every(away)) return null;
  return now - SETTLE;
}

export function grade(r, target) {
  if (!r.sure) return 'unsure';
  const want = HOME.indexOf(target);
  if (r.key === target && r.finger === want) return 'ok';
  // 틀렸다고 말하기 전에 한 번 더 의심한다. 쳐야 할 손가락도 뚜렷이 움직였으면 다른 손가락은 따라 움직인 것일 수 있고,
  // 기본 자리 연습에서 엉뚱한 줄의 먼 키를 쳤다는 판정은 대개 손이 흔들린 것이다. 맞았다고 올려 주지는 않는다.
  if (r.finger !== want && r.moved?.[want] >= 1 && r.moved[want] >= r.moved[r.finger] * 0.4) return 'unsure';
  const [a, b] = [KEYS[r.key], KEYS[target]];
  if (!HOME.includes(r.key) && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.3) return 'unsure';
  return r.key === target ? 'finger' : 'key';
}

// 실제 키보드 입력과 카메라 판정을 시간으로 짝지어 비교한다.
export function compare(truth, events, win = 400) {
  const pairs = [];
  truth.forEach((k, i) => events.forEach((e, j) => { const d = Math.abs(k.t - e.t); if (d <= win) pairs.push([d, i, j]); }));
  pairs.sort((a, b) => a[0] - b[0]);
  const ti = new Map(), ej = new Set();
  for (const [, i, j] of pairs) if (!ti.has(i) && !ej.has(j)) { ti.set(i, j); ej.add(j); }
  const out = { total: truth.length, right: 0, wrong: 0, unsure: 0, missed: 0, extra: events.length - ej.size, misses: [] };
  truth.forEach((k, i) => {
    if (!ti.has(i)) return void out.missed++;
    const e = events[ti.get(i)];
    if (!e.sure) out.unsure++;
    else if (e.key === k.key) out.right++;
    else { out.wrong++; out.misses.push([k.key, e.key]); }
  });
  return out;
}

export function makeDrill(rounds) {
  const out = [];
  for (let r = 0; r < rounds; r++) {
    let set;
    do set = HOME.map(c => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
    while (out.length && set[0] === out[out.length - 1]);
    out.push(...set);
  }
  return out;
}
