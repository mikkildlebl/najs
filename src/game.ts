import { isShortAnswerCorrect } from "./grade";
import * as store from "./storage";
import type { GameAnswer, GamePrompt, Test } from "./types";
import { $, app, clearViewInterval, esc, nav, on, setKeys, shell, viewInterval } from "./ui";

/**
 * "Klättra": open prompts with many correct answers. Obvious answers give few
 * points, rarer correct answers give more. Points take you up a mountain.
 */

const ROUNDS = 7;
const SECONDS = 30;
const POINTS = [0, 10, 25, 50, 75, 100];
const TIER_LABEL = ["", "Självklart", "Vanligt", "Bra", "Smart", "Expert"];
const TIER_VERDICT = ["", "Självklart svar", "Vanligt svar", "Bra svar", "Smart svar", "Expertsvar"];
/** Points for an answer the student says is right but isn't in the list. */
const SELF_APPROVED = 10;
const METERS_PER_POINT = 12;
const SUMMIT = ROUNDS * 100 * METERS_PER_POINT; // 8 400 m

const MILESTONES: [number, string][] = [
  [0, "Basläger"],
  [1200, "Skogen"],
  [2400, "Trädgränsen"],
  [3600, "Glaciären"],
  [4800, "Över molnen"],
  [6000, "Toppkammen"],
  [7200, "Nära toppen"],
  [SUMMIT, "Toppen! 🏔️"],
];

interface Round {
  prompt: GamePrompt;
  given: string;
  match: GameAnswer | null;
  points: number;
  timedOut: boolean;
  selfApproved: boolean;
}

interface Game {
  test: Test;
  prompts: GamePrompt[];
  rounds: Round[];
}

function meters(points: number): number {
  return points * METERS_PER_POINT;
}

function fmt(n: number): string {
  return n.toLocaleString("sv-SE");
}

function milestone(m: number): string {
  let name = MILESTONES[0][1];
  for (const [h, n] of MILESTONES) if (m >= h) name = n;
  return name;
}

function total(game: Game): number {
  return game.rounds.reduce((sum, r) => sum + r.points, 0);
}

/** Best-tier answer matching what was typed. Long sentences don't count (no listing many answers). */
function findMatch(given: string, prompt: GamePrompt): GameAnswer | null {
  const words = given.trim().split(/\s+/).length;
  let best: GameAnswer | null = null;
  for (const a of prompt.answers) {
    const candidates = [a.answer, ...a.variants].filter(
      (c) => words <= c.trim().split(/\s+/).length + 2,
    );
    if (candidates.length && isShortAnswerCorrect(given, candidates)) {
      if (!best || a.tier > best.tier) best = a;
    }
  }
  return best;
}

function mountain(m: number, big = false): string {
  // Climber walks up the left slope from (20,190) to the peak (150,22).
  const t = Math.min(1, m / SUMMIT);
  const x = 20 + 130 * t;
  const y = 190 - 168 * t;
  return `
    <svg class="mountain ${big ? "big" : ""}" viewBox="0 0 300 200" aria-hidden="true">
      <polygon class="m-back" points="120,200 225,60 300,140 300,200" />
      <polygon class="m-main" points="0,200 150,22 290,200" />
      <polygon class="m-snow" points="150,22 125,52 138,48 150,58 162,47 176,53" />
      <polyline class="m-path" points="20,190 ${x},${y}" />
      <circle class="m-climber" cx="${x}" cy="${y}" r="7" />
      <text class="m-flag" x="146" y="18">🚩</text>
    </svg>`;
}

function shuffled<T>(a: T[]): T[] {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function startGame(test: Test): void {
  const prompts = shuffled(test.prompts ?? []).slice(0, ROUNDS);
  if (prompts.length === 0) return nav.test(test.id);
  playRound({ test, prompts, rounds: [] });
}

function header(game: Game, m: number): string {
  return `
    <div class="climb-head">
      ${mountain(m)}
      <div class="climb-stats">
        <div><span class="muted">Höjd</span><strong id="height">${fmt(m)} m</strong></div>
        <div><span class="muted">Fråga</span><strong>${Math.min(game.rounds.length + 1, game.prompts.length)} av ${game.prompts.length}</strong></div>
        <div><span class="muted">Poäng</span><strong id="points">${total(game)}</strong></div>
      </div>
    </div>`;
}

function playRound(game: Game): void {
  if (game.rounds.length >= game.prompts.length) return showEnd(game);
  const prompt = game.prompts[game.rounds.length];

  shell(
    `
    ${header(game, meters(total(game)))}
    <section class="card round">
      <h2 class="round-prompt">${esc(prompt.prompt)}</h2>
      <div class="timer"><div id="timer-bar"></div></div>
      <form id="guess" class="short">
        <input id="answer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ditt svar" maxlength="80">
        <button class="btn primary" type="submit">Svara</button>
      </form>
      <p class="muted tip">Ovanliga svar som stämmer ger mest poäng. Det finns ${prompt.answers.length} rätta svar i listan.</p>
    </section>
    <button class="link quit" id="quit">Avsluta spelet</button>`,
    { back: true },
  );

  const input = $("#answer") as HTMLInputElement;
  input.focus();
  const started = Date.now();
  let done = false;

  const finish = (timedOut: boolean) => {
    if (done) return;
    done = true;
    clearViewInterval(timer);
    const given = input.value.trim();
    const match = given ? findMatch(given, prompt) : null;
    const round: Round = {
      prompt,
      given,
      match,
      points: match ? POINTS[match.tier] : 0,
      timedOut: timedOut && !given,
      selfApproved: false,
    };
    game.rounds.push(round);
    showReveal(game, round);
  };

  const timer = viewInterval(() => {
    const left = Math.max(0, SECONDS - (Date.now() - started) / 1000);
    const bar = document.getElementById("timer-bar");
    if (bar) {
      bar.style.width = `${(left / SECONDS) * 100}%`;
      bar.classList.toggle("low", left < 8);
    }
    if (left <= 0) finish(true);
  }, 100);

  on("#guess", "submit", (e) => {
    e.preventDefault();
    if (input.value.trim()) finish(false);
  });
  on("#quit", "click", () => showEnd(game));
}

function showReveal(game: Game, round: Round): void {
  const before = meters(total(game) - round.points);
  const sorted = [...round.prompt.answers].sort((a, b) => b.tier - a.tier);

  const verdict = round.timedOut
    ? `<p class="verdict">⏰ Tiden tog slut</p>`
    : round.match
      ? `<p class="verdict">”${esc(round.given)}”: ${TIER_VERDICT[round.match.tier]}!</p>
         <p class="gain">+${round.points} poäng · +${fmt(meters(round.points))} m</p>`
      : `<p class="verdict">”${esc(round.given)}” finns inte i listan</p>
         <p class="muted">0 poäng. Kolla svaren nedan, eller räkna ditt svar om du vet att det stämmer.</p>`;

  shell(
    `
    ${header(game, before)}
    <section class="card round">
      <h2 class="round-prompt">${esc(round.prompt.prompt)}</h2>
      <div class="feedback ${round.match ? "good" : "bad"}" id="verdict">${verdict}</div>
      <h3 class="answers-title">Alla svar i listan</h3>
      <ul class="answers">${sorted
        .map(
          (a) => `
        <li class="${a === round.match ? "mine" : ""}">
          <div class="answer-line">
            <strong>${esc(a.answer)}</strong>
            <span class="tier t${a.tier}">${TIER_LABEL[a.tier]} · ${POINTS[a.tier]}</span>
          </div>
          ${a.note ? `<small class="muted">${esc(a.note)}</small>` : ""}
        </li>`,
        )
        .join("")}</ul>
      <div class="row">
        <button class="btn primary" id="next">${
          game.rounds.length >= game.prompts.length ? "Se resultatet →" : "Nästa fråga →"
        }</button>
        ${!round.match && round.given ? `<button class="btn" id="approve">Mitt svar stämmer också (+${SELF_APPROVED})</button>` : ""}
      </div>
    </section>`,
    { back: true },
  );

  // Climb animation from the old height to the new one.
  const after = meters(total(game));
  if (after > before) {
    const heightEl = $("#height");
    const start = performance.now();
    const step = (now: number) => {
      if (!document.body.contains(heightEl)) return; // left the view
      const t = Math.min(1, (now - start) / 900);
      const m = Math.round(before + (after - before) * (1 - (1 - t) ** 3));
      heightEl.textContent = `${fmt(m)} m`;
      app.querySelector(".climb-head .mountain")?.replaceWith(
        document.createRange().createContextualFragment(mountain(m)),
      );
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const next = () => playRound(game);
  on("#next", "click", next);
  on("#approve", "click", () => {
    round.points = SELF_APPROVED;
    round.selfApproved = true;
    next();
  });
  ($("#next") as HTMLButtonElement).focus();
  setKeys((e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      next();
    }
  });
}

function showEnd(game: Game): void {
  const points = total(game);
  const m = meters(points);
  const max = game.prompts.length * 100;
  const fullGame = game.rounds.length === game.prompts.length;
  const fresh = store.getTest(game.test.id) ?? game.test;
  const record = fullGame && points > (fresh.best ?? 0);
  if (record) store.upsertTest({ ...fresh, best: points });

  const best = (p: GamePrompt) => [...p.answers].sort((a, b) => b.tier - a.tier)[0];

  shell(
    `
    <section class="card result climb-result">
      ${mountain(m, true)}
      <div class="score">${fmt(m)}<span> m</span></div>
      <p class="msg">${milestone(m)}</p>
      <p class="muted">${points} av ${max} poäng${
        record ? ` · <span class="record">Nytt rekord! 🎉</span>` : fresh.best ? ` · rekord ${fresh.best}` : ""
      }</p>
      <div class="row actions">
        <button class="btn primary" id="again">Spela igen</button>
        ${game.test.questions.length ? `<button class="btn" id="quiz">Förhör mig</button>` : ""}
        <button class="btn" id="home">Till mina prov</button>
      </div>
    </section>
    ${
      game.rounds.length
        ? `<h2 class="section-title">Dina svar</h2>
      <ul class="missed">${game.rounds
        .map((r) => {
          const top = best(r.prompt);
          return `<li class="card">
            <p>${esc(r.prompt.prompt)}</p>
            <p>${
              r.timedOut
                ? "⏰ Inget svar"
                : `Du: <strong>${esc(r.given)}</strong> · ${
                    r.match ? TIER_LABEL[r.match.tier].toLowerCase() : r.selfApproved ? "eget svar" : "fanns inte med"
                  }`
            } · <strong>+${r.points}</strong></p>
            ${top && top !== r.match ? `<p class="muted">Bästa svaret: ${esc(top.answer)} (${POINTS[top.tier]})</p>` : ""}
          </li>`;
        })
        .join("")}</ul>`
        : ""
    }`,
    { back: true },
  );

  on("#again", "click", () => startGame(store.getTest(game.test.id) ?? game.test));
  on("#quiz", "click", () => nav.test(game.test.id));
  on("#home", "click", () => nav.home());
}
