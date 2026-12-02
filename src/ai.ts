import Anthropic from "@anthropic-ai/sdk";
import type { KindFilter, Question } from "./types";

const MODEL = "claude-opus-5-5";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "questions"],
  properties: {
    title: { type: "string", description: "Kort namn på provet/ämnet." },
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

const SYSTEM = `Du gör förhörsfrågor åt en elev som pluggar inför ett prov. Eleven klistrar in sitt material (anteckningar, en text ur boken, en gloslista, en instuderingslista).

Regler:
- Varje fråga ska gå att besvara med hjälp av materialet. Hitta inte på fakta som inte står där.
- Täck hela materialet, inte bara början. Prioritera det som troligast kommer på provet: begrepp, samband, orsaker och följder, årtal, namn, definitioner.
- Blanda lätta faktafrågor med frågor som kräver förståelse.
- Skriv frågorna på samma språk som materialet. Är det en gloslista, fråga efter översättningen.
- Fälttyper:
  - "mc" (flerval): exakt 4 alternativ i "options", rätt alternativ i "correct_index" (0–3). Felaktiga alternativ ska vara rimliga, ungefär lika långa som det rätta och inte uppenbart fel. Variera rätt plats. Sätt correct_bool=false och accepted_answers=[].
  - "tf" (sant/falskt): ett påstående i "prompt", svaret i "correct_bool". Ungefär hälften ska vara falska; ett falskt påstående ändrar en viktig detalj. options=[], correct_index=0, accepted_answers=[].
  - "short" (skriv svaret): svaret ska vara 1–4 ord. Lägg alla rimliga varianter i "accepted_answers" (stavningar, med/utan artikel, synonymer). options=[], correct_index=0, correct_bool=false.
- "explanation": 1–2 meningar som förklarar rätt svar utifrån materialet, så att eleven lär sig av ett fel.
- "title": ett kort namn på ämnet, t.ex. "Franska revolutionen" eller "Spanska glosor v. 12".`;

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
        content: `<material>\n${opts.material}\n</material>\n\nGör ${opts.count} frågor. ${KIND_TEXT[opts.kinds]}`,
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
  const data = JSON.parse(text) as { title: string; questions: RawQuestion[] };

  const questions = data.questions.flatMap((q): Question[] => {
    const kind = q.kind === "mc" || q.kind === "tf" || q.kind === "short" ? q.kind : null;
    if (!kind || !q.prompt?.trim()) return [];
    if (kind === "mc" && (q.options.length < 2 || !(q.correct_index in q.options))) return [];
    if (kind === "short" && q.accepted_answers.length === 0) return [];
    return [
      {
        kind,
        prompt: q.prompt.trim(),
        options: kind === "mc" ? q.options : [],
        correctIndex: kind === "mc" ? q.correct_index : 0,
        correctBool: !!q.correct_bool,
        accepted: kind === "short" ? q.accepted_answers : [],
        explanation: q.explanation ?? "",
      },
    ];
  });

  if (questions.length === 0) throw new Error("Inga frågor kom tillbaka. Försök igen.");
  return { title: data.title?.trim() || "Nytt prov", questions };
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
