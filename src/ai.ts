import Anthropic from "@anthropic-ai/sdk";
import type { GamePrompt, KindFilter, Question } from "./types";

const MODEL = "claude-opus-5-5";

/** Open prompts made per test; each game picks 7 of them. */
export const GAME_PROMPTS = 12;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "prompts", "questions"],
  properties: {
    title: { type: "string", description: "Kort namn på provet/ämnet." },
    prompts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["prompt", "answers"],
        properties: {
          prompt: { type: "string" },
          answers: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["answer", "variants", "tier", "note"],
              properties: {
                answer: { type: "string" },
                variants: { type: "array", items: { type: "string" } },
                tier: { type: "integer", enum: [1, 2, 3, 4, 5] },
                note: { type: "string" },
              },
            },
          },
        },
      },
    },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "kind",
          "prompt",
          "options",
          "correct_index",
          "correct_bool",
          "accepted_answers",
          "explanation",
        ],
        properties: {
          kind: { type: "string", enum: ["mc", "tf", "short"] },
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          correct_index: { type: "integer" },
          correct_bool: { type: "boolean" },
          accepted_answers: { type: "array", items: { type: "string" } },
          explanation: { type: "string" },
        },
      },
    },
  },
} as const;

const SYSTEM = `Du gör ett pluggspel åt en elev som pluggar inför ett prov. Eleven klistrar in sitt material (anteckningar, en text ur boken, en gloslista, en instuderingslista).

Allmänt:
- Allt ska gå att besvara med hjälp av materialet. Hitta inte på fakta som inte står där.
- Täck hela materialet, inte bara början. Prioritera det som troligast kommer på provet.
- Skriv på samma språk som materialet. Är det en gloslista, fråga om glosorna.
- "title": ett kort namn på ämnet, t.ex. "Franska revolutionen" eller "Spanska glosor v. 12".

Del 1: "prompts", öppna frågor till spelet.
- Varje fråga ska ha MÅNGA rätta svar i materialet, minst 5 och gärna 8–15. Till exempel "Nämn en orsak till …", "Nämn ett begrepp som hör ihop med …", "Nämn en person som …", "Nämn ett spanskt ord för något i köket". Undvik frågor med bara ett rätt svar.
- Eleven skriver ett kort svar (1–4 ord). Varje svar i "answers" ska därför vara kort.
- "tier" säger hur ovanligt och kunnigt svaret är: 1 = det mest uppenbara svaret som nästan alla kommer på, 2 = vanligt, 3 = bra, 4 = smart och mindre känt, 5 = rätt men ovanligt, en detalj som visar att man verkligen kan materialet. Ha med svar på flera olika nivåer i varje fråga, men bara några få på nivå 1.
- "variants": andra sätt att skriva samma svar (stavningar, med/utan artikel, synonymer, förkortningar).
- "note": en kort mening om varför svaret stämmer, utifrån materialet. Eleven läser den efteråt för att lära sig.

Del 2: "questions", vanliga förhörsfrågor.
- Blanda lätta faktafrågor med frågor som kräver förståelse.
- Fälttyper:
  - "mc" (flerval): exakt 4 alternativ i "options", rätt alternativ i "correct_index" (0–3). Felaktiga alternativ ska vara rimliga, ungefär lika långa som det rätta och inte uppenbart fel. Variera rätt plats. Sätt correct_bool=false och accepted_answers=[].
  - "tf" (sant/falskt): ett påstående i "prompt", svaret i "correct_bool". Ungefär hälften ska vara falska; ett falskt påstående ändrar en viktig detalj. options=[], correct_index=0, accepted_answers=[].
  - "short" (skriv svaret): svaret ska vara 1–4 ord. Lägg alla rimliga varianter i "accepted_answers". options=[], correct_index=0, correct_bool=false.
- "explanation": 1–2 meningar som förklarar rätt svar utifrån materialet, så att eleven lär sig av ett fel.`;

const KIND_TEXT: Record<KindFilter, string> = {
  mixed: "Blanda typerna: ungefär hälften flerval, en fjärdedel sant/falskt och en fjärdedel skriv-svaret.",
  mc: 'Använd bara flerval ("mc").',
  tf: 'Använd bara sant/falskt ("tf").',
  short: 'Använd bara skriv-svaret ("short").',
};

interface RawQuestion {
  kind: string;
  prompt: string;
  options: string[];
  correct_index: number;
  correct_bool: boolean;
  accepted_answers: string[];
  explanation: string;
}

export interface Generated {
  title: string;
  questions: Question[];
  prompts: GamePrompt[];
}

function userMessage(material: string, count: number, kinds: KindFilter): string {
  return `<material>\n${material}\n</material>\n\nGör ${GAME_PROMPTS} öppna frågor till spelet och ${count} förhörsfrågor. ${KIND_TEXT[kinds]}`;
}

/** Validate and convert questions in the JSON shape above, tolerating missing fields. */
function toGenerated(data: unknown): Generated {
  const obj = (Array.isArray(data) ? { questions: data } : data) as {
    title?: unknown;
    questions?: Partial<RawQuestion>[];
    prompts?: unknown[];
  } | null;
  if (!obj || (!Array.isArray(obj.questions) && !Array.isArray(obj.prompts))) {
    throw new Error("Hittade inga frågor i svaret.");
  }
  const strings = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
      : [];

  const prompts = (obj.prompts ?? []).flatMap((raw): GamePrompt[] => {
    const p = raw as { prompt?: unknown; answers?: unknown[] } | null;
    const prompt = typeof p?.prompt === "string" ? p.prompt.trim() : "";
    if (!prompt || !Array.isArray(p?.answers)) return [];
    const answers = p.answers.flatMap((rawA) => {
      const a = rawA as { answer?: unknown; variants?: unknown; tier?: unknown; note?: unknown } | null;
      const answer = typeof a?.answer === "string" ? a.answer.trim() : "";
      if (!answer) return [];
      const tier = Math.min(5, Math.max(1, Math.round(Number(a?.tier) || 1)));
      return [{ answer, variants: strings(a?.variants), tier, note: typeof a?.note === "string" ? a.note : "" }];
    });
    // A prompt with only one or two answers is not a good game round.
    return answers.length >= 3 ? [{ prompt, answers }] : [];
  });

  const questions = (obj.questions ?? []).flatMap((q): Question[] => {
    if (!q || typeof q !== "object") return [];
    const kind = q.kind === "mc" || q.kind === "tf" || q.kind === "short" ? q.kind : null;
    const prompt = typeof q.prompt === "string" ? q.prompt.trim() : "";
    if (!kind || !prompt) return [];
    const options = strings(q.options);
    const correctIndex = Number(q.correct_index ?? 0);
    const accepted = strings(q.accepted_answers);
    if (kind === "mc" && (options.length < 2 || !(correctIndex in options))) return [];
    if (kind === "short" && accepted.length === 0) return [];
    return [
      {
        kind,
        prompt,
        options: kind === "mc" ? options : [],
        correctIndex: kind === "mc" ? correctIndex : 0,
        correctBool: q.correct_bool === true || (q.correct_bool as unknown) === "true",
        accepted: kind === "short" ? accepted : [],
        explanation: typeof q.explanation === "string" ? q.explanation : "",
      },
    ];
  });

  if (questions.length === 0 && prompts.length === 0) {
    throw new Error("Hittade inga giltiga frågor i svaret.");
  }
  const title = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : "Nytt prov";
  return { title, questions, prompts };
}

/**
 * Text to paste into claude.ai by hand: the same instructions as the API call,
 * plus a description of the JSON to reply with (there is no schema enforcement there).
 */
export function buildManualPrompt(material: string, count: number, kinds: KindFilter): string {
  return `${SYSTEM}

Svara ENBART med JSON i ett kodblock, utan någon annan text före eller efter, i exakt det här formatet:

\`\`\`json
{
  "title": "Ämnets namn",
  "prompts": [
    { "prompt": "Nämn en …", "answers": [
      { "answer": "svar", "variants": ["annan stavning"], "tier": 1, "note": "Varför det stämmer." },
      { "answer": "ovanligt svar", "variants": [], "tier": 5, "note": "Varför det stämmer." }
    ] }
  ],
  "questions": [
    { "kind": "mc", "prompt": "Fråga?", "options": ["A", "B", "C", "D"], "correct_index": 0, "correct_bool": false, "accepted_answers": [], "explanation": "Förklaring." },
    { "kind": "tf", "prompt": "Påstående.", "options": [], "correct_index": 0, "correct_bool": true, "accepted_answers": [], "explanation": "Förklaring." },
    { "kind": "short", "prompt": "Fråga?", "options": [], "correct_index": 0, "correct_bool": false, "accepted_answers": ["svar", "variant"], "explanation": "Förklaring." }
  ]
}
\`\`\`

${userMessage(material, count, kinds)}`;
}

/** Pull the JSON out of whatever was copied from claude.ai (code fences, extra text…). */
export function parseClaudeReply(reply: string): Generated {
  const fenced = reply.match(/```(?:json)?\s*([\s\S]*?)```/);
  let text = (fenced ? fenced[1] : reply).trim();
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  if (start === -1) {
    throw new Error("Hittade inga frågor i det du klistrade in. Kopiera hela Claudes svar.");
  }
  const unreadable = new Error(
    "Svaret gick inte att läsa. Det kan ha blivit avklippt: be Claude ”skriv hela JSON-svaret igen” och klistra in det.",
  );
  if (end <= start) throw unreadable;
  text = text.slice(start, end + 1);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw unreadable;
  }
  return toGenerated(data);
}

export async function generateWithClaude(opts: {
  apiKey: string;
  material: string;
  count: number;
  kinds: KindFilter;
  onProgress?: (chars: number) => void;
}): Promise<Generated> {
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true });

  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
    },
    messages: [
      {
        role: "user",
        content: userMessage(opts.material, opts.count, opts.kinds),
      },
    ],
  });

  let chars = 0;
  stream.on("text", (delta) => {
    chars += delta.length;
    opts.onProgress?.(chars);
  });

  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("Claude ville inte göra frågor på det här materialet.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("Svaret blev för långt. Prova med färre frågor.");
  }

  const text = message.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");
  return toGenerated(JSON.parse(text));
}

/** Turn SDK errors into something a student can act on. */
export function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) {
    return "API-nyckeln fungerar inte. Kolla den under Inställningar.";
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return "API-nyckeln saknar behörighet för modellen.";
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "För många förfrågningar just nu. Vänta en stund och försök igen.";
  }
  if (err instanceof Anthropic.BadRequestError) {
    return `Claude kunde inte ta emot förfrågan: ${err.message}`;
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "Kunde inte nå Claude. Kolla internetanslutningen.";
  }
  if (err instanceof Anthropic.APIError) {
    return `Något gick fel hos Claude (${err.status ?? "okänt fel"}). Försök igen.`;
  }
  return err instanceof Error ? err.message : String(err);
}
