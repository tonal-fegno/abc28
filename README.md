# ABC 28th Anniversary – Poster maker

Create a personalised poster to support the ABC 28th Anniversary campaign: upload a photo, position it inside the frame, and download it.

Live: https://tonal-fegno.github.io/abc28/

- Static site in `public/` (no build step). Photos are processed in the browser and never uploaded.
- Every push to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`.
- Run locally: `python -m http.server 5173 -d public`
