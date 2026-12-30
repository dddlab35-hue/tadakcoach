// 실행: node test.mjs [반복 횟수]
import assert from 'node:assert/strict';
import { makeBoard, makeFrame, calibrate, judge, motionTap, grade, compare, makeDrill, project, KEYS, HOME, SETTLE } from './logic.js';
import { makeSim } from './sim.js';
const sum = { taps: 0, missed: 0, unsure: 0, extra: 0 };
const views = {
  정면: [[300, 200], [980, 200], [1080, 380], [260, 380]],
  '맞은편(뒤집힘)': [[980, 520], [300, 520], [220, 340], [1040, 340]],
  비스듬: [[250, 260], [900, 150], [1040, 300], [330, 470]],
};
for (let n = 0; n < (+process.argv[2] || 1); n++) for (const [name, pts] of Object.entries(views)) for (const fps of [30, 15]) {
  const board = makeBoard(pts), sim = makeSim(board);
  const run = (a, b, off) => { const o = []; for (let t = a; t <= b; t += 1000 / fps) o.push(makeFrame(t, sim.hands(t), board, off)); return o; };
  for (const c in KEYS) project(board.toKey, project(board.toImg, KEYS[c])).forEach((v, i) => assert(Math.abs(v - KEYS[c][i]) < 1e-6));
  const cal = calibrate(run(0, 1500));
  assert(!cal.error, cal.error);
  const tap = (list, t = 5000) => { list.forEach(([f, k]) => sim.press(f, k, t)); return judge(run(t - 400, t + 400, cal.offset), t, cal.threshold); };
  let t = 5000, n = { ok: 0, finger: 0, key: 0 };
  HOME.forEach((k, i) => { if (grade(tap([[i, k]], t += 2000), k) === 'ok') n.ok++; });
  [[3, 'KeyD'], [4, 'KeyK'], [2, 'KeyS'], [6, 'KeyK']].forEach(([f, k]) => { if (grade(tap([[f, k]], t += 2000), k) === 'finger') n.finger++; });
  HOME.forEach((k, i) => { if (grade(tap([[i, k]], t += 2000), HOME[(i + 1) % 8]) === 'key') n.key++; });
  assert.deepEqual(n, { ok: 8, finger: 4, key: 8 }, name + fps);
  // 소리가 영상보다 늦거나 빠르게 잡혀도 판정이 같아야 한다
  for (const lag of [-60, 60, 110]) [[2, 'KeyS'], [6, 'KeyK'], [4, 'KeyJ']].forEach(([f, k]) => {
    t += 2000; sim.press(f, k, t); const r = judge(run(t - 400, t + 400, cal.offset), t + lag, cal.threshold);
    assert(!r?.sure || (r.finger === f && r.key === k), `시간차 ${lag}`);
  });
  assert.equal(tap([[1, 'KeyS'], [2, 'KeyD']], t += 2000)?.sure ?? false, false);
  assert.equal(judge(run(t + 3000, t + 3400, cal.offset), t + 3250, cal.threshold), null, '가만히 있으면 판정 없음');
  // 움직임만으로 타건 찾기: 친 횟수와 판정 횟수가 같아야 한다
  const start = t + 5000, truth = [], events = [], frames = []; let last = -1e9;
  makeDrill(3).forEach((k, i) => { truth.push({ t: start + 700 * (i + 1), key: k }); });
  let next = 0;
  for (let x = start; x < start + 700 * 26; x += 1000 / fps) {
    while (next < truth.length && truth[next].t - 200 < x) { const h = HOME.indexOf(truth[next].key), side = h % 4 === 3 ? h - 1 : h + 1; sim.press(next % 4 === 3 ? side : h, truth[next].key, truth[next].t); next++; }
    frames.push(makeFrame(x, sim.hands(x), board, cal.offset));
    const hit = motionTap(frames, x, last, cal.threshold);
    if (hit) { const r = judge(frames, hit, cal.threshold, last + SETTLE); last = hit; if (r) events.push(r); }
  }
  const r = compare(truth, events);
  if (!process.argv[2]) console.log(name, fps + 'fps', JSON.stringify(r));
  // 느린 영상에서 조금 놓치는 것은 허용하되, 틀린 키로 판정하는 것은 허용하지 않는다
  sum.taps += 24; sum.missed += r.missed; sum.unsure += r.unsure; sum.extra += r.extra;
  assert(r.right >= 18 && r.wrong === 0 && r.extra <= 1, JSON.stringify(r));
}
assert.equal(makeBoard([[0, 0], [100, 100], [100, 0], [0, 100]]), null, '점 순서가 꼬이면 거부');
assert.deepEqual(compare([{ t: 0, key: 'KeyA' }, { t: 1000, key: 'KeyS' }, { t: 2000, key: 'KeyD' }],
  [{ t: 50, sure: true, key: 'KeyA' }, { t: 1100, sure: true, key: 'KeyD' }, { t: 5000, sure: false }]),
  { total: 3, right: 1, wrong: 1, unsure: 0, missed: 1, extra: 1, misses: [['KeyS', 'KeyD']] });
console.log('모두 통과', JSON.stringify(sum));
