# VoidPhantoms Voting — Frontend Test Prototype

An isolated, frontend-only voting experience at `games/voting/`, styled to match the existing Tic-Tac-Toe reference.

## Included

- Explore, Results, My votes and Admin preview views.
- Seeded single-choice, multiple-choice and closed example polls.
- Local demo ballot submission and same-browser duplicate prevention.
- Results visualisation with ballot-based percentages.
- Create demo polls, save drafts, publish, pause, resume, close and archive.
- Keyboard-operable tabs, responsive layouts and reduced-motion support.

## Important limitations

This is not a production voting service. It has no Supabase integration, real authentication, server-side authorization, database transactions, trusted duplicate-vote prevention or cross-device synchronization. Browser storage is user-controlled and may be cleared or edited. The Admin preview is deliberately unprotected and must not be used to manage real polls. Seeded totals are illustrative demo data.

Before real participants use this system, implement the production backend, database constraints, RLS policies, administrator authorization and atomic vote-submission operation described in the project specification.

## Preview

Open `games/voting/index.html` through a static web server. It is designed to run under the GitHub Pages project path `/VoidPhantoms/games/voting/`.
