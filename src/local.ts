import type { KindFilter, Question } from "./types";
import { normalize } from "./grade";

/**
 * Builds questions without AI. Works best on:
 *  - lists of "begrepp – förklaring" / "glosa: översättning" (one per line)
 *  - ordinary text, which becomes fill-in-the-blank and true/false questions.
 */

const STOPWORDS = new Set(
  (
    "och att det som en på är av för med till den har de inte om ett han hon men var jag sig från vi så kan man när år sin " +
    "nu ska också efter eller där vid mot hade kunde även dem då sedan sitt alla mycket mellan under denna detta dessa vilket vilken vilka " +
    "the and of to in is was for on that with as by at it be are from or an this which were his her their they its had has have not but"
  ).split(" "),
);

const PAIR_RE = /^\s*[-*•]?\s*(.{1,80}?)\s*(?:\s[-–—=]\s|:\s|\t+|\s=\s?)\s*(.{1,300})$/;

interface Pair {
  term: string;
  def: string;
}

interface Cloze {
  sentence: string;
  word: string;
  isNumber: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickDistractors(correct: string, pool: string[], n: number): string[] {
  const seen = new Set([normalize(correct)]);
  const out: string[] = [];
  for (const p of shuffle(pool)) {
    const k = normalize(p);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

function mc(prompt: string, correct: string, distractors: string[], explanation: string): Question {
  const options = shuffle([correct, ...distractors]);
  return {
    kind: "mc",
    prompt,
    options,
    correctIndex: options.indexOf(correct),
    correctBool: false,
    accepted: [],
    explanation,
  };
}

function numberDistractors(word: string, pool: string[]): string[] {
  const fromText = pickDistractors(word, pool, 3);
  const n = Number(word);
  const extra = [1, -1, 2, -2, 5, -5, 10, -10].map((d) => String(n + d));
  return [...fromText, ...pickDistractors(word, extra, 3 - fromText.length)];
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s*\n\s*/g, "\n")
    .split(/(?<=[.!?])\s+|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function findCloze(sentence: string): Cloze | null {
  const words = sentence.split(/\s+/);
  if (words.length < 5 || words.length > 45) return null;
  const clean = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  // Prefer years/numbers, then proper nouns (not first word), then long words.
  const candidates = words.map(clean).filter((w) => w && !STOPWORDS.has(w.toLowerCase()));
  const number = candidates.find((w) => /^\d{2,4}$/.test(w));
  if (number) return { sentence, word: number, isNumber: true };
  const proper = words
    .slice(1)
    .map(clean)
    .find((w) => /^\p{Lu}\p{Ll}{2,}/u.test(w) && !STOPWORDS.has(w.toLowerCase()));
  if (proper) return { sentence, word: proper, isNumber: false };
  const long = [...candidates].sort((a, b) => b.length - a.length)[0];
  if (long && long.length >= 7) return { sentence, word: long, isNumber: false };
  return null;
}

function blank(sentence: string, word: string): string {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return sentence.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u"), "_____");
}

export function generateLocally(material: string, count: number, kinds: KindFilter): Question[] {
  const lines = material.split("\n").map((l) => l.trim()).filter(Boolean);
  const pairs: Pair[] = [];
  const prose: string[] = [];
  for (const line of lines) {
    const m = line.match(PAIR_RE);
    if (m && m[1].split(/\s+/).length <= 6) pairs.push({ term: m[1].trim(), def: m[2].trim() });
    else prose.push(line);
  }
  // A single "x: y" line in a text is probably not a glossary.
  if (pairs.length < 3) {
    prose.push(...pairs.map((p) => `${p.term}: ${p.def}`));
    pairs.length = 0;
  }

  const allow = (k: Question["kind"]) => kinds === "mixed" || kinds === k;
  const out: Question[] = [];

  // Glossary / concept list
  const terms = pairs.map((p) => p.term);
  const defs = pairs.map((p) => p.def);
  for (const [i, p] of shuffle(pairs).entries()) {
    const flavour = kinds === "mixed" ? i % 4 : kinds === "mc" ? i % 2 : kinds === "short" ? 2 : 3;
    const expl = `${p.term} – ${p.def}`;
    if (flavour === 0 && allow("mc")) {
      out.push(mc(`Vad betyder ”${p.term}”?`, p.def, pickDistractors(p.def, defs, 3), expl));
    } else if (flavour === 1 && allow("mc")) {
      out.push(mc(`Vilket begrepp passar: ”${p.def}”?`, p.term, pickDistractors(p.term, terms, 3), expl));
    } else if (flavour === 2 && allow("short")) {
      out.push({
        kind: "short",
        prompt: `Vad heter det som beskrivs: ”${p.def}”?`,
        options: [],
        correctIndex: 0,
        correctBool: false,
        accepted: [p.term],
        explanation: expl,
      });
    } else if (allow("tf")) {
      const lie = Math.random() < 0.5 && defs.length > 1;
      const shown = lie ? pickDistractors(p.def, defs, 1)[0] : p.def;
      out.push({
        kind: "tf",
        prompt: `”${p.term}” betyder: ${shown}`,
        options: [],
        correctIndex: 0,
        correctBool: !lie,
        accepted: [],
        explanation: expl,
      });
    }
  }

  // Running text
  const clozes = splitSentences(prose.join("\n"))
    .map(findCloze)
    .filter((c): c is Cloze => c !== null);
  const numberPool = clozes.filter((c) => c.isNumber).map((c) => c.word);
  const wordPool = clozes.filter((c) => !c.isNumber).map((c) => c.word);

  for (const [i, c] of shuffle(clozes).entries()) {
    const pool = c.isNumber ? numberPool : wordPool;
    const distractors = c.isNumber ? numberDistractors(c.word, pool) : pickDistractors(c.word, pool, 3);
    const gap = blank(c.sentence, c.word);
    const flavour = kinds === "mixed" ? i % 3 : kinds === "mc" ? 0 : kinds === "short" ? 1 : 2;

    if (flavour === 0 && allow("mc") && distractors.length >= 2) {
      out.push(mc(`Fyll i: ${gap}`, c.word, distractors, c.sentence));
    } else if (flavour === 2 && allow("tf") && distractors.length >= 1) {
      // Only swap numbers and names: swapping ordinary words tends to give broken sentences.
      const swappable = c.isNumber || /^\p{Lu}/u.test(c.word);
      const lie = swappable && Math.random() < 0.5;
      out.push({
        kind: "tf",
        prompt: lie ? c.sentence.replace(c.word, distractors[0]) : c.sentence,
        options: [],
        correctIndex: 0,
        correctBool: !lie,
        accepted: [],
        explanation: c.sentence,
      });
    } else if (allow("short")) {
      out.push({
        kind: "short",
        prompt: `Fyll i: ${gap}`,
        options: [],
        correctIndex: 0,
        correctBool: false,
        accepted: [c.word],
        explanation: c.sentence,
      });
    }
  }

  return shuffle(out).slice(0, count);
}

/** Use the first line as title if it looks like a heading. */
export function guessTitle(material: string): string {
  const first = material.trim().split("\n")[0]?.trim() ?? "";
  if (first && first.length <= 60 && !/[.!?]$/.test(first)) return first.replace(/^#+\s*/, "");
  return "Nytt prov";
}
