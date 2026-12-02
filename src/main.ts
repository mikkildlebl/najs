import "./style.css";
import { buildManualPrompt, describeError, generateWithClaude, parseClaudeReply } from "./ai";
import { isShortAnswerCorrect } from "./grade";
import { generateLocally, guessTitle } from "./local";
import { startGame } from "./game";
import * as store from "./storage";
import { $, app, esc, nav, on, setKeys, shell } from "./ui";
import type { Draft, GamePrompt, KindFilter, Method, Question, Test } from "./types";

// ---------- helpers ----------

function questionCount(n: number): string {
  return `${n} förhörsfråg${n === 1 ? "a" : "or"}`;
}

function pct(x: number): string {
  return `${Math.round(x * 100)} %`;
}

function correctAnswerText(q: Question): string {
  if (q.kind === "mc") return q.options[q.correctIndex];
  if (q.kind === "tf") return q.correctBool ? "Sant" : "Falskt";
  return q.accepted[0];
}

const KIND_LABEL: Record<Question["kind"], string> = {
  mc: "Flerval",
  tf: "Sant eller falskt",
  short: "Skriv svaret",
};

// ---------- home ----------

function showHome(): void {
  const tests = store.loadTests();
  const list = tests.length
    ? `<ul class="tests">${tests
        .map(
          (t) => `
        <li class="card test-row">
          <button class="test-open" data-id="${t.id}">
            <strong>${esc(t.title)}</strong>
            <small>${
              t.prompts?.length
                ? `🏔️ Spel${t.best ? ` · rekord ${t.best} p` : ""} · `
                : ""
            }${questionCount(t.questions.length)}${
              t.lastScore !== undefined ? ` · senast ${pct(t.lastScore)} rätt` : ""
            }</small>
          </button>
          <button class="btn primary small" data-start="${t.id}">${t.prompts?.length ? "Spela" : "Plugga"}</button>
        </li>`,
        )
        .join("")}</ul>`
    : `<div class="empty card">
         <p><strong>Inga prov än.</strong></p>
         <p>Klistra in det du ska plugga på, till exempel anteckningar, en text ur boken eller en gloslista, så gör najs ett spel och förhörsfrågor av det.</p>
       </div>`;

  shell(`
    <section class="hero">
      <h1>Vad ska du plugga på?</h1>
      <p>Lägg in materialet till provet och klättra mot toppen genom att kunna det.</p>
      <button class="btn primary big" id="new">+ Nytt prov</button>
    </section>
    <h2 class="section-title">Mina prov</h2>
    ${list}`);

  on("#new", "click", () => showEditor());
  on(".test-open", "click", (e) => showTest((e.currentTarget as HTMLElement).dataset.id!));
  on("[data-start]", "click", (e) => {
    const t = store.getTest((e.currentTarget as HTMLElement).dataset.start!);
    if (t?.prompts?.length) startGame(t);
    else if (t) startQuiz(t);
  });
}

// ---------- editor / generate ----------

function saveNewTest(
  existing: Test | undefined,
  draft: Draft,
  generated: { title: string; questions: Question[]; prompts?: GamePrompt[] },
  source: Test["source"],
): void {
  const test: Test = {
    id: existing?.id ?? store.newId(),
    title: draft.title || generated.title,
    material: draft.material,
    questions: generated.questions,
    prompts: generated.prompts?.length ? generated.prompts : undefined,
    createdAt: existing?.createdAt ?? Date.now(),
    source,
  };
  store.upsertTest(test);
  showTest(test.id);
}

function showEditor(existing?: Test, draft?: Draft): void {
  const settings = store.loadSettings();
  const { apiKey } = settings;
  let method: Method = settings.method ?? (apiKey ? "api" : "manual");
  if (method === "api" && !apiKey) method = "manual";
  const count = draft?.count ?? 15;
  const kinds = draft?.kinds ?? "mixed";

  const methodOption = (value: Method, title: string, text: string, disabled = false) => `
    <label class="method ${disabled ? "disabled" : ""}">
      <input type="radio" name="method" value="${value}" ${method === value ? "checked" : ""} ${disabled ? "disabled" : ""}>
      <span><strong>${title}</strong><small>${text}</small></span>
    </label>`;

  shell(
    `
    <h1>${existing ? "Gör nya frågor" : "Nytt prov"}</h1>
    <form id="editor" class="card form">
      <label><span>Namn på provet <span class="muted">(valfritt)</span></span>
        <input id="title" type="text" maxlength="80" placeholder="T.ex. Franska revolutionen" value="${esc(draft?.title ?? existing?.title ?? "")}">
      </label>
      <label>Materialet
        <textarea id="material" rows="14" required placeholder="Klistra in anteckningar, en text ur boken, en instuderingslista eller glosor.

Glosor och begrepp funkar bäst en per rad:
fotosyntes – när växter gör socker av ljus, vatten och koldioxid
la maison – huset">${esc(draft?.material ?? existing?.material ?? "")}</textarea>
      </label>
      <div class="row">
        <label class="file">📄 Ladda upp textfil<input id="file" type="file" accept=".txt,.md,.csv,text/plain" hidden></label>
        <span class="muted" id="charcount"></span>
      </div>
      <div class="row two">
        <label>Antal förhörsfrågor
          <select id="count">${[5, 10, 15, 20, 30, 40]
            .map((n) => `<option ${n === count ? "selected" : ""}>${n}</option>`)
            .join("")}</select>
        </label>
        <label>Typ av frågor
          <select id="kinds">${(
            [
              ["mixed", "Blandat"],
              ["mc", "Flerval"],
              ["tf", "Sant eller falskt"],
              ["short", "Skriv svaret"],
            ] as const
          )
            .map(([v, t]) => `<option value="${v}" ${v === kinds ? "selected" : ""}>${t}</option>`)
            .join("")}</select>
        </label>
      </div>
      <fieldset class="methods">
        <legend>Vem gör frågorna?</legend>
        ${methodOption(
          "manual",
          "Claude, via kopiera och klistra in",
          "Funkar med ditt vanliga Claude-konto. Du kopierar en text till Claude och klistrar in svaret här.",
        )}
        ${methodOption(
          "api",
          "Claude, automatiskt",
          apiKey
            ? "Med din API-nyckel."
            : `Kräver en API-nyckel. <button type="button" class="link" id="to-settings">Lägg till</button>`,
          !apiKey,
        )}
        ${methodOption("local", "najs, utan AI", "Bara enklare förhörsfrågor (lucktext och glosor), inget spel.")}
      </fieldset>
      <p class="error" id="error" hidden></p>
      <button class="btn primary big" id="go" type="submit">Skapa frågor</button>
    </form>`,
    { back: true },
  );

  const material = $("#material") as HTMLTextAreaElement;
  const updateCount = () => {
    const words = material.value.trim() ? material.value.trim().split(/\s+/).length : 0;
    $("#charcount").textContent = words ? `${words} ord` : "";
  };
  material.addEventListener("input", updateCount);
  updateCount();

  on("#to-settings", "click", showSettings);
  on("#file", "change", async (e) => {
    const files = (e.target as HTMLInputElement).files;
    if (!files?.length) return;
    const texts = await Promise.all([...files].map((f) => f.text()));
    material.value = [material.value.trim(), ...texts].filter(Boolean).join("\n\n");
    const title = $("#title") as HTMLInputElement;
    if (!title.value) title.value = files[0].name.replace(/\.[^.]+$/, "");
    updateCount();
  });

  on("#editor", "submit", async (e) => {
    e.preventDefault();
    const current: Draft = {
      title: ($("#title") as HTMLInputElement).value.trim(),
      material: material.value.trim(),
      count: Number(($("#count") as HTMLSelectElement).value),
      kinds: ($("#kinds") as HTMLSelectElement).value as KindFilter,
    };
    const chosen = (app.querySelector<HTMLInputElement>('input[name="method"]:checked')?.value ??
      "manual") as Method;
    const errorEl = $("#error");
    const go = $("#go") as HTMLButtonElement;
    errorEl.hidden = true;

    if (current.material.split(/\s+/).length < 8) {
      errorEl.textContent = "Lägg in lite mer material först.";
      errorEl.hidden = false;
      return;
    }
    store.saveSettings({ ...store.loadSettings(), method: chosen });

    if (chosen === "manual") return showManual(existing, current);

    go.disabled = true;
    go.textContent = chosen === "api" ? "Claude läser materialet…" : "Skapar frågor…";

    try {
      if (chosen === "api") {
        const res = await generateWithClaude({
          apiKey,
          material: current.material,
          count: current.count,
          kinds: current.kinds,
          onProgress: (chars) => {
            go.textContent = `Claude skriver frågor… (${Math.round(chars / 1000)}k tecken)`;
          },
        });
        saveNewTest(existing, current, res, "ai");
      } else {
        const questions = generateLocally(current.material, current.count, current.kinds);
        if (questions.length === 0) {
          throw new Error(
            "Hittade inget att fråga om. Skriv hela meningar, eller en glosa/ett begrepp per rad (”ord – förklaring”).",
          );
        }
        saveNewTest(existing, current, { title: guessTitle(current.material), questions }, "local");
      }
    } catch (err) {
      errorEl.textContent = describeError(err);
      errorEl.hidden = false;
      go.disabled = false;
      go.textContent = "Skapa frågor";
    }
  });
}

/** Copy a prompt to claude.ai by hand, then paste the reply back. */
function showManual(existing: Test | undefined, draft: Draft): void {
  const prompt = buildManualPrompt(draft.material, draft.count, draft.kinds);
  shell(
    `
    <h1>Fråga Claude</h1>
    <section class="card step">
      <h2><span class="num">1</span> Kopiera texten till Claude</h2>
      <p class="muted">Texten innehåller ditt material och instruktioner för hur frågorna ska se ut.</p>
      <div class="row">
        <button class="btn primary" id="copy">📋 Kopiera texten</button>
        <a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener">Öppna Claude ↗</a>
      </div>
      <p class="hint ok" id="copied" hidden>Kopierat! Klistra in det i en ny chatt hos Claude och skicka.</p>
      <details>
        <summary>Visa texten</summary>
        <textarea id="prompt" readonly rows="10">${esc(prompt)}</textarea>
      </details>
    </section>
    <section class="card step">
      <h2><span class="num">2</span> Klistra in Claudes svar</h2>
      <p class="muted">Kopiera hela svaret (kopiera-knappen under svaret hos Claude) och klistra in det här.</p>
      <form id="paste" class="form">
        <textarea id="reply" rows="8" placeholder='{ "title": …, "questions": [ … ] }'></textarea>
        <p class="error" id="error" hidden></p>
        <button class="btn primary big" type="submit">Skapa provet</button>
      </form>
    </section>
    <button class="link quit" id="edit">← Ändra materialet</button>`,
    { back: true },
  );

  on("#copy", "click", async () => {
    const area = $("#prompt") as HTMLTextAreaElement;
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // Clipboard API can be unavailable (e.g. http); fall back to selecting the text.
      (area.closest("details") as HTMLDetailsElement).open = true;
      area.select();
      document.execCommand("copy");
    }
    $("#copied").hidden = false;
  });
  on("#edit", "click", () => showEditor(existing, draft));
  on("#paste", "submit", (e) => {
    e.preventDefault();
    const errorEl = $("#error");
    errorEl.hidden = true;
    try {
      saveNewTest(existing, draft, parseClaudeReply(($("#reply") as HTMLTextAreaElement).value), "ai");
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : String(err);
      errorEl.hidden = false;
    }
  });
}

// ---------- test overview ----------

function showTest(id: string): void {
  const test = store.getTest(id);
  if (!test) return showHome();
  const counts = { mc: 0, tf: 0, short: 0 };
  test.questions.forEach((q) => counts[q.kind]++);

  shell(
    `
    <section class="card test-head">
      <h1>${esc(test.title)}</h1>
      <p class="muted">${test.prompts?.length ? `${test.prompts.length} spelfrågor · ` : ""}${questionCount(test.questions.length)} · ${[
        counts.mc && `${counts.mc} flerval`,
        counts.tf && `${counts.tf} sant/falskt`,
        counts.short && `${counts.short} skriv svaret`,
      ]
        .filter(Boolean)
        .join(", ")}${test.source === "ai" ? " · gjorda av Claude" : ""}</p>
      ${test.best ? `<p>Ditt rekord i spelet: <strong>${test.best} poäng</strong>.</p>` : ""}
      ${test.lastScore !== undefined ? `<p>Senaste förhöret: <strong>${pct(test.lastScore)}</strong> rätt direkt.</p>` : ""}
      ${
        test.prompts?.length
          ? `<button class="btn primary big" id="play">🏔️ Spela Klättra</button>
             <p class="muted game-tip">Skriv egna svar på öppna frågor. Ju ovanligare rätt svar, desto högre klättrar du.</p>`
          : `<p class="hint">Spelet kräver att Claude gör frågorna. Klicka ”Gör nya frågor” och välj Claude.</p>`
      }
      ${
        test.questions.length
          ? `<button class="btn ${test.prompts?.length ? "" : "primary big"}" id="start">Förhör mig</button>`
          : ""
      }
      <div class="row actions">
        <button class="btn" id="regen">Gör nya frågor</button>
        <button class="btn danger" id="delete">Ta bort</button>
      </div>
    </section>
    <details class="card">
      <summary>Visa förhörsfrågorna och svaren</summary>
      <ol class="qlist">${test.questions
        .map(
          (q) => `<li><span>${esc(q.prompt)}</span><br><small class="muted">${KIND_LABEL[q.kind]}</small> →
            <strong>${esc(correctAnswerText(q))}</strong></li>`,
        )
        .join("")}</ol>
    </details>
    <details class="card">
      <summary>Visa materialet</summary>
      <pre class="material">${esc(test.material)}</pre>
    </details>`,
    { back: true },
  );

  on("#play", "click", () => startGame(test));
  on("#start", "click", () => startQuiz(test));
  on("#regen", "click", () => showEditor(test));
  on("#delete", "click", () => {
    if (confirm(`Ta bort ”${test.title}”?`)) {
      store.deleteTest(test.id);
      showHome();
    }
  });
}

// ---------- quiz ----------

interface Quiz {
  test: Test;
  /** Queue of question indices; missed questions are put back in. */
  queue: number[];
  pos: number;
  /** Indices in this round. */
  round: number[];
  firstTry: Map<number, boolean>;
  retries: Map<number, number>;
  done: Set<number>;
}

function shuffled<T>(a: T[]): T[] {
  return [...a].sort(() => Math.random() - 0.5);
}

function startQuiz(test: Test, only?: number[]): void {
  const round = only ?? test.questions.map((_, i) => i);
  showQuestion({
    test,
    queue: shuffled(round),
    pos: 0,
    round,
    firstTry: new Map(),
    retries: new Map(),
    done: new Set(),
  });
}

function showQuestion(quiz: Quiz): void {
  if (quiz.pos >= quiz.queue.length) return showResults(quiz);
  const qi = quiz.queue[quiz.pos];
  const q = quiz.test.questions[qi];
  const isRetry = quiz.firstTry.has(qi);
  const progress = quiz.done.size / quiz.round.length;

  let answerUi: string;
  if (q.kind === "mc") {
    answerUi = `<div class="options">${q.options
      .map(
        (o, i) =>
          `<button class="option" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`,
      )
      .join("")}</div>`;
  } else if (q.kind === "tf") {
    answerUi = `<div class="options tf">
        <button class="option" data-b="1"><kbd>S</kbd><span>Sant</span></button>
        <button class="option" data-b="0"><kbd>F</kbd><span>Falskt</span></button>
      </div>`;
  } else {
    answerUi = `<form id="short" class="short">
        <input id="answer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Skriv ditt svar">
        <button class="btn primary" type="submit">Svara</button>
      </form>`;
  }

  shell(
    `
    <div class="progress"><div style="width:${progress * 100}%"></div></div>
    <p class="muted quiz-meta">${quiz.done.size} av ${quiz.round.length} klara${
      isRetry ? ` · <span class="again">en gång till</span>` : ""
    } · ${KIND_LABEL[q.kind]}</p>
    <section class="card question">
      <h2>${esc(q.prompt)}</h2>
      ${answerUi}
      <div id="feedback"></div>
    </section>
    <button class="link quit" id="quit">Avsluta förhöret</button>`,
    { back: true },
  );

  let answered = false;
  const answer = (correct: boolean, given?: string) => {
    if (answered) return;
    answered = true;
    mark(quiz, qi, correct);
    app.querySelectorAll<HTMLButtonElement>(".option").forEach((b) => (b.disabled = true));
    if (q.kind === "mc") {
      app.querySelector(`.option[data-i="${q.correctIndex}"]`)?.classList.add("right");
    } else if (q.kind === "tf") {
      app.querySelector(`.option[data-b="${q.correctBool ? 1 : 0}"]`)?.classList.add("right");
    } else {
      ($("#answer") as HTMLInputElement).disabled = true;
      app.querySelector<HTMLButtonElement>("#short button")!.disabled = true;
    }
    showFeedback(quiz, q, qi, correct, given);
  };

  on(".option[data-i]", "click", (e) => {
    const el = e.currentTarget as HTMLElement;
    const correct = Number(el.dataset.i) === q.correctIndex;
    if (!correct) el.classList.add("wrong");
    answer(correct);
  });
  on(".option[data-b]", "click", (e) => {
    const el = e.currentTarget as HTMLElement;
    const correct = (el.dataset.b === "1") === q.correctBool;
    if (!correct) el.classList.add("wrong");
    answer(correct);
  });
  on("#short", "submit", (e) => {
    e.preventDefault();
    const given = ($("#answer") as HTMLInputElement).value;
    if (!given.trim()) return;
    answer(isShortAnswerCorrect(given, q.accepted), given);
  });
  on("#quit", "click", () => showResults(quiz));

  if (q.kind === "short") ($("#answer") as HTMLInputElement).focus();

  setKeys((e) => {
    if (answered || e.target instanceof HTMLInputElement) return;
    const key = e.key.toLowerCase();
    if (q.kind === "mc" && /^[1-9]$/.test(key)) {
      app.querySelector<HTMLButtonElement>(`.option[data-i="${Number(key) - 1}"]`)?.click();
    } else if (q.kind === "tf" && (key === "s" || key === "t")) {
      app.querySelector<HTMLButtonElement>(`.option[data-b="1"]`)?.click();
    } else if (q.kind === "tf" && key === "f") {
      app.querySelector<HTMLButtonElement>(`.option[data-b="0"]`)?.click();
    }
  });
}

function mark(quiz: Quiz, qi: number, correct: boolean): void {
  if (!quiz.firstTry.has(qi)) quiz.firstTry.set(qi, correct);
  if (correct) {
    quiz.done.add(qi);
    return;
  }
  // Ask a missed question again a little later (max 2 extra times).
  const tries = quiz.retries.get(qi) ?? 0;
  if (tries < 2) {
    quiz.retries.set(qi, tries + 1);
    const at = Math.min(quiz.pos + 4, quiz.queue.length);
    quiz.queue.splice(at, 0, qi);
  } else {
    quiz.done.add(qi);
  }
}

function showFeedback(quiz: Quiz, q: Question, qi: number, correct: boolean, given?: string): void {
  const fb = $("#feedback");
  fb.className = `feedback ${correct ? "good" : "bad"}`;
  fb.innerHTML = `
    <p class="verdict">${correct ? "Rätt! 🎉" : "Inte riktigt."}</p>
    ${!correct ? `<p>Rätt svar: <strong>${esc(correctAnswerText(q))}</strong></p>` : ""}
    ${correct && q.kind === "short" && given && q.accepted.length ? `<p class="muted">Facit: ${esc(q.accepted[0])}</p>` : ""}
    ${q.explanation ? `<p class="explanation">${esc(q.explanation)}</p>` : ""}
    <div class="row">
      <button class="btn primary" id="next">Nästa →</button>
      ${!correct && q.kind === "short" ? `<button class="btn" id="override">Jag hade rätt</button>` : ""}
    </div>`;

  const next = () => {
    quiz.pos++;
    showQuestion(quiz);
  };
  on("#next", "click", next);
  on("#override", "click", () => {
    // Undo the "wrong": count as right and drop the scheduled retry.
    quiz.firstTry.set(qi, quiz.retries.get(qi) === 1 ? true : quiz.firstTry.get(qi)!);
    const later = quiz.queue.indexOf(qi, quiz.pos + 1);
    if (later !== -1) quiz.queue.splice(later, 1);
    quiz.done.add(qi);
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

function showResults(quiz: Quiz): void {
  const asked = [...quiz.firstTry.keys()];
  const right = asked.filter((i) => quiz.firstTry.get(i));
  const missed = asked.filter((i) => !quiz.firstTry.get(i));
  const score = asked.length ? right.length / asked.length : 0;

  // Only a full round over the whole test counts as the test's score.
  if (asked.length === quiz.test.questions.length) {
    store.upsertTest({ ...quiz.test, lastScore: score });
  }

  const msg =
    asked.length === 0
      ? "Du svarade inte på några frågor."
      : score === 1
        ? "Alla rätt direkt. Du kan det här! 🏆"
        : score >= 0.8
          ? "Riktigt bra! Kör de du missade en gång till."
          : score >= 0.5
            ? "Bra jobbat! Lite till så sitter det."
            : "Det här behöver du öva mer på. Kör igen!";

  shell(
    `
    <section class="card result">
      <div class="score">${right.length}<span>/${asked.length}</span></div>
      <p class="muted">rätt på första försöket</p>
      <p class="msg">${msg}</p>
      <div class="row actions">
        ${missed.length ? `<button class="btn primary" id="missed">Öva på de ${missed.length} jag missade</button>` : ""}
        <button class="btn ${missed.length ? "" : "primary"}" id="again">Kör hela igen</button>
        <button class="btn" id="home">Till mina prov</button>
      </div>
    </section>
    ${
      missed.length
        ? `<h2 class="section-title">Det här missade du</h2>
           <ul class="missed">${missed
             .map((i) => {
               const q = quiz.test.questions[i];
               return `<li class="card"><p>${esc(q.prompt)}</p><p>Rätt svar: <strong>${esc(
                 correctAnswerText(q),
               )}</strong></p>${q.explanation ? `<p class="muted">${esc(q.explanation)}</p>` : ""}</li>`;
             })
             .join("")}</ul>`
        : ""
    }`,
    { back: true },
  );

  on("#missed", "click", () => startQuiz(quiz.test, missed));
  on("#again", "click", () => startQuiz(store.getTest(quiz.test.id) ?? quiz.test));
  on("#home", "click", showHome);
}

// ---------- settings ----------

function showSettings(): void {
  const settings = store.loadSettings();
  shell(
    `
    <h1>Inställningar</h1>
    <form id="settings" class="card form">
      <label>Claude API-nyckel
        <input id="key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(settings.apiKey)}">
      </label>
      <p class="muted">Med en nyckel läser Claude ditt material och gör riktiga förståelsefrågor. Utan nyckel gör najs enklare frågor själv.</p>
      <p class="muted">Du skapar en nyckel på <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>. Den sparas bara i den här webbläsaren och skickas bara till Anthropic. Använd inte najs med nyckel på en dator som andra också använder.</p>
      <div class="row">
        <button class="btn primary" type="submit">Spara</button>
        ${settings.apiKey ? `<button class="btn danger" type="button" id="remove">Ta bort nyckeln</button>` : ""}
      </div>
      <p class="hint ok" id="saved" hidden>Sparat!</p>
    </form>`,
    { back: true },
  );
  on("#settings", "submit", (e) => {
    e.preventDefault();
    store.saveSettings({ ...settings, apiKey: ($("#key") as HTMLInputElement).value.trim() });
    $("#saved").hidden = false;
    setTimeout(showHome, 600);
  });
  on("#remove", "click", () => {
    store.saveSettings({ ...settings, apiKey: "" });
    showSettings();
  });
}

nav.home = showHome;
nav.settings = showSettings;
nav.test = showTest;
showHome();
