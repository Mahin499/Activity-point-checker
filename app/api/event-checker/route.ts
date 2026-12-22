import { NextResponse, type NextRequest } from "next/server";
import { admin } from "@/lib/appwrite-server";
import { hmacHex } from "@/lib/auth-helpers";
import { configured, site } from "@/lib/config";
import {
  analyzeAndPersistEvent,
  MAX_EVENT_FILE_BYTES,
  MAX_EVENT_TEXT_LENGTH,
} from "@/lib/event-checker";
import {
  EVENT_CHECKER_UNAVAILABLE_MESSAGE,
  hasEventCheckerGroqKey,
} from "@/lib/event-checker-groq";
import { GroqServiceError } from "@/lib/groq-manager";
import { PointUpDB, Problem } from "@/lib/pointup-db";

export const maxDuration = 120;

function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  if (!configured || !process.env.APPWRITE_API_KEY) {
    return NextResponse.json(
      { error: "Event Checker service is not configured." },
      { status: 503 },
    );
  }

  const originHeader = req.headers.get("origin");
  if (originHeader && site) {
    try {
      if (originHeader !== new URL(site).origin) {
        return NextResponse.json({ error: "Origin mismatch." }, { status: 403 });
      }
    } catch {
      // Ignore invalid site URL in test environments
    }
  }

  if (!hasEventCheckerGroqKey()) {
    return NextResponse.json(
      { error: EVENT_CHECKER_UNAVAILABLE_MESSAGE },
      { status: 503 },
    );
  }

  const { tables } = admin();
  const db = new PointUpDB(tables, "public-event-checker");
  const key = process.env.APPWRITE_API_KEY;

  try {
    let whatsappText = "";
    let posterBytes: Buffer | undefined;
    let allowPoster = false;
    let honeypot = "";

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      honeypot = String(form.get("website") || "").trim();
      whatsappText = String(form.get("whatsappText") || "").slice(
        0,
        MAX_EVENT_TEXT_LENGTH,
      );
      allowPoster = form.get("allowPoster")==="yes";
      const file = form.get("poster");
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_EVENT_FILE_BYTES) {
          throw new Problem("Upload a file smaller than 6 MB.", 400);
        }
        posterBytes = Buffer.from(await file.arrayBuffer());
      }
    } else if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        whatsappText?: string;
        posterBase64?: string;
        website?: string;
      };
      honeypot = String(body.website || "").trim();
      whatsappText = String(body.whatsappText || "").slice(
        0,
        MAX_EVENT_TEXT_LENGTH,
      );
      if (body.posterBase64) {
        const clean = body.posterBase64.replace(/^data:[^;]+;base64,/, "");
        const buf = Buffer.from(clean, "base64");
        if (buf.length > MAX_EVENT_FILE_BYTES) {
          throw new Problem("Upload a file smaller than 6 MB.", 400);
        }
        posterBytes = buf;
      }
    } else {
      throw new Problem("Unsupported request format.", 400);
    }

    if (honeypot) {
      return NextResponse.json(
        { error: "Automated submission rejected." },
        { status: 400 },
      );
    }

    if (!whatsappText.trim() && !posterBytes?.length) {
      throw new Problem(
        "Paste an event announcement or upload an event poster.",
        400,
      );
    }

    // Per-IP sliding window throttle for public endpoint
    const ipHash = hmacHex(key, "evcheck-ip:" + clientIp(req));
    await db.throttle(ipHash, 12, 15 * 60 * 1000);

    const result = await analyzeAndPersistEvent(db, {
      whatsappText,
      posterBytes,
      allowPoster,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof Problem) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof GroqServiceError) {
      return NextResponse.json(
        { error: EVENT_CHECKER_UNAVAILABLE_MESSAGE },
        { status: 503 },
      );
    }
    const msg =
      err instanceof Error
        ? err.message
        : "Unable to analyze this event right now.";
    const clientErr =
      /upload|smaller|invalid|paste/i.test(msg) ? 400 : 500;
    return NextResponse.json(
      {
        error:
          clientErr === 400
            ? msg
            : "AI analysis failed. Please try again.",
      },
      { status: clientErr },
    );
  }
}
