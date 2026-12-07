"use client";
import * as React from "react";
import { useSetsigContext } from "../context.js";
/**
 * useSetsigVerify executes atomic physical presence verification against the setsig engine.
 */
export function useSetsigVerify() {
    const { apiUrl, config } = useSetsigContext();
    const [isVerifying, setIsVerifying] = React.useState(false);
    const [lastResult, setLastResult] = React.useState(null);
    const [error, setError] = React.useState(null);
    const verify = React.useCallback(async (params) => {
        setIsVerifying(true);
        setError(null);
        try {
            const telemetry = {
                latitude: params.coordinates.latitude,
                longitude: params.coordinates.longitude,
                accuracy_meters: params.coordinates.accuracy,
            };
            if (params.coordinates.altitude !== undefined) {
                telemetry.altitude_meters = params.coordinates.altitude;
            }
            const rawPlatform = params.attestationPlatform ?? params.attestationProvider ?? "web_none";
            const platform = rawPlatform === "apple_app_attest" ? "ios_app_attest" : rawPlatform;
            const payload = {
                qr_payload: params.qrPayload,
                client_binding: {
                    client_token: params.clientToken,
                    user_ref: params.userRef ?? "",
                    user_identity_hash: params.userIdentityHash ?? params.userHash ?? "",
                },
                telemetry,
                attestation: {
                    platform,
                    token: params.attestationToken ?? "",
                },
            };
            if (params.visualProof) {
                payload.visual_proof = {
                    image_hash_sha256: params.visualProof.imageHashSha256,
                    storage_key: params.visualProof.storageKey,
                    captured_at: params.visualProof.capturedAt,
                    liveness_score: params.visualProof.livenessScore,
                };
            }
            const res = await fetch(`${apiUrl}/v1/sessions/verify`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${config.apiKey}`,
                    "X-Setsig-Client": "sdk-react/1.0.1",
                },
                body: JSON.stringify(payload),
            });
            const envelope = await res.json();
            if (!res.ok) {
                const errMsg = envelope.message || envelope.error || "Verification rejected";
                const details = envelope.details;
                const failedResult = {
                    status: "rejected",
                    sessionId: envelope.session_id || "",
                    distanceMeters: Number(details?.distance_meters ?? envelope.distance_meters ?? 0),
                    verifiedAt: new Date().toISOString(),
                    proofSignature: "",
                    error: errMsg,
                };
                setLastResult(failedResult);
                setError(errMsg);
                return failedResult;
            }
            const data = envelope.data || envelope;
            const verification = data.verification;
            const proof = data.proof;
            const successResult = {
                status: data.status === "rejected" ? "rejected" : "verified",
                sessionId: data.session_id || data.sessionId || "",
                distanceMeters: Number(verification?.distance_meters ?? data.distance_meters ?? data.distanceMeters ?? 0),
                verifiedAt: String(proof?.ntp_timestamp ?? data.verified_at ?? data.verifiedAt ?? new Date().toISOString()),
                proofSignature: String(proof?.signature ?? data.proof_signature ?? data.proofSignature ?? ""),
            };
            setLastResult(successResult);
            return successResult;
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : "Verification network error";
            setError(msg);
            const errResult = {
                status: "rejected",
                sessionId: "",
                distanceMeters: 0,
                verifiedAt: new Date().toISOString(),
                proofSignature: "",
                error: msg,
            };
            setLastResult(errResult);
            return errResult;
        }
        finally {
            setIsVerifying(false);
        }
    }, [apiUrl, config.apiKey]);
    return {
        verify,
        isVerifying,
        lastResult,
        error,
    };
}
//# sourceMappingURL=useSetsigVerify.js.map