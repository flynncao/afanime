# Changelog

## Day 2 — 2026-12-18

### Sequel numbers and alternate titles

A sequel whose Bangumi `sort` starts at 49 or 15 planned nothing. Every new row was stored at `eps: 1`, and the planner asked for episode 1 while NEP uses those absolute numbers. New rows take `eps` from the first episode `sort`. Rows that already have `eps: 1` stay on that scale. When `current_episode` is still 0, the next file is `eps`, not 1. A filename that still says `第二季` or `第三季` may use 01, 02, 03 as this season's own count. `冰之城墙 - 01` is not treated as season 2 episode 1.

Title checks drop a trailing season suffix, so `冰之城墙 - 15` matches `冰之城墙 第二季`. Bangumi infobox `别名` is stored, and any one alias can match, so `與暗黑召喚師秘密戀愛中` matches `黑暗召唤师在地下恋爱中`. A different title still has to contain the name: `沦落者之夜` does not match `愚者之夜`. A missing episode still ends the plan.

### Seasonal cron and backfill

`provisionSeasonalTop` runs at 07:30 Asia/Shanghai, before the 08:00 episode update. A database that already has cron rows still receives the new job. Schedules already saved are left as they are. After a real provision, each newly added show is backfilled on the same ordered discovery and send path. A dry run does not backfill. One show failing does not stop the others.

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
