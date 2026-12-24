# Publish the VoidPhantoms interactive profile

The interactive profile source is in this repository:

- \`index.html\` — page structure and metadata
- \`styles.css\` — responsive visual system and motion
- \`app.js\` — Three.js scene, interactions and public GitHub data

## Enable GitHub Pages

The repository is named \`VoidPhantoms\`, so it will publish as a project site.

1. Open [Repository Settings → Pages](https://github.com/VoidPhantoms/VoidPhantoms/settings/pages).
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch **main** and folder **/(root)**, then save.
4. Once GitHub finishes publishing, open:

   https://voidphantoms.github.io/VoidPhantoms/

The connected GitHub tools can commit the site files but cannot change the repository's Pages settings, so this one-time setting must be completed by an account owner.

## What the page uses

- Three.js **0.188.0**, pinned in the import map, for the interactive procedural 3D hero.
- A procedural LatheGeometry sculpture, custom orbital curves, metallic collars and a reflective environment.
- A lower-cost material and particle setting on smaller devices.
- Public GitHub REST API endpoints for public profile metrics and repository update metadata.
- No API keys, private-repository access, telemetry, database or paid service.

## Performance and accessibility

- The hero renderer caps its pixel ratio and uses a reduced scene on smaller devices.
- Rendering pauses when the 3D scene leaves the viewport or the tab is hidden.
- The motion toggle stops automatic scene movement.
- Reduced-motion preferences are respected.
- A static vector fallback remains visible if WebGL or the Three.js CDN is unavailable.
- Key project information and links remain in the HTML if live GitHub data cannot load.

## Featured work

The four featured projects are selected in \`index.html\`:

- \`agent-skills\`
- \`stmarys-ghazipur\`
- \`ORRERY\`
- \`void-rune-console\`

Descriptions are based on their public repository documentation. The VOID Command Center is labelled as a prototype because its README explicitly says it is not connected to production backend services.

Keep project metrics live from GitHub. Do not replace them with guessed commits, follower counts, stars or activity dates.
