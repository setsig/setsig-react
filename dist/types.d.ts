export interface SetsigConfig {
    apiKey: string;
    apiUrl?: string;
    tenantId?: string;
}
export interface KioskTokenData {
    tokenId: string;
    qrPayload: string;
    expiresAt: number | string;
    ttlRemaining: number;
}
export interface Coordinates {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude?: number;
}
export interface VisualProofData {
    imageHashSha256: string;
    storageKey: string;
    capturedAt: string;
    livenessScore?: number;
}
export interface VerifySessionParams {
    qrPayload: string;
    clientToken: string;
    userRef?: string;
    userIdentityHash?: string;
    /** @deprecated Use userIdentityHash instead */
    userHash?: string;
    coordinates: Coordinates;
    visualProof?: VisualProofData;
    attestationPlatform?: "ios_app_attest" | "google_play_integrity" | "web_none";
    /** @deprecated Use attestationPlatform instead */
    attestationProvider?: "apple_app_attest" | "ios_app_attest" | "google_play_integrity" | "web_none";
    attestationToken?: string;
}
export interface VerifySessionResult {
    status: "verified" | "rejected";
    sessionId: string;
    distanceMeters: number;
    verifiedAt: string;
    proofSignature: string;
    error?: string;
}
//# sourceMappingURL=types.d.ts.map