# CLAUDE.md (clientadmin)

This folder is the clientadmin app. Its rules live one folder up, in the repo root's `CLAUDE.md` (`../CLAUDE.md`). The repo folder may have any name and sit anywhere, on Windows, macOS or Linux: always go by these relative paths, never by a folder name or an absolute path.

- **Read `../CLAUDE.md` first and follow it.** Claude Code normally loads it on its own when started here, because it reads the `CLAUDE.md` of every folder above the one it starts in. If it is not in your context, read it before doing anything else.
- Paths in `../CLAUDE.md` are written from the repo root (the folder above this one). Seen from this folder, `src/...` is `./src/...` and the repo-root files are one level up (`../`).
- **Design work:** before any UI design work, read `../DESIGN_BRAND.md` first, then the files it lists: `../DESIGN_STYLE_REFERENCE.md`, `../AI_SLOP_DONTS.md` and the `frontend-design` skill (`../.agents/skills/frontend-design/SKILL.md`). Brand colours come first.
- **Any OS:** paths here use `/`, which works in Windows PowerShell, macOS and Linux. Commands are plain npm and run the same everywhere from this folder: `npm run dev`, `npm run lint`, `npm run build` (there is no test runner). Setting an environment variable differs by shell (PowerShell `$env:API_URL = "..."`, macOS / Linux `API_URL=... npm run dev`); use the one for the shell you are in.
