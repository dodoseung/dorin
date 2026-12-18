// QR Model 2, byte mode, error correction M. Only the sizes used for the cards.
(function () {
  "use strict";

  // Data words per Reed–Solomon block and the alignment pattern centers.
  const sizes = [
    { version: 3, blocks: [44], parity: 26, centers: [6, 22] },
    { version: 5, blocks: [43, 43], parity: 24, centers: [6, 30] },
    { version: 8, blocks: [38, 38, 39, 39], parity: 22, centers: [6, 24, 42] },
    { version: 11, blocks: [50, 51, 51, 51, 51], parity: 30, centers: [6, 30, 54] }
  ];

  function dataLength(size) {
    return size.blocks.reduce((sum, count) => sum + count, 0);
  }

  function encode(bytes, utf8, size) {
    const bits = [];
    function append(value, count) {
      for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
    }

    if (utf8) {
      append(7, 4); // ECI assignment 26 explicitly identifies UTF-8.
      append(26, 8);
    }
    append(4, 4);
    append(bytes.length, size.version < 10 ? 8 : 16);
    for (const byte of bytes) append(byte, 8);
    const capacity = dataLength(size);
    append(0, Math.min(4, capacity * 8 - bits.length));

    const words = new Uint8Array(capacity);
    bits.forEach((bit, i) => { words[i >> 3] |= bit << (7 - i % 8); });
    const paddingStart = Math.ceil(bits.length / 8);
    for (let i = paddingStart; i < capacity; i++) {
      words[i] = (i - paddingStart) % 2 === 0 ? 0xec : 0x11;
    }
    return words;
  }

  function multiply(a, b) {
    // QR symbols use GF(256) with the primitive polynomial x⁸ + x⁴ + x³ + x² + 1.
    let product = 0;
    while (b) {
      if (b & 1) product ^= a;
      b >>>= 1;
      a <<= 1;
      if (a >= 256) a ^= 0x11d;
    }
    return product;
  }

  function interleave(words, size) {
    const generator = [1];
    let root = 1;
    for (let i = 0; i < size.parity; i++) {
      generator.push(0);
      for (let j = generator.length - 1; j > 0; j--) {
        generator[j] ^= multiply(generator[j - 1], root);
      }
      root = multiply(root, 2);
    }

    let offset = 0;
    const data = size.blocks.map(length => {
      const block = words.slice(offset, offset + length);
      offset += length;
      return block;
    });
    const checks = data.map(block => {
      const polynomial = new Uint8Array(block.length + size.parity);
      polynomial.set(block);
      for (let i = 0; i < block.length; i++) {
        const lead = polynomial[i];
        generator.forEach((coefficient, j) => {
          polynomial[i + j] ^= multiply(coefficient, lead);
        });
      }
      return polynomial.slice(block.length);
    });
    const result = [];
    for (const group of [data, checks]) {
      const longest = Math.max(...group.map(block => block.length));
      for (let i = 0; i < longest; i++) {
        for (const block of group) if (i < block.length) result.push(block[i]);
      }
    }
    return result;
  }

  function addCheckBits(value, polynomial, count) {
    let remainder = value << count;
    const degree = 31 - Math.clz32(polynomial);
    while (remainder >= 1 << degree) {
      remainder ^= polynomial << (31 - Math.clz32(remainder) - degree);
    }
    return (value << count) | remainder;
  }

  function frame(size, mask) {
    const n = size.version * 4 + 17;
    const grid = Array.from({ length: n }, () => Array(n).fill(null));
    for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = 1 - i % 2;

    function target(cx, cy, radius) {
      for (let y = Math.max(cy - radius, 0); y <= Math.min(cy + radius, n - 1); y++) {
        for (let x = Math.max(cx - radius, 0); x <= Math.min(cx + radius, n - 1); x++) {
          const ring = Math.max(Math.abs(x - cx), Math.abs(y - cy));
          grid[y][x] = Number(radius === 4 ? ring !== 2 && ring !== 4 : ring !== 1);
        }
      }
    }
    target(3, 3, 4);
    target(n - 4, 3, 4);
    target(3, n - 4, 4);
    for (const x of size.centers) {
      for (const y of size.centers) {
        if ((x === 6 && (y === 6 || y === n - 7)) || (y === 6 && x === n - 7)) continue;
        target(x, y, 2);
      }
    }

    if (size.version >= 7) {
      const version = addCheckBits(size.version, 0x1f25, 12);
      for (let i = 0; i < 18; i++) {
        const x = n - 11 + i % 3;
        const y = Math.floor(i / 3);
        grid[y][x] = grid[x][y] = (version >> i) & 1;
      }
    }

    // Error correction M has format prefix 00.
    const format = addCheckBits(mask, 0x537, 10) ^ 0x5412;
    const bit = i => (format >> i) & 1;
    for (let i = 0; i < 6; i++) grid[i][8] = bit(i);
    grid[7][8] = bit(6);
    grid[8][8] = bit(7);
    grid[8][7] = bit(8);
    for (let i = 9; i < 15; i++) grid[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) grid[8][n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) grid[n - 15 + i][8] = bit(i);
    grid[n - 8][8] = 1;
    return grid;
  }

  const masks = [
    (x, y) => (x + y) % 2,
    (x, y) => y % 2,
    x => x % 3,
    (x, y) => (x + y) % 3,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
    (x, y) => (x * y) % 2 + (x * y) % 3,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2,
    (x, y) => ((x + y) % 2 + (x * y) % 3) % 2
  ];

  function draw(size, words, mask) {
    const grid = frame(size, mask);
    let cursor = 0;
    let upwards = true;
    for (let right = grid.length - 1; right > 0; right -= 2) {
      if (right === 6) right--; // Skip the vertical timing pattern.
      for (let line = 0; line < grid.length; line++) {
        const y = upwards ? grid.length - 1 - line : line;
        for (let x = right; x >= right - 1; x--) {
          if (grid[y][x] !== null) continue;
          const word = words[cursor >> 3] || 0;
          const bit = (word >> (7 - cursor % 8)) & 1;
          grid[y][x] = bit ^ Number(masks[mask](x, y) === 0);
          cursor++;
        }
      }
      upwards = !upwards;
    }
    return grid;
  }

  function penalty(grid) {
    let score = 0;
    let dark = 0;
    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid.length; x++) {
        const cell = grid[y][x];
        dark += cell;
        if (x && y && cell === grid[y - 1][x] && cell === grid[y][x - 1] &&
            cell === grid[y - 1][x - 1]) score += 3;
      }
      for (const line of [grid[y], grid.map(row => row[y])]) {
        const pattern = line.join("");
        for (const run of pattern.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
        const targets = pattern.match(/(?=00001011101|10111010000)/g) || [];
        score += 40 * targets.length;
      }
    }
    return score + 10 * Math.floor(Math.abs(20 * dark / grid.length ** 2 - 10));
  }

  function matrix(text) {
    if (typeof text !== "string" || !text.trim()) throw new Error("QR에 담을 주소를 입력해 주세요.");
    const bytes = new TextEncoder().encode(text);
    const utf8 = bytes.some(byte => byte > 127);
    const size = sizes.find(item => {
      const headerBits = (utf8 ? 12 : 0) + 4 + (item.version < 10 ? 8 : 16);
      return bytes.length * 8 + headerBits <= dataLength(item) * 8;
    });
    if (!size) throw new Error("QR 주소가 너무 깁니다. 한글 포함 250바이트, 영문 주소 251바이트 이내로 줄여 주세요.");
    const words = interleave(encode(bytes, utf8, size), size);
    let bestScore = Infinity;
    let best;
    for (let mask = 0; mask < masks.length; mask++) {
      const grid = draw(size, words, mask);
      const score = penalty(grid);
      if (score < bestScore) {
        best = grid;
        bestScore = score;
      }
    }

    return best;
  }
  function svg(text) {
    const best = matrix(text);
    const side = best.length + 8;
    const paths = [];
    best.forEach((row, y) => {
      for (const run of row.join("").matchAll(/1+/g)) {
        const width = run[0].length;
        paths.push(`M${run.index + 4} ${y + 4}h${width}v1h-${width}z`);
      }
    });
    return `<svg width="45mm" height="45mm" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges" role="img" aria-label="dorin 웹페이지 QR 코드"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${paths.join("")}"/></svg>`;
  }

  // Validate with URL but retain the exact string, including fragment and escapes.
  function webAddress(input) {
    const text = input.trim();
    let url;
    try { url = new URL(text); } catch {}
    if (!url || !/^https?:\/\/[^\/\\?#]/i.test(text) || !url.hostname || /[\s\\\x00-\x1f\x7f]/.test(text)) {
      throw new Error("https:// 또는 http://로 시작하는 웹페이지 주소를 입력해 주세요.");
    }
    if (url.username || url.password) throw new Error("로그인 정보가 포함되지 않은 주소를 입력해 주세요.");
    return text;
  }

  globalThis.CardQR = { svg, matrix, webAddress };
})();
