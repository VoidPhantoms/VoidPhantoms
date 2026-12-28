export const MIN_NUMBER = 1;
export const MAX_NUMBER = 100;
export const STARTING_HEARTS = 5;

function randomNumber() {
  return Math.floor(Math.random() * (MAX_NUMBER - MIN_NUMBER + 1)) + MIN_NUMBER;
}

export function getHintRange(secret) {
  if (!Number.isInteger(secret) || secret < MIN_NUMBER || secret > MAX_NUMBER) {
    throw new RangeError("The secret number must be an integer from 1 to 100.");
  }

  const low = secret < 10 ? 1 : Math.min(90, Math.floor(secret / 10) * 10);
  const high = secret < 10 ? 10 : Math.min(MAX_NUMBER, low + 10);
  return Object.freeze({ low, high });
}

export function createGame(secret = randomNumber()) {
  if (!Number.isInteger(secret) || secret < MIN_NUMBER || secret > MAX_NUMBER) {
    throw new RangeError("The secret number must be an integer from 1 to 100.");
  }

  return {
    secret,
    hearts: STARTING_HEARTS,
    guesses: [],
    hint: null,
    hintUsed: false,
    status: "playing"
  };
}

export function submitGuess(game, guess) {
  if (!game || !Array.isArray(game.guesses)) {
    throw new TypeError("A valid game state is required.");
  }

  if (game.status !== "playing") {
    return { state: game, result: { kind: "finished", hintUnlocked: false } };
  }

  if (!Number.isInteger(guess) || guess < MIN_NUMBER || guess > MAX_NUMBER) {
    return { state: game, result: { kind: "invalid", hintUnlocked: false } };
  }

  if (game.guesses.includes(guess)) {
    return { state: game, result: { kind: "duplicate", hintUnlocked: false } };
  }

  const guesses = [...game.guesses, guess];

  if (guess === game.secret) {
    const state = { ...game, guesses, status: "won" };
    return { state, result: { kind: "won", hintUnlocked: false } };
  }

  const hearts = Math.max(0, game.hearts - 1);
  const hintUnlocked = hearts === 2 && !game.hintUsed;
  const hint = hintUnlocked ? getHintRange(game.secret) : game.hint;
  const status = hearts === 0 ? "lost" : "playing";
  const comparison = guess < game.secret ? "low" : "high";
  const state = {
    ...game,
    guesses,
    hearts,
    hint,
    hintUsed: game.hintUsed || hintUnlocked,
    status
  };

  return {
    state,
    result: {
      kind: status === "lost" ? "lost" : comparison,
      comparison,
      hintUnlocked,
      hint
    }
  };
}
