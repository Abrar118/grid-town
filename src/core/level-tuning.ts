/** Written by scripts/tune-levels.mjs: islands proven to allow 3 stars, and the score goals. Do not edit by hand. */
export interface LevelTuning {
  seeds: number[];
  targets: [number, number];
  stars: [number, number, number];
}

export const LEVEL_TUNING: Record<number, LevelTuning> = {
  1: { seeds: [37, 35, 2], targets: [33, 80], stars: [80, 120, 160] },
  2: { seeds: [39, 5, 12], targets: [47, 93], stars: [93, 139, 185] },
  3: { seeds: [10, 31, 28], targets: [28, 70], stars: [70, 105, 140] },
  4: { seeds: [16, 19, 30], targets: [34, 68], stars: [68, 102, 135] },
  5: { seeds: [40, 4, 8], targets: [29, 70], stars: [70, 105, 140] },
  6: { seeds: [39, 12, 27], targets: [26, 70], stars: [70, 100, 130] },
  7: { seeds: [31, 12, 9], targets: [25, 65], stars: [65, 93, 120] },
  8: { seeds: [2, 28, 8], targets: [31, 62], stars: [62, 89, 115] },
  9: { seeds: [19, 21, 34], targets: [22, 59], stars: [59, 85, 110] },
  10: { seeds: [21, 20, 39], targets: [37, 73], stars: [73, 104, 135] },
  11: { seeds: [36, 16, 20], targets: [29, 63], stars: [63, 87, 110] },
  12: { seeds: [7, 33, 4], targets: [36, 71], stars: [71, 98, 125] },
  13: { seeds: [38, 19, 4], targets: [18, 57], stars: [57, 79, 100] },
  14: { seeds: [22, 21, 4], targets: [27, 68], stars: [68, 94, 120] },
  15: { seeds: [36, 8, 38], targets: [18, 71], stars: [71, 98, 125] },
  16: { seeds: [32, 23, 22], targets: [36, 75], stars: [75, 100, 125] },
  17: { seeds: [33, 26, 18], targets: [29, 81], stars: [81, 108, 135] },
  18: { seeds: [32, 10, 16], targets: [31, 93], stars: [93, 124, 155] },
  19: { seeds: [11, 21, 33], targets: [23, 78], stars: [78, 104, 130] },
  20: { seeds: [12, 26, 4], targets: [55, 111], stars: [111, 148, 185] },
  21: { seeds: [25, 21, 22], targets: [22, 65], stars: [65, 85, 105] },
  22: { seeds: [2, 30, 8], targets: [31, 78], stars: [78, 102, 125] },
  23: { seeds: [15, 6, 16], targets: [15, 78], stars: [78, 102, 125] },
  24: { seeds: [4, 26, 32], targets: [21, 47], stars: [47, 61, 75] },
  25: { seeds: [27, 36, 10], targets: [34, 87], stars: [87, 114, 140] },
  26: { seeds: [31, 30, 8], targets: [35, 70], stars: [70, 90, 110] },
  27: { seeds: [4, 1, 3], targets: [21, 67], stars: [67, 86, 105] },
  28: { seeds: [1, 33, 9], targets: [42, 83], stars: [83, 107, 130] },
  29: { seeds: [14, 18, 23], targets: [18, 67], stars: [67, 86, 105] },
  30: { seeds: [31, 24, 36], targets: [34, 96], stars: [96, 123, 150] },
  31: { seeds: [34, 26, 35], targets: [36, 102], stars: [102, 129, 155] },
  32: { seeds: [35, 16, 3], targets: [15, 59], stars: [59, 75, 90] },
  33: { seeds: [36, 4, 6], targets: [32, 76], stars: [76, 96, 115] },
  34: { seeds: [28, 11, 12], targets: [21, 73], stars: [73, 92, 110] },
  35: { seeds: [13, 31, 29], targets: [53, 122], stars: [122, 154, 185] },
};
