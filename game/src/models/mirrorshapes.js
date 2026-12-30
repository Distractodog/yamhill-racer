// The glass of each picture car's door mirrors, as wide and round as the opening of the housing in the car's own file, just
// before its flat back wall: [left, right]. plane: z = a·x + b·y + c in metres (x counted outward on both sides, the car's own
// space of picturecar.js); ring: x, y pairs in millimetres round it, counter-clockwise in x / y. A new car body needs its own.
const CHROME = { plane: [-0.245, 0.016, 0.670], ring: [970.0, 988.6, 969.8, 998.1, 968.2, 1008.7, 961.2, 1018.3, 947.3, 1023.2, 932.2, 1024.4, 918.5, 1024.5, 905.5, 1024.5, 891.8, 1024.4, 876.7, 1023.2, 862.8, 1018.3, 855.8, 1008.7, 854.2, 998.1, 854.0, 988.6, 854.0, 979.4, 854.2, 969.9, 855.8, 959.3, 862.8, 949.7, 876.7, 944.8, 891.8, 943.6, 905.5, 943.5, 918.5, 943.5, 932.2, 943.6, 947.3, 944.8, 961.2, 949.7, 968.2, 959.3, 969.8, 969.9, 970.0, 979.4] };      // (chromeMirrors, below)
export const DOOR_GLASS = {
  classic: [CHROME, CHROME],
  muscle: [{ plane: [-0.364, 0.0764, 0.6695], ring: [947.1, 962.9, 950.5, 955, 958.5, 947.3, 976.6, 934.4, 988.8, 929.5, 997.7, 928.8, 1046.2, 930.2, 1072.7, 932, 1085.8, 934.4, 1100.5, 939.6, 1122.8, 949.3, 1131.4, 956, 1139.5, 966.7, 1142.1, 974.8, 1141.8, 981.1, 1128.8, 1011.6, 1123.7, 1021.4, 1118.4, 1028.7, 1111.6, 1034.3, 1103.5, 1037.9, 1009.9, 1053.6, 987.9, 1056, 979.4, 1055.3, 974, 1052.5, 971.1, 1049.5, 963.6, 1033.4, 947.3, 973.7] },
    { plane: [-0.372, 0.0715, 0.6822], ring: [947, 968.3, 950, 957.6, 963.9, 934.2, 970.2, 928.2, 976, 926, 985, 925.8, 1106.2, 937.1, 1114.5, 940.1, 1120, 943.7, 1132.5, 956.9, 1137.3, 964.4, 1138.8, 970.6, 1138.5, 977.2, 1131, 1005.6, 1126.6, 1020.8, 1120.8, 1030.3, 1113.8, 1035.8, 1099.2, 1042.3, 1083.7, 1045.6, 987.4, 1056, 978.3, 1055.8, 970.9, 1052, 968.2, 1048.8, 965.4, 1042.5, 948, 979.5] }],
  truck: [{ plane: [-0.3364, 0.0096, 0.8833], ring: [808.4, 1089.8, 809, 1082.8, 811.7, 1077.4, 814.7, 1075.1, 820.7, 1073.7, 843.8, 1077, 886.9, 1085.5, 902.5, 1090.2, 915, 1096.5, 924.4, 1103.4, 945.4, 1121.7, 950.2, 1129.3, 952, 1135.7, 950.4, 1163.5, 941.9, 1213.7, 937.8, 1224.5, 931.9, 1231.7, 926.1, 1235.4, 917.4, 1238.7, 858.6, 1251.3, 847, 1252, 828.3, 1251.2, 821.9, 1249.5, 817.3, 1245.6, 815.4, 1242, 814.2, 1235.3] },
    { plane: [-0.3458, 0.0067, 0.8946], ring: [805.6, 1107.6, 805.7, 1085.3, 806.6, 1080.7, 809.8, 1075.6, 813.3, 1073.6, 817.6, 1072.8, 839.8, 1076, 873.8, 1082.6, 941.2, 1099, 949.9, 1102.9, 954.7, 1107.8, 957.8, 1114.2, 960, 1124, 961, 1136.4, 954.1, 1203, 950.6, 1214.8, 945, 1222.7, 933.4, 1232.2, 911.5, 1248.4, 905, 1252, 898, 1254.3, 888.2, 1255.4, 841.1, 1254.7, 823.7, 1253.4, 814.6, 1250.2, 811.1, 1247.2, 808.7, 1243.3, 806.6, 1233.9] }],
  rally: [{ plane: [-0.252, 0.0081, 0.5725], ring: [799.6, 973.8, 799.1, 965.5, 801.6, 924.9, 803, 916.8, 805, 912.2, 809, 907, 821.4, 896.2, 825.6, 893.5, 830.2, 892, 836.7, 891.5, 875.4, 896.8, 916.6, 907, 922.5, 909.9, 927.4, 914.3, 937, 927.6, 941, 934.9, 942.2, 941.3, 940.2, 947.4, 933.7, 954.9, 921.2, 965.5, 892.4, 980.9, 880.1, 985.5, 864.1, 988.7, 849.4, 990.3, 834.7, 990.1, 818.5, 987.7, 809, 984.7, 803.5, 980.8] },
    { plane: [-0.2465, 0.0084, 0.5672], ring: [799.2, 966.8, 799.7, 939.2, 802.7, 916.6, 805.8, 907.3, 808.9, 901.4, 812.3, 897.9, 816.6, 895.6, 826.3, 893.9, 841, 893.4, 871.7, 895, 884.7, 896.7, 901.7, 902.3, 913.5, 908, 921.4, 913.9, 927.9, 921.3, 936.8, 932.9, 938.9, 940.4, 938.3, 945.1, 935.9, 951.3, 929.9, 961.1, 926.1, 964.2, 920.2, 967.2, 867, 986.6, 857.6, 989.3, 849.4, 990.2, 826.7, 990, 817, 988.4, 807.9, 984.6, 802.9, 980.5, 800, 975] }],
  sports: [{ plane: [-0.4754, -0.0174, 0.8378], ring: [713.2, 832.5, 714, 812.9, 717.2, 801.7, 722, 793.1, 727, 786.4, 730.9, 783.6, 737.2, 781.8, 787.8, 782.3, 810.5, 784.9, 833, 789.7, 843.4, 794.7, 850.8, 801.5, 854.5, 808.8, 855.6, 818.7, 854.6, 831.9, 851.9, 843.1, 848.2, 850.5, 843.5, 855.2, 836.1, 858.8, 825.1, 862.2, 791.3, 868.6, 740.8, 869.8, 734.2, 868.9, 728, 866.8, 721.1, 862.1, 716.7, 855.3, 714.1, 844] },
    { plane: [-0.4762, -0.0222, 0.8424], ring: [713.7, 830.8, 714.9, 809.7, 717.5, 798.6, 720, 792.5, 722.9, 788.6, 726.9, 785.7, 733.2, 783.7, 739.7, 782.9, 773.5, 781.4, 786.6, 781.7, 804.2, 784.3, 824.7, 789.5, 838.2, 795.2, 847.3, 802.2, 851.6, 811, 852, 822.4, 849.7, 845, 846.8, 850.7, 841.8, 854.8, 828.1, 860.1, 814.1, 864.1, 787.1, 869.6, 766.2, 872, 743.4, 871.3, 727.6, 867.3, 721.8, 864.4, 717.6, 859.7, 715.2, 853.5, 713.8, 843.8] }],
};
// the back wall itself in the car's file, for the skin (carpaint.js): the box round it [x0, x1, y0, y1] and its plane on each side
const WALL = { classic: .003, sports: .003, rally: .003, truck: .003, muscle: .006 }, NONE = { box: [9, 9, 9, 9], planes: [[0, 0, 0], [0, 0, 0]] };
export function mirrorFace(type) {
  if (!WALL[type]) return NONE;
  const [l, r] = DOOR_GLASS[type], box = [9, -9, 9, -9]; for (const { ring } of [l, r]) for (let i = 0; i < ring.length; i++) { const k = i % 2 * 2; box[k] = Math.min(box[k], ring[i] / 1000); box[k + 1] = Math.max(box[k + 1], ring[i] / 1000); }
  return { box, planes: [l, r].map(({ plane: [a, b, c] }) => [a, b, c + WALL[type]]) };
}
// the outline in space; s: 1 left, -1 right
export const doorGlass = (type, s) => { const { plane: [a, b, c], ring } = DOOR_GLASS[type][s > 0 ? 0 : 1], out = []; for (let i = 0; i < ring.length; i += 2) { const x = ring[i] / 1000, y = ring[i + 1] / 1000; out.push([s * x, y, a * x + b * y + c]); } return out; };

// The classic's door mirrors, modelled: those in the car's file are torn. For each side a lip round the glass, a rounded shell
// behind it, the glass itself and a foot on the door, and the corner of the door they stood on: a chrome strip along the window and
// the painted shoulder. Corners and light directions, three numbers each, and faces, in the car's own space; the corners from `painted` on are the car's paint.
// that shoulder's height by x, much the same all along the door (measured in the file)
const SHOULDER = [[.812, .938], [.825, .938], [.840, .937], [.850, .936], [.860, .931], [.870, .921], [.880, .904], [.890, .889], [.900, .873], [.910, .856], [.920, .837], [.930, .813]];
export const shoulder = x => { let i = 1; while (i < SHOULDER.length - 1 && x > SHOULDER[i][0]) i++; const [a, y] = SHOULDER[i - 1], [b, w] = SHOULDER[i]; return y + (w - y) * Math.min(1, Math.max(0, (x - a) / (b - a))); };
export function chromeMirrors() {
  const p = [], n = [], faces = [], sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  // rings of the same number of corners, one after another; the last may be a point. from: what the skin is turned away from, ring by ring
  const skin = (rings, from) => {
    const start = p.length / 3, m = rings[0].length, put = [], light = rings.flat().map(() => [0, 0, 0]);
    for (let j = 1; j < rings.length; j++) for (let i = 0; i < m; i++) { const k = (i + 1) % m, a = (j - 1) * m + i, b = (j - 1) * m + k, c = j * m + k, d = j * m + i; put.push([a, b, c], [a, c, d]); }
    const at = rings.flat(), mid = j => from[j]; for (const f of put) { const [a, b, c] = f.map(i => at[i]), j = Math.floor(f[2] / m), w = cross(sub(b, a), sub(c, a)); if (Math.hypot(...w) < 1e-12) continue; const out = sub(a.map((v, k) => (v + b[k] + c[k]) / 3), mid(j)), flip = w[0] * out[0] + w[1] * out[1] + w[2] * out[2] < 0; if (flip) f.reverse(); for (const i of f) for (let k = 0; k < 3; k++) light[i][k] += flip ? -w[k] : w[k]; faces.push(...f.map(i => start + i)); }
    at.forEach((q, i) => { p.push(...q); n.push(...unit(light[i])); });
  };
  for (const s of [1, -1]) {
    const line = doorGlass('classic', s), mid = [0, 1, 2].map(k => line.reduce((a, q) => a + q[k], 0) / line.length), deep = z => [mid[0], mid[1], mid[2] + z];
    const row = ([out, z]) => line.map(([x, y, q]) => { const u = x - mid[0], v = y - mid[1], l = Math.hypot(u, v); return [x + u / l * out, y + v / l * out, q + z]; });
    // the lip's inner wall looks at the middle, the rest away from it
    const LIP = [[-.0004, .0036], [.0008, -.0045]], BACK = [[.0008, -.0045], [.0036, -.0060], [.0068, -.0035], [.0078, .004], [.0074, .016], [.0030, .030], [-.0100, .041], [-.0260, .046]];
    { const first = faces.length; skin(LIP.map(row), LIP.map(() => deep(0))); for (let i = first; i < faces.length; i += 3) { const t = faces[i]; faces[i] = faces[i + 2]; faces[i + 2] = t; } for (let i = p.length - LIP.length * line.length * 3; i < p.length; i++) n[i] = -n[i]; }
    skin([...BACK.map(row), line.map(() => deep(.047))], [...BACK, 0].map(() => deep(.012)));
    const glass = p.length / 3, [a, b] = DOOR_GLASS.classic[0].plane, look = unit([s * a, b, -1]); for (const [x, y, z] of [deep(0), ...line]) { p.push(x, y, z + WALL.classic); n.push(...look); }
    line.forEach((_, i) => { const j = (i + 1) % line.length; faces.push(glass, ...(s > 0 ? [glass + 1 + j, glass + 1 + i] : [glass + 1 + i, glass + 1 + j])); });
    const tube = (list, N = 10) => { const c = list.map(q => [mid[0] + s * q[0], q[1], mid[2] + q[2]]), rings = c.map((q, j) => { const t = unit(sub(c[Math.min(j + 1, c.length - 1)], c[Math.max(j - 1, 0)])), u = unit(cross(t, [0, 0, 1])), v = cross(t, u); return Array.from({ length: N }, (_, i) => { const w = i / N * 2 * Math.PI; return q.map((e, k) => e + list[j][3] * (u[k] * Math.cos(w) + v[k] * Math.sin(w))); }); }); skin(rings, rings.map((_, j) => c[Math.max(j - 1, 0)].map((e, k) => (e + c[j][k]) / 2))); };
    tube([[-.004, mid[1] - .030, .022, .0085], [-.018, .925, .030, .0078], [-.050, .905, .036, .0086], [-.070, .892, .040, .0105]]);
  }
  // [across, how far over the file's skin]: rows along z, their ends and outer edges sunk into it
  const sheet = (s, xs, zs) => { const start = p.length / 3, m = xs.length; zs.forEach(([z, up]) => xs.forEach(([x, over]) => { const e = .004, d = (shoulder(x + e) - shoulder(x - e)) / (2 * e); p.push(s * x, shoulder(x) + Math.min(up, over), z); n.push(...unit([-s * d, 1, 0])); }));
    for (let j = 1; j < zs.length; j++) for (let i = 1; i < m; i++) { const a = start + (j - 1) * m + i - 1, b = a + 1, c = a + m, d = c + 1; faces.push(...(s > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); } };
  const UP = .0045, along = (a, b) => [[a, -.006], [a + .02, UP], [(a + b) / 2, UP], [b - .02, UP], [b, -.006]];
  for (const s of [1, -1]) sheet(s, [[.812, -.05], [.8125, UP + .002], [.825, UP + .003], [.838, UP + .002], [.8385, -.004]], along(.36, .635));
  const painted = p.length / 3; for (const s of [1, -1]) sheet(s, [[.812, -.05], [.8125, UP - .001], ...[.825, .838, .846, .854, .862, .870, .878, .886, .894, .902, .910, .918].map(x => [x, UP - .001]), [.927, -.004]], along(.36, .88));
  return { p, n, faces, painted };
}
