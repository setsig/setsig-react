/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix generator (Byte mode, ECC Level M, Versions 1-10).
 * Produces an exact, scannable boolean matrix (true = dark module) for dynamic presence payloads.
 */
/**
 * Generates a scannable QR code matrix (boolean[][], true = dark module) for the given text payload.
 */
export declare function generateQRMatrix(text: string): boolean[][];
/**
 * Converts a QR matrix into an SVG path string (quiet zone included).
 */
export declare function qrMatrixToSvgPath(matrix: boolean[][], quietZone?: number): {
    viewBoxSize: number;
    pathData: string;
};
//# sourceMappingURL=qr.d.ts.map