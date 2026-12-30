// 카메라 없이 시험하기 위한 가짜 손. 실제 손 인식 정확도를 뜻하지 않는다.
import { KEYS, HOME, project } from './logic.js';
const TIP = [20, 16, 12, 8, 8, 12, 16, 20], MCP = [17, 13, 9, 5, 5, 9, 13, 17];
export function makeSim(board, noise = 0.015) {
  let presses = [];
  const n = () => (Math.random() + Math.random() - 1) * 2 * noise;
  let slide = [0, 0];
  return {
    slide(x, y) { slide = [x, y]; },
    press(finger, key, t, size = 1) { presses.push({ finger, key, t, size }); presses = presses.slice(-20); },
    hands(t) {
      const hands = [0, 1].map(() => Array.from({ length: 21 }, () => project(board.toImg, [0, 0])));
      HOME.forEach((c, i) => {
        const home = KEYS[c], p = [home[0] + 0.2 + slide[0], home[1] - 0.3 + slide[1]]; // 손끝 높이 때문에 생기는 치우침
        for (const s of presses) if (s.finger === i) {
          const u = (t - s.t) / 170; // -1 들기 시작, 0 눌림, 1 제자리
          if (u <= -1 || u >= 1.2) continue;
          const go = u < 0 ? 1 + u : Math.max(0, 1 - Math.max(0, u - 0.6) / 0.6), k = KEYS[s.key];
          p[0] += (k[0] - home[0]) * go; p[1] += (k[1] - home[1]) * go;
          if (u < 0) p[1] -= 0.45 * s.size * Math.sin((1 + u) * Math.PI);
        }
        const h = hands[i < 4 ? 0 : 1];
        h[TIP[i]] = project(board.toImg, [p[0] + n(), p[1] + n()]);
        h[MCP[i]] = project(board.toImg, [home[0] + n(), home[1] + 2.4 + n()]);
        for (const [q, f] of [[1, .4], [2, .75]]) h[MCP[i] + q] = [0, 1].map(a => h[MCP[i]][a] + (h[TIP[i]][a] - h[MCP[i]][a]) * f);
      });
      hands.forEach((h, s) => { h[0] = project(board.toImg, [s ? 7.4 : 2, 5.2]); for (let i = 1; i < 5; i++) h[i] = project(board.toImg, [s ? 7.2 - i * .4 : 2.4 + i * .4, 5 - i * .4]); });
      return hands;
    },
  };
}
