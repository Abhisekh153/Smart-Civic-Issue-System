
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET_NAME = "civic-reports";
const MAX_IMAGES = 5;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(
      i,
      Math.min(i + chunkSize, bytes.length)
    );

    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

function cleanMimeType(type: string): string {
  return type.split(";")[0].trim().toLowerCase();
}

function extractJson(text: string): Record<string, unknown> {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const parsed = JSON.parse(cleaned);

  if (!parsed || typeof parsed !== "object") {
    throw new Error("AI returned an invalid analysis.");
  }

  return parsed;
}

function normalizeCategory(value: unknown): string {
  const allowed = [
    "Road damage",
    "Garbage",
    "Water supply",
    "Streetlights",
    "Drainage",
    "Public safety",
    "Other",
  ];

  if (typeof value !== "string") return "Other";

  const match = allowed.find(
    (item) => item.toLowerCase() === value.trim().toLowerCase()
  );

  return match || "Other";
}

function normalizeSeverity(value: unknown): string {
  const allowed = ["low", "medium", "high", "critical"];

  if (typeof value !== "string") return "medium";

  const normalized = value.trim().toLowerCase();

  return allowed.includes(normalized)
    ? normalized
    : "medium";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed." },
      405
    );
  }

  try {

    const supabaseUrl =
      Deno.env.get("SUPABASE_URL") ||
      Deno.env.get("EXPO_PUBLIC_SUPABASE_URL");

    const publishableKeysRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");

    const publishableKeys = publishableKeysRaw
      ? JSON.parse(publishableKeysRaw)
      : {};

    const secretKeys = secretKeysRaw
      ? JSON.parse(secretKeysRaw)
      : {};

    const publishableKey =
      publishableKeys["default"] ||
      Deno.env.get("SUPABASE_ANON_KEY") ||
      Deno.env.get("EXPO_PUBLIC_SUPABASE_KEY");

    const serviceRoleKey =
      secretKeys["default"] ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const geminiApiKey = Deno.env.get("GEMINI_API_KEY");

if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
  console.error("Missing Supabase configuration:", {
    url: !!supabaseUrl,
    publishableKey: !!publishableKey,
    serviceRoleKey: !!serviceRoleKey,
  });

  throw new Error("Supabase server configuration is incomplete.");
}

    if (!geminiApiKey) {
      throw new Error(
        "GEMINI_API_KEY is missing from Supabase Edge Function secrets."
      );
    }

    // --------------------------------------------------
    // 2. Authenticate the user
    // --------------------------------------------------

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse(
        { error: "Authentication required." },
        401
      );
    }

    const token = authorization.substring(7);

    const authClient = createClient(
      supabaseUrl,
      publishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(
        { error: "Invalid or expired user session." },
        401
      );
    }

    // --------------------------------------------------
    // 3. Create an administrative storage client
    // --------------------------------------------------

    // This client is used only on the server.
    // Never expose the service-role key to the mobile app.

    const storageAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // --------------------------------------------------
    // 4. Read request data
    // --------------------------------------------------

    const body = await req.json();

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : "";

    let imagePaths: string[] = [];

    if (Array.isArray(body.imagePaths)) {
      imagePaths = body.imagePaths.filter(
        (path: unknown): path is string =>
          typeof path === "string" && path.trim().length > 0
      );
    } else if (
      typeof body.imagePath === "string" &&
      body.imagePath.trim()
    ) {
      // Backward compatibility with the older single-image request.
      imagePaths = [body.imagePath];
    }

    if (!description && imagePaths.length === 0) {
      return jsonResponse(
        {
          error:
            "Please provide a description or at least one photo.",
        },
        400
      );
    }

    if (imagePaths.length > MAX_IMAGES) {
      return jsonResponse(
        { error: "You can analyse a maximum of five photos." },
        400
      );
    }

    // --------------------------------------------------
    // 5. Validate image paths and ownership
    // --------------------------------------------------

    for (const imagePath of imagePaths) {
      if (
        imagePath.startsWith("/") ||
        imagePath.includes("..") ||
        !imagePath.startsWith(`${user.id}/`)
      ) {
        return jsonResponse(
          { error: "Invalid image path or ownership." },
          403
        );
      }
    }

    // --------------------------------------------------
    // 6. Download images directly from Supabase Storage
    // --------------------------------------------------

    const imageParts: Array<{
      inlineData: {
        mimeType: string;
        data: string;
      };
    }> = [];

    for (let index = 0; index < imagePaths.length; index++) {
      const imagePath = imagePaths[index];

      console.log(`Downloading photo ${index + 1}: ${imagePath}`);

      const {
        data: imageBlob,
        error: downloadError,
      } = await storageAdmin.storage
        .from(BUCKET_NAME)
        .download(imagePath);

      if (downloadError || !imageBlob) {
        console.error("Storage download error:", {
          imagePath,
          message: downloadError?.message,
        });

        throw new Error(
          `Could not read photo ${index + 1}: ${
            downloadError?.message || "No image data returned."
          }`
        );
      }

      if (imageBlob.size === 0) {
        throw new Error(
          `Photo ${index + 1} is empty.`
        );
      }

      if (imageBlob.size > MAX_IMAGE_SIZE) {
        throw new Error(
          `Photo ${index + 1} exceeds the 10 MB limit.`
        );
      }

      const mimeType = cleanMimeType(imageBlob.type);

      if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
        throw new Error(
          `Photo ${index + 1} has an unsupported format: ${
            mimeType || "unknown"
          }. Please use JPEG, PNG, or WebP.`
        );
      }

      const imageBytes = new Uint8Array(
        await imageBlob.arrayBuffer()
      );

      if (imageBytes.length === 0) {
        throw new Error(
          `Photo ${index + 1} contains no readable data.`
        );
      }

      const base64Image = bytesToBase64(imageBytes);

      imageParts.push({
        inlineData: {
          mimeType,
          data: base64Image,
        },
      });

      console.log(
        `Photo ${index + 1} downloaded successfully.`
      );
    }

    // --------------------------------------------------
    // 7. Prepare the Gemini analysis prompt
    // --------------------------------------------------

    const prompt = `
You are an AI assistant for Civic Lens, a smart civic issue
reporting application.

Your job is to analyse a citizen's description and all attached
photographs together.

Identify the civic problem and provide practical recommendations.

Available issue categories:
- Road damage
- Garbage
- Water supply
- Streetlights
- Drainage
- Public safety
- Other

Available severity levels:
- low
- medium
- high
- critical

Severity guidance:
- low: Minor issue with limited impact.
- medium: Noticeable issue requiring attention.
- high: Serious issue affecting public convenience or safety.
- critical: Immediate danger or urgent public safety concern.

Important rules:
1. Analyse all attached photographs together.
2. Do not invent details that cannot be seen or inferred.
3. If the photographs are unclear, acknowledge uncertainty.
4. Use the citizen's description as additional context.
5. Write a concise, useful description of the issue.
6. Recommend a practical action for the responsible authority.
7. Return valid JSON only.
8. Confidence must be a number between 0 and 100.

Citizen description:
${description || "No additional description provided."}

Return exactly this JSON structure:

{
  "summary": "Short explanation of the identified issue.",
  "suggestedDescription": "A clear and detailed civic issue description.",
  "category": "One of the available categories.",
  "severity": "low, medium, high, or critical.",
  "recommendedAction": "Recommended action for the responsible authority.",
  "confidence": 85
}
`;

    // --------------------------------------------------
    // 8. Send text and all images to Gemini
    // --------------------------------------------------

    const geminiParts = [
      { text: prompt },
      ...imageParts,
    ];

    const geminiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiApiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: geminiParts,
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();

      console.error("Gemini API error:", errorText);

      throw new Error(
        `Gemini analysis failed (${geminiResponse.status}).`
      );
    }

    const geminiData = await geminiResponse.json();

    const generatedText =
      geminiData.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "")
        .join("")
        .trim();

    if (!generatedText) {
      throw new Error(
        "Gemini returned an empty analysis."
      );
    }

    // --------------------------------------------------
    // 9. Parse and normalize the AI response
    // --------------------------------------------------

    const parsed = extractJson(generatedText);

    const confidence = Number(parsed.confidence);

    const analysis = {
      summary:
        typeof parsed.summary === "string"
          ? parsed.summary
          : "Analysis completed.",

      suggestedDescription:
        typeof parsed.suggestedDescription === "string"
          ? parsed.suggestedDescription
          : description,

      category: normalizeCategory(parsed.category),

      severity: normalizeSeverity(parsed.severity),

      recommendedAction:
        typeof parsed.recommendedAction === "string"
          ? parsed.recommendedAction
          : "Please have the responsible authority inspect this issue.",

      confidence: Number.isFinite(confidence)
        ? Math.max(0, Math.min(100, confidence))
        : 50,
    };

    console.log("AI analysis completed successfully.");

    // --------------------------------------------------
    // 10. Return analysis to the mobile application
    // --------------------------------------------------

    return jsonResponse({
      success: true,
      analysis,
    });

  } catch (error) {
    console.error("Analyze report error:", error);

    const errorMessage =
      error instanceof Error
        ? error.message
        : String(error);

    console.error("DETAILED ERROR:", {
      message: errorMessage,
      stack: error instanceof Error ? error.stack : null,
    });

    return jsonResponse(
      {
        success: false,
        error: errorMessage,
      },
      500
    );
  }
});
