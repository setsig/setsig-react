"use client";

import * as React from "react";
import { useSetsigContext } from "../context.js";
import type { VerifySessionParams, VerifySessionResult } from "../types.js";

export interface UseSetsigVerifyReturn {
  verify: (params: VerifySessionParams) => Promise<VerifySessionResult>;
  isVerifying: boolean;
  lastResult: VerifySessionResult | null;
  error: string | null;
}

/**
 * useSetsigVerify executes atomic physical presence verification against the setsig engine.
 */
export function useSetsigVerify(): UseSetsigVerifyReturn {
  const { apiUrl, config } = useSetsigContext();
  const [isVerifying, setIsVerifying] = React.useState<boolean>(false);
  const [lastResult, setLastResult] = React.useState<VerifySessionResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const verify = React.useCallback(
    async (params: VerifySessionParams): Promise<VerifySessionResult> => {
      setIsVerifying(true);
      setError(null);

      try {
        const telemetry: Record<string, unknown> = {
          latitude: params.coordinates.latitude,
          longitude: params.coordinates.longitude,
          accuracy_meters: params.coordinates.accuracy,
        };

        if (params.coordinates.altitude !== undefined) {
          telemetry.altitude_meters = params.coordinates.altitude;
        }

        const payload: Record<string, unknown> = {
          qr_payload: params.qrPayload,
          client_binding: {
            client_token: params.clientToken,
            user_hash: params.userHash || "",
          },
          telemetry,
          attestation: {
            provider: params.attestationProvider || "web_none",
            token: params.attestationToken || "",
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
            "X-Setsig-Client": "sdk-react/1.0.0",
          },
          body: JSON.stringify(payload),
        });

        const envelope = await res.json();

        if (!res.ok) {
          const errMsg = envelope.error || envelope.message || "Verification rejected";
          const failedResult: VerifySessionResult = {
            status: "rejected",
            sessionId: envelope.session_id || "",
            distanceMeters: envelope.distance_meters || 0,
            verifiedAt: new Date().toISOString(),
            proofSignature: "",
            error: errMsg,
          };
          setLastResult(failedResult);
          setError(errMsg);
          return failedResult;
        }

        const data = envelope.data || envelope;
        const successResult: VerifySessionResult = {
          status: "verified",
          sessionId: data.session_id || data.sessionId,
          distanceMeters: data.distance_meters || data.distanceMeters || 0,
          verifiedAt: data.verified_at || data.verifiedAt || new Date().toISOString(),
          proofSignature: data.proof_signature || data.proofSignature || "",
        };

        setLastResult(successResult);
        return successResult;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Verification network error";
        setError(msg);
        const errResult: VerifySessionResult = {
          status: "rejected",
          sessionId: "",
          distanceMeters: 0,
          verifiedAt: new Date().toISOString(),
          proofSignature: "",
          error: msg,
        };
        setLastResult(errResult);
        return errResult;
      } finally {
        setIsVerifying(false);
      }
    },
    [apiUrl, config.apiKey]
  );

  return {
    verify,
    isVerifying,
    lastResult,
    error,
  };
}

