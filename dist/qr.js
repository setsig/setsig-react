/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix generator (Byte mode, ECC Level M, Versions 1-10).
 * Produces an exact, scannable boolean matrix (true = dark module) for dynamic presence payloads.
 */
// Version 1..10 specs for Error Correction Level M:
// [totalCodewords, ecCodewordsPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw]
const VERSION_M_SPECS = [
    [0, 0, 0, 0, 0, 0], // placeholder index 0
    [26, 10, 1, 16, 0, 0], // v1 (21x21)
    [44, 16, 1, 28, 0, 0], // v2 (25x25)
    [70, 26, 1, 44, 0, 0], // v3 (29x29)
    [100, 18, 2, 32, 0, 0], // v4 (33x33)
    [134, 24, 2, 43, 0, 0], // v5 (37x37)
    [172, 16, 4, 27, 0, 0], // v6 (41x41)
    [196, 18, 4, 31, 0, 0], // v7 (45x45)
    [242, 22, 2, 38, 2, 39], // v8 (49x49)
    [292, 22, 3, 36, 2, 37], // v9 (53x53)
    [346, 26, 4, 43, 1, 44], // v10 (57x57)
];
const ALIGNMENT_POSITIONS = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
];
// GF(256) log/antilog tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100)
            x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
        GF_EXP[i] = GF_EXP[i - 255] ?? 0;
    }
})();
function gfMul(a, b) {
    if (a === 0 || b === 0)
        return 0;
    return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}
function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
        const next = new Uint8Array(poly.length + 1);
        const factor = GF_EXP[i] ?? 1;
        for (let j = 0; j < poly.length; j++) {
            const p = poly[j] ?? 0;
            next[j] = (next[j] ?? 0) ^ p;
            next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(p, factor);
        }
        poly = next;
    }
    return poly;
}
function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
        const factor = (data[i] ?? 0) ^ (rem[0] ?? 0);
        for (let j = 0; j < ecCount - 1; j++) {
            rem[j] = rem[j + 1] ?? 0;
        }
        rem[ecCount - 1] = 0;
        for (let j = 0; j < ecCount; j++) {
            rem[j] = (rem[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
        }
    }
    return rem;
}
function selectVersion(byteLen) {
    for (let v = 1; v < VERSION_M_SPECS.length; v++) {
        const spec = VERSION_M_SPECS[v];
        if (!spec)
            continue;
        const totalDataCw = spec[2] * spec[3] + spec[4] * spec[5];
        const charCountBits = v <= 9 ? 8 : 16;
        const maxBytes = Math.floor((totalDataCw * 8 - 4 - charCountBits) / 8);
        if (byteLen <= maxBytes)
            return v;
    }
    throw new Error("QR payload exceeds supported version 10 capacity");
}
function buildCodewords(bytes, version) {
    const spec = VERSION_M_SPECS[version];
    if (!spec)
        throw new Error(`Unsupported QR version ${version}`);
    const [totalCw, ecPerBlock, g1Blocks, g1DataCw, g2Blocks, g2DataCw] = spec;
    const totalDataCw = g1Blocks * g1DataCw + g2Blocks * g2DataCw;
    const bits = [];
    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) {
            bits.push((val >>> i) & 1);
        }
    };
    // Byte mode indicator (0100)
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) {
        pushBits(bytes[i] ?? 0, 8);
    }
    // Terminator (up to 4 zero bits)
    const capacityBits = totalDataCw * 8;
    const terminator = Math.min(4, capacityBits - bits.length);
    pushBits(0, terminator);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) {
        bits.push(0);
    }
    const dataCw = new Uint8Array(totalDataCw);
    const byteCount = bits.length / 8;
    for (let i = 0; i < byteCount; i++) {
        let b = 0;
        for (let j = 0; j < 8; j++) {
            b = (b << 1) | (bits[i * 8 + j] ?? 0);
        }
        dataCw[i] = b;
    }
    // Pad codewords 0xEC, 0x11
    let padIdx = 0;
    for (let i = byteCount; i < totalDataCw; i++) {
        dataCw[i] = padIdx % 2 === 0 ? 0xec : 0x11;
        padIdx++;
    }
    // Split into blocks and compute RS error correction
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < g1Blocks; b++) {
        const block = dataCw.slice(offset, offset + g1DataCw);
        offset += g1DataCw;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, ecPerBlock));
    }
    for (let b = 0; b < g2Blocks; b++) {
        const block = dataCw.slice(offset, offset + g2DataCw);
        offset += g2DataCw;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, ecPerBlock));
    }
    // Interleave data codewords, then EC codewords
    const result = new Uint8Array(totalCw);
    let pos = 0;
    const maxDataLen = Math.max(g1DataCw, g2DataCw);
    for (let i = 0; i < maxDataLen; i++) {
        for (const block of dataBlocks) {
            if (i < block.length) {
                result[pos++] = block[i] ?? 0;
            }
        }
    }
    for (let i = 0; i < ecPerBlock; i++) {
        for (const block of ecBlocks) {
            result[pos++] = block[i] ?? 0;
        }
    }
    return result;
}
function formatInfoBits(mask) {
    // Error correction level M = 00
    const data = (0b00 << 3) | (mask & 0b111);
    let rem = data << 10;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) {
            rem ^= poly << (i - 10);
        }
    }
    return ((data << 10) | rem) ^ 0x5412;
}
function versionInfoBits(version) {
    let rem = version << 12;
    const poly = 0b1111100100101;
    for (let i = 17; i >= 12; i--) {
        if ((rem >>> i) & 1) {
            rem ^= poly << (i - 12);
        }
    }
    return (version << 12) | rem;
}
function maskCondition(mask, r, c) {
    switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
}
function placeFunctionPatterns(size, version, modules, isFunction) {
    const setFunc = (r, c, dark) => {
        if (r < 0 || r >= size || c < 0 || c >= size)
            return;
        const row = modules[r];
        const fRow = isFunction[r];
        if (row && fRow) {
            row[c] = dark;
            fRow[c] = true;
        }
    };
    // Finder patterns + separators
    const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
                    (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                setFunc(top + dr, left + dc, dark);
            }
        }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
        setFunc(6, i, i % 2 === 0);
        setFunc(i, 6, i % 2 === 0);
    }
    // Alignment patterns
    const align = ALIGNMENT_POSITIONS[version] ?? [];
    for (const r of align) {
        for (const c of align) {
            if (isFunction[r]?.[c])
                continue;
            for (let dr = -2; dr <= 2; dr++) {
                for (let dc = -2; dc <= 2; dc++) {
                    const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
                    setFunc(r + dr, c + dc, dark);
                }
            }
        }
    }
    // Reserve format info areas & dark module
    for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
            setFunc(8, i, false);
            setFunc(i, 8, false);
        }
    }
    for (let i = size - 8; i < size; i++) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
    }
    setFunc(size - 8, 8, true);
    // Version info areas (versions >= 7)
    if (version >= 7) {
        const vBits = versionInfoBits(version);
        for (let i = 0; i < 18; i++) {
            const bit = ((vBits >>> i) & 1) === 1;
            const a = Math.floor(i / 3);
            const b = size - 11 + (i % 3);
            setFunc(a, b, bit);
            setFunc(b, a, bit);
        }
    }
}
function applyFormatInfo(size, mask, modules) {
    const bits = formatInfoBits(mask);
    const set = (r, c, bit) => {
        const row = modules[r];
        if (row)
            row[c] = bit;
    };
    for (let i = 0; i <= 5; i++)
        set(8, i, ((bits >>> (14 - i)) & 1) === 1);
    set(8, 7, ((bits >>> 8) & 1) === 1);
    set(8, 8, ((bits >>> 7) & 1) === 1);
    set(7, 8, ((bits >>> 6) & 1) === 1);
    for (let i = 9; i < 15; i++)
        set(14 - i, 8, ((bits >>> (14 - i)) & 1) === 1);
    for (let i = 0; i < 8; i++)
        set(size - 1 - i, 8, ((bits >>> (14 - i)) & 1) === 1);
    for (let i = 8; i < 15; i++)
        set(8, size - 15 + i, ((bits >>> (14 - i)) & 1) === 1);
}
function penaltyScore(modules) {
    const size = modules.length;
    let score = 0;
    // Rule 1: runs of 5+ same-color modules
    for (let r = 0; r < size; r++) {
        let runColor = false;
        let runLen = 0;
        for (let c = 0; c < size; c++) {
            const color = modules[r]?.[c] ?? false;
            if (color === runColor) {
                runLen++;
                if (runLen === 5)
                    score += 3;
                else if (runLen > 5)
                    score += 1;
            }
            else {
                runColor = color;
                runLen = 1;
            }
        }
    }
    for (let c = 0; c < size; c++) {
        let runColor = false;
        let runLen = 0;
        for (let r = 0; r < size; r++) {
            const color = modules[r]?.[c] ?? false;
            if (color === runColor) {
                runLen++;
                if (runLen === 5)
                    score += 3;
                else if (runLen > 5)
                    score += 1;
            }
            else {
                runColor = color;
                runLen = 1;
            }
        }
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
            const v = modules[r]?.[c] ?? false;
            if (v === modules[r]?.[c + 1] && v === modules[r + 1]?.[c] && v === modules[r + 1]?.[c + 1]) {
                score += 3;
            }
        }
    }
    return score;
}
/**
 * Generates a scannable QR code matrix (boolean[][], true = dark module) for the given text payload.
 */
export function generateQRMatrix(text) {
    const bytes = new TextEncoder().encode(text);
    const version = selectVersion(bytes.length);
    const size = version * 4 + 17;
    const codewords = buildCodewords(bytes, version);
    const baseModules = Array.from({ length: size }, () => Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => Array(size).fill(false));
    placeFunctionPatterns(size, version, baseModules, isFunction);
    // Place data bits in zigzag upward/downward columns
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6)
            right = 5;
        const upward = ((right + 1) & 2) === 0;
        for (let vert = 0; vert < size; vert++) {
            const r = upward ? size - 1 - vert : vert;
            for (let j = 0; j < 2; j++) {
                const c = right - j;
                if (isFunction[r]?.[c])
                    continue;
                let dark = false;
                if (bitIdx < totalBits) {
                    const cw = codewords[bitIdx >>> 3] ?? 0;
                    dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
                    bitIdx++;
                }
                const row = baseModules[r];
                if (row)
                    row[c] = dark;
            }
        }
    }
    // Choose optimal mask (0..7)
    let bestMask = 0;
    let bestScore = Infinity;
    let bestMatrix = baseModules;
    for (let mask = 0; mask < 8; mask++) {
        const candidate = baseModules.map((row, r) => row.map((val, c) => (isFunction[r]?.[c] ? val : val !== maskCondition(mask, r, c))));
        applyFormatInfo(size, mask, candidate);
        const s = penaltyScore(candidate);
        if (s < bestScore) {
            bestScore = s;
            bestMask = mask;
            bestMatrix = candidate;
        }
    }
    // Keep bestMask referenced cleanly
    applyFormatInfo(size, bestMask, bestMatrix);
    return bestMatrix;
}
/**
 * Converts a QR matrix into an SVG path string (quiet zone included).
 */
export function qrMatrixToSvgPath(matrix, quietZone = 2) {
    const n = matrix.length;
    const viewBoxSize = n + quietZone * 2;
    const parts = [];
    for (let r = 0; r < n; r++) {
        const row = matrix[r];
        if (!row)
            continue;
        for (let c = 0; c < n; c++) {
            if (row[c]) {
                parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
            }
        }
    }
    return { viewBoxSize, pathData: parts.join("") };
}
//# sourceMappingURL=qr.js.map