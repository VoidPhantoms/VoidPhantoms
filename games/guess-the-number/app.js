import { createGame, submitGuess, STARTING_HEARTS } from "./game.mjs";

const byId = (id) => document.getElementById(id);
const displayValue = byId("entry-value");
const displayPlaceholder = byId("entry-placeholder");
const statusMessage = byId("status-message");
const characterStage = byId("mascot-stage");
const characterMessage = byId("character-message");
const heartsRow = byId("hearts-row");
const heartsCount = byId("heart-count");
const hintPanel = byId("hint-panel");
const hintRange = byId("hint-range");
const historyList = byId("guess-history");
const historyEmpty = byId("history-empty");
const guessCount = byId("guess-count");
const resultPanel = byId("result-panel");
const resultTitle = byId("result-title");
const resultMessage = byId("result-message");
const guessButton = byId("guess-button");
const digitButtons = [...document.querySelectorAll("[data-digit]")];

let game = createGame();
let entry = "";
let history = [];

function setStatus(message, tone = "neutral") {
  statusMessage.textContent = message;
  characterMessage.textContent = message;
  const mood = ({ neutral: "idle", warning: "oops", success: "win", feedback: "thinking" })[tone] || tone;
  characterStage.dataset.mood = mood;
}

function reactToGuess() {
  characterStage.classList.remove("is-reacting");
  void characterStage.offsetWidth;
  characterStage.classList.add("is-reacting");
}

function render() {
  displayValue.textContent = entry || "—";
  displayValue.hidden = !entry;
  displayPlaceholder.hidden = Boolean(entry);

  heartsCount.textContent = game.hearts + (game.hearts === 1 ? " heart left" : " hearts left");
  heartsRow.setAttribute("aria-label", game.hearts + " of " + STARTING_HEARTS + " hearts remaining");

  document.querySelectorAll("[data-heart]").forEach((heart) => {
    const value = Number(heart.dataset.heart);
    heart.classList.toggle("is-spent", value > game.hearts);
  });

  hintPanel.hidden = !game.hint;
  if (game.hint) {
    hintRange.textContent = "Your number is in the range " + game.hint.low + "–" + game.hint.high + ".";
  }

  guessCount.textContent = String(game.guesses.length);
  historyEmpty.hidden = history.length > 0;
  historyList.replaceChildren();

  history.forEach((item) => {
    const row = document.createElement("li");
    row.className = "history-item";

    const value = document.createElement("span");
    value.className = "history-number";
    value.textContent = String(item.value);

    const detail = document.createElement("span");
    detail.className = "history-detail";
    detail.textContent = item.label;

    row.append(value, detail);
    historyList.append(row);
  });

  const active = game.status === "playing";
  digitButtons.forEach((button) => { button.disabled = !active; });
  byId("clear-button").disabled = !active || !entry;
  byId("backspace-button").disabled = !active || !entry;
  guessButton.disabled = !active || !entry;
  byId("new-game-button").disabled = false;

  resultPanel.hidden = active;
}

function addDigit(digit) {
  if (game.status !== "playing") return;

  if (!entry && digit === "0") {
    setStatus("Start with a number from 1 to 100.", "warning");
    return;
  }

  if (entry.length >= 3) {
    setStatus("A guess can have up to three digits.", "warning");
    return;
  }

  const next = entry + digit;
  if (Number(next) > 100) {
    setStatus("The largest number is 100.", "warning");
    return;
  }

  entry = next;
  render();
  setStatus("Your guess is ready.", "thinking");
}

function clearEntry() {
  if (game.status !== "playing") return;
  entry = "";
  render();
  setStatus("Number cleared. Choose a new guess.", "idle");
}

function deleteDigit() {
  if (game.status !== "playing" || !entry) return;
  entry = entry.slice(0, -1);
  render();
  setStatus(entry ? "Last digit removed." : "Choose a number from 1 to 100.", "thinking");
}

function showResult(kind) {
  if (kind === "won") {
    resultTitle.textContent = "You found it!";
    resultMessage.textContent = "The number was " + game.secret + ". You solved it in " +
      game.guesses.length + (game.guesses.length === 1 ? " guess" : " guesses") +
      " with " + game.hearts + (game.hearts === 1 ? " heart left." : " hearts left.");
    resultPanel.dataset.result = "won";
    setStatus("You got it! The hidden number was " + game.secret + ".", "win");
    reactToGuess();
    return;
  }

  resultTitle.textContent = "Out of hearts";
  resultMessage.textContent = "The hidden number was " + game.secret + ". Start a fresh round and try again.";
  resultPanel.dataset.result = "lost";
  setStatus("So close! The hidden number was " + game.secret + ". Let's try again.", "lost");
  reactToGuess();
}

function makeGuess() {
  if (game.status !== "playing") return;

  if (!entry) {
    setStatus("Choose a number before guessing.", "warning");
    return;
  }

  const guess = Number(entry);
  const outcome = submitGuess(game, guess);
  const result = outcome.result;

  if (result.kind === "invalid") {
    setStatus("That number won't work. Choose a whole number from 1 to 100.", "oops");
    reactToGuess();
    return;
  }

  if (result.kind === "duplicate") {
    setStatus("We already tried " + guess + ". Pick a fresh number!", "duplicate");
    reactToGuess();
    return;
  }

  if (result.kind === "finished") return;

  game = outcome.state;

  if (result.kind === "won") {
    history.unshift({ value: guess, label: "Correct", kind: "correct" });
    entry = "";
    render();
    showResult("won");
    return;
  }

  const label = result.comparison === "low" ? "Too low" : "Too high";
  history.unshift({ value: guess, label, kind: result.comparison });
  entry = "";
  render();

  if (result.kind === "lost") {
    showResult("lost");
    return;
  }

  const message = result.comparison === "low"
    ? "Too low! Aim higher."
    : "Too high! Try a lower number.";

  if (result.hintUnlocked) {
    setStatus(message + " Your clue: between " + result.hint.low + " and " +
      result.hint.high + ".", "hint");
  } else {
    setStatus(message, result.comparison);
  }
  reactToGuess();
}

function newGame() {
  game = createGame();
  entry = "";
  history = [];
  resultPanel.dataset.result = "";
  render();
  setStatus("Fresh round! Five hearts and a new mystery. Let's find it.", "idle");
}

digitButtons.forEach((button) => {
  button.addEventListener("click", () => addDigit(button.dataset.digit));
});

byId("clear-button").addEventListener("click", clearEntry);
byId("backspace-button").addEventListener("click", deleteDigit);
guessButton.addEventListener("click", makeGuess);
byId("new-game-button").addEventListener("click", newGame);
byId("play-again-button").addEventListener("click", newGame);

render();
setStatus("Ready, explorer? Find the hidden number from 1 to 100.", "idle");
