// lastUpdated: 2025-09-12
// Adds `preds.description` (+ confidence) when `want` includes "description".
// Keeps support for { explain: true } and { explain_outfit: true } calls used by RecommendScreen.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import OpenAI from "npm:openai@4";

type WantField = "color" | "category" | "fabric" | "weight" | "description";

type SuggestBody = {
  image_url?: string;
  want?: string; // comma-list of WantField
};

type ExplainBody =
  | { explain: true; garment: Record<string, unknown>; weather?: Record<string, unknown> }
  | { explain_outfit: true; items: Record<string, unknown>[]; weather?: Record<string, unknown> };

type IncomingBody = SuggestBody & Partial<ExplainBody>;

const openai = new OpenAI({ apiKey: Deno.env.get("OPENAI_API_KEY") });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const body = (await req.json()) as IncomingBody;

    // ────────────────────────────────────────────────────────────────────────────
    // EXPLAIN (single garment)
    // ────────────────────────────────────────────────────────────────────────────
    if (body.explain) {
      const why = await explainGarment(body.garment, body.weather);
      return json({ why, mode: "explain" });
    }

    // ────────────────────────────────────────────────────────────────────────────
    // EXPLAIN OUTFIT (multi)
    // ────────────────────────────────────────────────────────────────────────────
    if (body.explain_outfit) {
      const why = await explainOutfit(body.items ?? [], body.weather);
      return json({ why, mode: "explain_outfit" });
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SUGGEST FROM IMAGE  (color/category/fabric/weight/description)
    // ────────────────────────────────────────────────────────────────────────────
    const { image_url, want = "color,category,fabric,weight,description" } = body;
    if (!image_url) return bad("image_url required");

    const wantSet = new Set(
      want
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean) as WantField[]
    );

    const result = await predictFromImage({ imageUrl: image_url, want: wantSet });

    return json({
      preds: result.preds,
      confidence: result.confidence,
      model: result.model,
      image_used: image_url,
    });
  } catch (e) {
    console.error("ai-garment error:", e);
    return new Response(
      JSON.stringify({ error: String(e?.message || e) }),
      { status: 500, headers: { "content-type": "application/json", ...cors } }
    );
  }
}, { onListen: () => console.log("ai-garment up") });

// ────────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────────
function json(obj: unknown, init: number | ResponseInit = 200) {
  const initObj = typeof init === "number" ? { status: init } : init;
  return new Response(JSON.stringify(obj), {
    ...initObj,
    headers: { "content-type": "application/json", ...cors, ...(initObj.headers || {}) },
  });
}
function bad(msg: string, code = 400) { return json({ error: msg }, code); }

async function predictFromImage(opts: { imageUrl: string; want: Set<WantField> }) {
  // Single vision call that returns structured JSON.
  const schema = {
    type: "object",
    properties: {
      preds: {
        type: "object",
        properties: {
          color:       { type: "string" },
          category:    { type: "string" },
          fabric:      { type: "string" },
          weight:      { type: "string" },
          description: { type: "string" }, // NEW
        },
        additionalProperties: false,
      },
      confidence: {
        type: "object",
        properties: {
          color:       { type: "number" },
          category:    { type: "number" },
          fabric:      { type: "number" },
          weight:      { type: "number" },
          description: { type: "number" }, // NEW
        },
        additionalProperties: false,
      },
    },
    required: ["preds", "confidence"],
    additionalProperties: false,
  } as const;

  const wantList = Array.from(opts.want).join(", ");

  const prompt =
`You are a fashion tagging assistant. Extract only the fields requested.
Definitions:
- color: a common garment color (e.g., black, navy, white, red, beige). One word if possible.
- category: concise garment type (e.g., blazer, tee, dress, jeans, sneakers).
- fabric: primary material (e.g., cotton, linen, wool, denim, leather, polyester).
- weight: one of: light, medium, heavy (pick best fit).
- description: a single friendly sentence (10–18 words) that describes the garment visually (style, cut, notable details) without brand names.

Return "confidence" scores between 0 and 1 for each returned field. If a field is not requested in "want", set it to an empty string and confidence to 0.

Requested fields (want): ${wantList}.`;

  // Use a modern JSON-structured model; swap to your deployed choice.
  const model = Deno.env.get("OPENAI_VISION_MODEL") || "gpt-4o-mini";
  const resp = await openai.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "Return ONLY valid JSON matching the provided schema." },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: opts.imageUrl } },
        ],
      },
    ],
  });

  const raw = safeJSON(resp.choices?.[0]?.message?.content) as {
    preds?: Record<string, unknown>;
    confidence?: Record<string, unknown>;
  } | null;

  // Post-process: blank-out fields not requested; coerce values
  const preds: Record<string, string> = {
    color: "", category: "", fabric: "", weight: "", description: "",
    ...(raw?.preds ?? {}),
  } as Record<string, string>;

  const confidence: Record<string, number> = {
    color: 0, category: 0, fabric: 0, weight: 0, description: 0,
    ...(raw?.confidence ?? {}),
  } as Record<string, number>;

  (["color","category","fabric","weight","description"] as WantField[]).forEach((k) => {
    if (!opts.want.has(k)) {
      preds[k] = "";
      confidence[k] = 0;
    } else {
      // normalize obvious values
      if (k === "weight") preds[k] = normalizeWeight(String(preds[k] || ""));
      if (k === "color")  preds[k] = normalizeColor(String(preds[k] || ""));
      confidence[k] = clamp01(Number(confidence[k]));
    }
  });

  return { preds, confidence, model };
}

function safeJSON(s?: string | null) {
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}

function clamp01(n: number) { return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }
function normalizeColor(s: string) {
  const t = s.trim().toLowerCase();
  return t === "grey" ? "gray" : t;
}
function normalizeWeight(s: string) {
  const t = s.trim().toLowerCase();
  if (t.includes("light")) return "light";
  if (t.includes("heavy")) return "heavy";
  return t ? "medium" : "";
}

// ────────────────────────────────────────────────────────────────────────────────
// Explain endpoints (used by RecommendScreen). Keep output { why: string }.
// ────────────────────────────────────────────────────────────────────────────────
async function explainGarment(garment: Record<string, unknown>, weather?: Record<string, unknown>) {
  const model = Deno.env.get("OPENAI_TEXT_MODEL") || "gpt-4o-mini";
  const { name, color, category, fabric, weight, breathability, warmth } = garment as any;
  const wx = weather ?? {};
  const msg =
`Explain briefly (one or two sentences) why this garment fits today's context.
Garment:
- name: ${name ?? ""}
- color: ${color ?? ""}
- category: ${category ?? ""}
- fabric: ${fabric ?? ""}
- weight: ${weight ?? ""}
- breathability: ${breathability ?? ""}
- warmth: ${warmth ?? ""}

Weather: ${JSON.stringify(wx)}`;

  const r = await openai.chat.completions.create({
    model,
    messages: [{ role: "user", content: msg }],
  });
  return r.choices?.[0]?.message?.content?.trim() || "";
}

async function explainOutfit(items: Record<string, unknown>[], weather?: Record<string, unknown>) {
  const model = Deno.env.get("OPENAI_TEXT_MODEL") || "gpt-4o-mini";
  const msg =
`Explain concisely why this outfit works today in 1–2 sentences.
Items: ${JSON.stringify(items)}
Weather: ${JSON.stringify(weather ?? {})}`;
  const r = await openai.chat.completions.create({
    model,
    messages: [{ role: "user", content: msg }],
  });
  return r.choices?.[0]?.message?.content?.trim() || "";
}
