
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, i + chunkSize),
    );
  }

  return btoa(binary);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  try {
    const authorization = request.headers.get("Authorization");

    if (!authorization) {
      return json({ error: "Authorization is required." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKeysRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");

    let publishableKey =
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
      Deno.env.get("SUPABASE_ANON_KEY");

    if (!publishableKey && publishableKeysRaw) {
      try {
        publishableKey = JSON.parse(publishableKeysRaw).default;
      } catch {
        // Configuration is checked below.
      }
    }

    const supabaseKey = publishableKey;
    const geminiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !supabaseKey) {
      return json(
        { error: "Supabase function configuration is incomplete." },
        500,
      );
    }

    if (!geminiKey) {
      return json(
        {
          error:
            "AI analysis is not configured yet. Add GEMINI_API_KEY to Edge Function secrets.",
        },
        503,
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: {
        headers: { Authorization: authorization },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: userData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !userData.user) {
      return json(
        {
          error:
            "Your login session is invalid. Please sign in again.",
        },
        401,
      );
    }

    const body = await request.json();

    const description =
      typeof body.description === "string"
        ? body.description.slice(0, 3000)
        : "";

    const imagePath =
      typeof body.imagePath === "string"
        ? body.imagePath
        : null;

    if (!description.trim() && !imagePath) {
      return json(
        { error: "Add a description or photograph to analyse." },
        400,
      );
    }

    const parts: Array<Record<string, unknown>> = [
      {
        text: `You are assisting a civic issue reporting app.

Analyse only the supplied evidence. Do not claim certainty about causes, ownership, exact location, or public danger unless directly visible. If evidence is insufficient, say so.

Return valid JSON only with these fields:
- category: one of Road damage, Garbage, Drainage, Streetlights, Water supply, Public safety, Other
- severity: one of low, medium, high, critical
- summary: one or two factual sentences
- suggestedDescription: a concise neutral report description
- recommendedAction: one practical next step
- confidence: low, medium, high

Do not invent facts.

Severity guide:
- low = minor inconvenience
- medium = noticeable issue
- high = significant disruption or possible safety concern
- critical = immediate serious danger clearly supported by evidence

User description: ${
          description.trim() || "No written description provided."
        }`,
      },
    ];

    if (imagePath) {
      const expectedPrefix = `${userData.user.id}/`;

      if (
        !imagePath.startsWith(expectedPrefix) ||
        imagePath.includes("..")
      ) {
        return json(
          {
            error:
              "The image path does not belong to your account.",
          },
          403,
        );
      }

      const { data: signed, error: signedError } =
        await supabase.storage
          .from("civic-reports")
          .createSignedUrl(imagePath, 120);

      if (signedError || !signed?.signedUrl) {
        return json(
          {
            error:
              "Could not access the uploaded report photograph.",
          },
          400,
        );
      }

      const imageResponse = await fetch(signed.signedUrl);

      if (!imageResponse.ok) {
        return json(
          {
            error:
              "Could not download the report photograph for analysis.",
          },
          400,
        );
      }

      const contentType =
        imageResponse.headers.get("content-type") || "image/jpeg";

      if (
        !["image/jpeg", "image/png", "image/webp"].includes(
          contentType,
        )
      ) {
        return json(
          {
            error:
              "Only JPEG, PNG, and WebP images can be analysed.",
          },
          415,
        );
      }

      const imageBytes = new Uint8Array(
        await imageResponse.arrayBuffer(),
      );

      if (imageBytes.byteLength > 10 * 1024 * 1024) {
        return json(
          {
            error:
              "The image is larger than the 10 MB analysis limit.",
          },
          413,
        );
      }

      parts.push({
        inlineData: {
          mimeType: contentType,
          data: toBase64(imageBytes),
        },
      });
    }

    const geminiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      },
    );

    const geminiData = await geminiResponse.json();

    if (!geminiResponse.ok) {
      console.error(
        "Gemini request failed:",
        geminiData?.error?.message || geminiResponse.status,
      );

      return json(
        {
          error:
            "The AI service could not analyse this report. You can still submit it manually.",
        },
        502,
      );
    }

    const responseText =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("");

    if (!responseText) {
      return json(
        {
          error:
            "The AI service returned an empty analysis. You can still submit manually.",
        },
        502,
      );
    }

    let analysis: Record<string, unknown>;

    try {
      analysis = JSON.parse(responseText);
    } catch {
      return json(
        {
          error:
            "The AI service returned an unreadable result. You can still submit manually.",
        },
        502,
      );
    }

    const categories = [
      "Road damage",
      "Garbage",
      "Drainage",
      "Streetlights",
      "Water supply",
      "Public safety",
      "Other",
    ];

    const severities = [
      "low",
      "medium",
      "high",
      "critical",
    ];

    if (!categories.includes(String(analysis.category))) {
      analysis.category = "Other";
    }

    if (!severities.includes(String(analysis.severity))) {
      analysis.severity = "medium";
    }

    if (
      !["low", "medium", "high"].includes(
        String(analysis.confidence),
      )
    ) {
      analysis.confidence = "low";
    }

    return json({ analysis });
  } catch (error) {
    console.error("analyze-report error:", error);

    return json(
      {
        error:
          "Unexpected analysis error. You can still submit the report manually.",
      },
      500,
    );
  }
});
