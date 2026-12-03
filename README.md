# cindynhi.com

The personal website of **Cindy Nguyen**, a computer science student at Concordia University in Montréal.

**Live at [cindynhi.com](https://cindynhi.com)**

![The home screen: the Seven Sisters chalk cliffs painted in an impressionist style](public/img/og.jpg)

## What it is

The whole site is one painting you scroll through. Every scene is painted live on a `<canvas>` with thousands of small brush strokes, in the soft, hazy style of a Monet. It uses no image files for the scenery and no frameworks.

Scrolling pans the view to the left through four scenes:

| Scene | What's there |
| --- | --- |
| **The clifftop** | The Seven Sisters chalk cliffs and the red-and-white lighthouse, with wind gusts rolling through the grass, drifting clouds, gulls and a moving sea. The grass bends around your cursor. |
| **The meadow** | The **About** card, made of white paper lace, with links to LinkedIn, email and GitHub. You can tap a cow to make it moo. |
| **The lake** | **Projects**, with swans on the water. Each project opens in its own lace card with screenshots, how it was built, and links to its GitHub repo and Devpost page. |
| **The field** | **Experience**: clubs and roles, set in long grass moving in the wind. Each opens with a picture of the club's website and a link to it. |

There's a short loading screen in the clouds with a swan swimming circles, and a soft song plays in the background. You can pause it with the button in the corner.

## Projects on the site

- **PULSE**: real-world zombie tag with your friends, built at CodeJam 16. [Repo](https://github.com/babynhi/PULSE)
- **Finance For Dummies**: an AI financial coach for beginner investors. Finalist at the PolyFinances Datathon 2026 (National Bank of Canada × AWS). [Repo](https://github.com/HibaTydrini/FinanceForIdiots) · [Devpost](https://devpost.com/software/finance-for-dummies)
- **ROOME**: a Discord bot for booking rooms and spaces at Concordia. [Repo](https://github.com/babynhi/ROOME)

## How it's built

- Plain HTML, CSS and JavaScript, with no build step and no dependencies in the browser
- Every scene is painted on an HTML canvas at load time, then animated (wind, grass, water, swans, gulls, cows)
- The cows' "MOOO" is a short voice clip synthesized from scratch (see `tools/cartoon-moo.py`) and embedded in the page
- Hosted as static assets on **Cloudflare Workers**

## Project layout

```
.
├── public/                  everything that gets served
│   ├── index.html           the page: menu, About card, project and experience cards
│   ├── css/style.css        styles for the words, notes and lace pop-ups
│   ├── js/site.js           paints the scenes, pans between them, runs the pop-ups, cows and music
│   ├── img/
│   │   ├── meadow.jpg       the snapshot on the About card
│   │   ├── work/            screenshots of the projects and the clubs' websites, shown in their pop-ups
│   │   └── og.jpg           the link preview image
│   └── apple-touch-icon.png the home-screen icon (a swan)
├── tools/
│   └── cartoon-moo.py       makes the cow's moo sound (Python + NumPy)
├── wrangler.jsonc           Cloudflare Workers config (static assets, custom domains)
└── package.json             scripts for running and deploying
```

## Run it locally

You need a recent version of [Node.js](https://nodejs.org/).

```sh
npm install
npm run dev        # http://localhost:8787
```

Because the site is static, you can also just open `public/index.html` in a browser.

## Deploy

```sh
npx wrangler login # once
npm run deploy
```

This uploads `public/` to Cloudflare and serves it on `cindynhi.com` and `www.cindynhi.com`.

## Making the moo

```sh
pip install numpy
python tools/cartoon-moo.py   # writes cartoon-moo.wav
```

---

The paintings, writing and design on this site are Cindy's. Please ask before reusing them.
