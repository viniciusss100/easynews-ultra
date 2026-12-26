# Easynews Ultra

An add-on for Stremio, Nuvio and AIOStreams that plays films and series from your own Easynews account. Written from scratch, without any dependencies.

[Deutsch weiter unten](#deutsch)

## What it does differently

| | Easynews++ 2.6.3 | Easynews Ultra |
|---|---|---|
| Results read per search | first 250 | 1000 per page, further pages while they bring matches |
| Titles with a colon ("Dune: Part Two") | Easynews sends an empty answer | colon is removed |
| Translated titles | only with a TMDB key, one language | Wikidata, no key, up to 8 titles in one search, including US, UK and original titles |
| Episode check | title only in strict mode | season and episode, also `1x02`, `S5 VOL2 E01`, absolute anime numbers |
| Unreadable file names | dropped | title is taken from the post subject |
| Searches | one after another | two at a time, which is the Easynews limit per account |
| Search cache | created anew for every request, so never used | shared, 6 hours, next episode is prepared |
| Files that Easynews lists but no longer has | shown, playback fails | checked and hidden. If one is started anyway, the next best file in the same language plays |
| Login in links | readable (Base64) | encrypted (AES-256-GCM) |

Measured on answers recorded from Easynews in December 2026. The rules of Easynews++ were rebuilt from its source for this.

| Title | Easynews++ shown | of these correct | Easynews Ultra |
|---|---|---|---|
| Breaking Bad S01E02 | 220 | 47 | 77 |
| The Matrix (1999) | 1 | 1 | 26 or more |
| Manitou's Shoe (Der Schuh des Manitu) | 0 | 0 | 23 |

## Run it

Docker, ready-made public image for PCs and ARM servers (`linux/amd64` and `linux/arm64`, published by GitHub Actions on every push to `main`; no login needed to pull):

```sh
docker run -d --name easynews-ultra --restart unless-stopped \
  -p 127.0.0.1:7000:7000 -v easynews-ultra:/data \
  ghcr.io/viniciusss100/easynews-ultra:latest
```

or built from source:

```sh
git clone https://github.com/viniciusss100/easynews-ultra.git
cd easynews-ultra
docker compose up -d --build
```

or with Node.js 20 or newer:

```sh
npm start
```

Then open `http://localhost:7000/configure`, enter your login and install the link.

Stremio needs HTTPS for every address other than `localhost`. Put a reverse proxy in front, for example Caddy:

```
easynews.example.org {
    reverse_proxy 127.0.0.1:7000
}
```

In AIOStreams, add the copied address as a custom add-on. Streams are marked as Easynews and cached, with audio-language flags, so language and cache filters recognise them. AIOStreams aborts add-ons after 7 seconds by default; if searches time out there, raise its timeout or lower `CHECK_MS`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `7000` | Port |
| `PUBLIC_URL` | from the request | Public address, if the proxy does not pass it on |
| `SECRET` | generated | Key for the links. Changing it makes all links invalid |
| `DATA_DIR` | `data` | Where the generated key is stored |
| `TRUST_PROXY` | `false` | Take the visitor's address from the proxy (last `X-Forwarded-For` entry) |
| `MAX_PAGES` | `3` | Most pages of 1000 results per search |
| `CACHE_ENTRIES` | `150` | Searches kept in memory |
| `CHECK_MS` | `2000` | How long to wait for the check whether files still exist. The rest is checked in the background, `0` turns it off |
| `PREFETCH` | `true` | Prepare the next episode |

## Good to know

- Your add-on link gives access to your Easynews account. Do not share it.
- Whoever runs a server can technically read the logins entered there. Host it yourself, or only use a server you trust.
- The video goes straight from Easynews to your player. The server only passes on the address.
- "Try a search" on the set-up page shows what was found, what was sorted out and why. Its report contains no login and helps with bug reports.

## Problems

- **"The add-on cannot save its key"**: the container may not write to `/data`, which happens with folders of your own (`-v /my/folder:/data`), for example on a NAS. Add `-e SECRET=a-long-random-text` and create the container again, or run `chown 1000:1000 /my/folder`. A named volume as in the command above needs neither.
- **"Could not reach Easynews"**: the reason is in brackets. `ENOTFOUND` and `EAI_AGAIN` mean that DNS does not work in the container, `timeout` that a firewall or VPN blocks the connection.
- Everything else: `docker logs easynews-ultra`.

## Known limits

- Easynews answers the first request even for files it no longer has. The add-on therefore asks several times, so opening a title can take up to 4 seconds longer the first time.
- If no working file exists in your language, playback still fails.
- Series with the same name are told apart by year, episode title and running time. A file whose name has none of these stays in the list.

What is new in each version: [CHANGELOG.md](CHANGELOG.md).

## Development

`npm test` runs without network access. `src/match.js` decides what matches, `src/streams.js` builds the searches, `src/easynews.js` talks to Easynews.

Not affiliated with Easynews or Stremio. MIT licence.

## Deutsch

Add-on für Stremio, Nuvio und AIOStreams, das Filme und Serien aus deinem eigenen Easynews-Account abspielt.

1. Den `docker run`-Befehl von oben ausführen, oder das Repository klonen und `npm start` mit Node.js ab Version 20 starten.
2. `http://localhost:7000/configure` öffnen. Die Seite ist auch auf Deutsch.
3. Zugang eingeben, Sprachen antippen, Link installieren.

Auf einem Server braucht Stremio HTTPS, siehe das Caddy-Beispiel oben. Den Link nicht weitergeben, er öffnet deinen Easynews-Account.

Meldet die Seite, dass der Schlüssel nicht gespeichert werden kann, darf der Container nicht in `/data` schreiben. Dann `-e SECRET=ein-langer-zufälliger-Text` ergänzen und den Container neu erstellen.
