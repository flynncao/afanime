# Changelog

## Day 1 — 2026-12-17

### Seasonal auto-provision

The manual “create a forum topic, `/getid`, `/create`, type `bangumi_id,thread_id`, send `1`” loop is no longer required for the current season’s popular shows.

- Bangumi `POST /v0/search/subjects` with `sort=heat` supplies the current season (Shanghai calendar quarter). The default list is the top 10.
- `/season` creates one forum topic per new show and saves it with `query` and `name_phantom` set to the Bangumi Chinese name. Those fields are never subtitle-group strings such as `ANi | … | 1080P`.
- `/season dry` (and `/season dry 10`) only lists what would be added and what is already tracked. It does not call `createForumTopic` and it does not write MongoDB.
- A show already in the library is skipped, including `status=2` completed shows. Nothing is reopened or duplicated.
- New rows start at `current_episode` 0 and `eps` 1, with episode `pushed` left false, so the daily push still stops at the first missing episode.
- If `createForumTopic` fails (for example the bot cannot manage topics), that show is reported and not saved.
- The same job runs without the bot polling loop: `node dist/provision-cli.js --dry-run` or `node dist/provision-cli.js --limit=10`. The running bot picks up a CLI-added topic on its next daily pass, or immediately when `/season` is used in-process.

### Dashboard anime buttons

Pressing an anime on `/dashboard` did nothing: no submenu and no log line. `@grammyjs/menu` rebuilds a dynamic keyboard on every click and drops the handler when the label or the row count no longer matches the message. Adding `学生会也有洞！`, or any later change to the list, made the button stale. The menu treated that as “outdated” and did not run the handler.

Anime buttons now carry the Bangumi id. A stale keyboard still opens that show’s action menu. The keyboard no longer contains an empty row between the show list and the other actions.

### Unchanged

- Episode pushes still stop at the first missing episode.
- Completed anime stay completed.
