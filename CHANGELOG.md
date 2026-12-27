# Changelog

## 1.4.6

- **Brazilian titles are searched too.** Wikidata sometimes labels the Brazilian title `pt-br` instead of `pt`; those titles were not fetched at all. They now count as Portuguese when Português is selected, without searching the same title twice when both labels exist.

## 1.4.5

- **Portuguese dubbed audio is recognised from the release name** when Easynews does not label the audio tracks, using the BackupAio patterns: `DUBLADO`, `AUDIO PT-BR`, language-code lists with PT (`pt-BR.ENG`, `EN+PT`), Brazilian groups after `DUAL-`/`MULTI-` (`DUAL-BiOMA`) and `{Tags:...;A=...}` blocks. A loose `PT-BR` marker, bare Dual/Multi or a Brazilian group alone does not count, and `NAO/SEM DUBLADO`, `[LEG]` and `PT-BR.Legendado` stay subtitle-only, without the 🇧🇷 flag. Labelled audio tracks still win over the name. Declared Portuguese subtitles now also show as 💬 PT when no subtitle track is labelled.

## 1.4.4

- **AIOStreams recognises the streams** (upstream [#2](https://github.com/consti75/easynews-ultra/issues/2), [#3](https://github.com/consti75/easynews-ultra/issues/3), [#4](https://github.com/consti75/easynews-ultra/issues/4), [#5](https://github.com/consti75/easynews-ultra/issues/5), thanks to Don-Zee). Streams are marked as Easynews and cached, so "Exclude uncached" no longer removes them all; audio languages carry a country flag (subtitle languages do not, so they are not mistaken for audio); the folder name carries the real resolution and, when the running time fits, the film's year.
- `CHECK_MS` now defaults to `2000`, because AIOStreams aborts add-ons after 7 seconds by default.
- This fork publishes a ready-made multi-arch Docker image (`linux/amd64` and `linux/arm64`) at `ghcr.io/viniciusss100/easynews-ultra:latest` on every push to `main`.

## 1.4.3

- **Fixed: series with the same name were mixed up** ([#1](https://github.com/consti75/easynews-ultra/issues/1), thanks to Don-Zee). "Merlin" from 1998 showed the episodes of the BBC series from 2008. The add-on now looks up other series with the same name and compares the year, the title of the episode and the running time.
- **Fixed: miniseries** posted as "Merlin.Episode.1.1998" or "Part 1" are now found.
- A series that ran for only one year is no longer treated as still running.

## 1.4.2

- **Fixed: misleading message on the set-up page.** If the add-on cannot save its key in the data folder, the page now says so and how to solve it. Before, it said that Easynews did not answer.
- If Easynews cannot be reached, the reason is shown (for example `ENOTFOUND` or `timeout`).
- The login check is repeated once if it fails for a technical reason.
- New section "Problems" in the README.

## 1.4.1

- First public version.
