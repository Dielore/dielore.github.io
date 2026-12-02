# dielore.github.io

Source of [dielore.github.io](https://dielore.github.io), the website of Dielore: AI agents that debug chips.

```sh
npm ci
npm run build    # static site in dist/ (prerendered routes, 404.html, sitemap)
npm run preview  # serves dist/ on http://localhost:4173
```

Every push to `main` builds and deploys with GitHub Actions (`.github/workflows/deploy.yml`).
