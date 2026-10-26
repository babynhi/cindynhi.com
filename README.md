# cindynhi.com

Cindy's personal website. The home screen is a Monet-style painting of the Seven Sisters chalk cliffs, drawn on a canvas, with wind, drifting clouds, gulls and grass that parts around your cursor.

The whole site is `public/index.html`, served as static assets by a Cloudflare Worker (see `wrangler.jsonc`).

## Run it locally

```sh
npm install
npm run dev      # http://localhost:8787
```

## Deploy

```sh
npx wrangler login   # once
npm run deploy
```
