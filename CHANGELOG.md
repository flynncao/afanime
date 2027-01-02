# Changelog

## Polling requests callback_query updates

`run(db.bot)` now passes `allowed_updates` that include `message`, `edited_message`, `channel_post`, `edited_channel_post`, and `callback_query`. Inline keyboard buttons need `callback_query`. Telegram keeps the previous `allowed_updates` list when `getUpdates` omits that parameter, so a restart used to leave button taps undelivered.

## Catch-up skips Bangumi-watched episodes and /subs links the next group message

「补看已更新」 now skips episodes the bound user has already marked watched on Bangumi (`ep_status`). Bangumi `ep_status` is the watched count for that season, so the first catch-up episode is the season start plus `ep_status`. If `ep_status` is 5 and episodes 1–8 are already pushed, catch-up sends only episodes 6–8 that are not already in the private delivery ledger. A sequel that starts at episode 13 with `ep_status` 5 sends from episode 18. Contiguous catch-up still stops before a missing public link. Catch-up also covers the same non-archived tracked titles shown in `/subs`, including earlier-season and completed titles that remain in Bangumi wish or doing.

When the group pushes an episode, the bot stores that Telegram message id on the episode. `/subs` and 「我的订阅」 then render 「下一集可看第 N 集」 as a link to that group message. Historical episodes without a stored message id fall back to the anime topic. If neither a supergroup id nor a topic is available, the line stays plain text. 「下一集未更新」 stays plain text.

## Subscription watch progress and Bangumi episode marks

`/subs` and 「我的订阅」 now keep every non-archived group-tracked title that is still in the user's Bangumi wish or doing list, including earlier seasons and titles whose group status is completed. Archived titles stay hidden. Each tracked title shows Bangumi watch progress from `ep_status`, a completed label when the group has finished airing it, and whether the next episode is already available with a public video link. When that next episode is available, the list adds a button that sends the private episode card.

Private episode messages from daily delivery, 「补看已更新」, and the next-episode button, plus group episode pushes, include 「✅ 标记第 N 集看过」. Tapping it marks that episode watched on the clicker's Bangumi account. A private chat then changes the button to 「✅ 已标记看过」. A group message keeps the original button so other members can mark the same episode. An unbound user is asked to bind in private chat. A token without write permission is asked to `/bind` again. `/bind` now asks for both read and write collection permissions. Existing read-only tokens still work for `/subs` and pushes.

## Search result buttons start on the first row

Private search results now put the first title button on the first keyboard row.

## Private chat can search Bangumi anime

A private `/search 关键词` looks up public Bangumi anime, skips NSFW titles, and shows up to five results as buttons with the title and year. Choosing a result opens a card with the Chinese title, air date, Bangumi rating when present, synopsis, Bangumi link, and whether the group currently tracks that title. A Chinese synopsis that is followed by `[简介原文]` keeps only the Chinese part. 「搜索番剧」 on the private menu asks for the name, and `/exit` cancels. Group `/search` asks the user to continue in private chat. Binding and feedback still work after leaving search.

## Previous-season private delivery after a season change

Daily private delivery now also sends successful group pushes of tracked titles from the immediately previous season when the bound user marked them wish or doing. Archived titles are skipped. A title that this push just completed still delivers the final episode. Titles older than the immediately previous season are not included.

「我的订阅」 and `/subs` show a separate section for those previous-season tracked titles that are still unaired or airing, and only when at least one such title exists. Untracked previous-season titles are not listed, and they do not get 「请求追更」 buttons. 「补看已更新」 includes the same previous-season titles, using the existing contiguous catch-up rules and delivery ledger. Current-season matching, group pushes, and request eligibility are unchanged.

## User command menu hides unused and admin-only commands

The default Telegram command menu now lists `/start`, `/about`, `/schedule`, `/bind`, `/subs`, `/unbind`, and `/feedback`. `/help`, `/settings`, `/menu`, and `/relation` are gone. Admin commands stay available to admins through chat and group-member command scopes, and they no longer appear for ordinary users.

## Weekly schedule is easier to read

`/schedule` and the automatic schedule message now list only titles that are still airing. Suspended titles are omitted. Each weekday heading is bold, for example `🎬 周一`, and a blank line separates the days. Titles on the same day are ordered by the displayed `HH:mm` from `date_end`. The message uses HTML parse mode, and titles are escaped for HTML, so the headings render as bold in Telegram and the copied plain text keeps the day breaks and time order. The schedule data source and normal episode pushes are unchanged.

## Request tracking for untracked current-season titles

「我的订阅」 and `/subs` now show 「请求追更」 for each current-season wish or doing title that the group is not tracking. A bound user who asks for one of those titles gets a confirmation that the request was recorded. The same user and the same title are stored only once. If the title is already tracked, the bot asks the user to wait for the push or use 「补看已更新」, and it does not record a request. An unbound user is asked to bind Bangumi first.

When that title later gets a successful group push, each bound requester receives that episode in private chat in the existing private episode format. An episode already delivered privately to that user is not sent again. Bound users who did not request the title still receive the existing daily private push only when their current-season wish or doing collection includes a tracked title. Group topic pushes and contiguous-episode planning are unchanged.

## Private catch-up for already pushed episodes

After a successful Bangumi bind, and on 「我的订阅」 / `/subs`, the subscription list now includes 「补看已更新」. A bound user who asks for it receives, in that private chat, the contiguous episodes already pushed in the group for current-season titles marked wish or doing that afanime tracks. Each message uses the existing private episode format: linked title, original-video link, comment link, and preview. Episodes already privately delivered to that user are not sent again. A missing public link in the middle stops that title before the gap. An unbound user is asked to bind first. Bind itself does not send catch-up messages. Group topic pushes and the daily private delivery of newly pushed episodes are unchanged.

## Day 8 — 2026-12-25

### Private episode titles link to Bangumi, and `/start` names the video link

A private episode message used to show the anime title as bold plain text. The title is now an HTML link to `https://bgm.tv/subject/<id>`, and the episode number stays visible next to it. Titles are escaped for HTML. An empty title does not become an empty link; the line keeps the episode number. The 原视频 and 评论区 links stay, and the original-video preview still sits above the text.

Private `/start` and private greetings used to say the bot would send the original video itself to this chat. They now say the bot sends the original-video link. Binding, the three menu buttons, who receives a private push, the delivery ledger, group topic text, the subscription list, `/feedback`, contiguous planning, and `status=2` rows are unchanged.

## Day 7 — 2026-12-24

### Private subscription list uses tappable Bangumi titles

「我的订阅」, `/subs`, and the reply after a successful `/bind` used to list each title as plain text with a bare Bangumi id, and the section headers said 「afanime 已追踪」 and 「尚未追踪」. Each title is now an HTML link to `https://bgm.tv/subject/<id>`, the numeric id is no longer shown, and the headers say 群里正在追更 and 群里还没有开始追更. Titles and the Bangumi username are escaped for HTML. Each title is marked 想看 or 在看. The redundant 「用 /subs 再看一次。」 line is gone; the reply points to 「我的订阅」 and 「解除绑定」.

Matching still uses the same current-season wish and doing split. Bind, token deletion, the three menu buttons, private `/start`, private episode delivery, `/feedback`, group commands, and group pushes are unchanged.

## Day 6 — 2026-12-23

### Private `/feedback` stores daily text files

A private `/feedback 测试` writes that text immediately. Bare `/feedback` asks for the next private text message and stores that. Each record appends time, Telegram user ID, display name, username when present, and the text to `FEEDBACK_DIR/YYYY-MM-DD.txt`. Production defaults `FEEDBACK_DIR` to `/data/feedback`. Feedback is not stored in MongoDB.

A Bangumi token pasted during `/bind` is not written to a feedback file. Group `/feedback` and ordinary private text are not stored. Private `/start`, greetings, and the reply keyboard `绑定` / `我的订阅` / `解除绑定` still work.

### Private episode delivery stays text with preview

Sending the video file itself was investigated and is not possible for this bot. `copyMessage` and `forwardMessage` need channel membership. Bots join channels only as admins. NEP and ANi episodes are hundreds of MB, above the 20 MB download and 50 MB upload limits. Private delivery stays the HTML text with the original-video preview above the text.

## Day 5 — 2026-12-22

### Private chat explains Bangumi bind and keeps a three-button menu

A private `/start` used to reply with a random `你好！` / `こんにちは！` / `Hello!` and never mentioned Bangumi bind. Private `/start` now explains that binding sends original videos to this chat, and it attaches a persistent reply keyboard with `绑定`, `我的订阅`, and `解除绑定`. A plain private greeting such as `hi`, `你好`, or `hello` uses the same reply. Those three buttons run the same handlers as `/bind`, `/subs`, and `/unbind`. A pasted token is still deleted and never logged.

`/bind` and `绑定` now give step-by-step instructions. The message has one inline button, `创建 Access Token`, linking to `https://next.bgm.tv/demo/access-token`, and it says to tick only 「获取用户收藏」 (`read:collection`).

Group `/start` still uses the random greeting. Group chats do not get the reply keyboard. Group commands, episode matching, contiguous planning, `status=2` rows, and the private episode preview format are unchanged.

## Day 4 — 2026-12-20

### Private pushes keep public NEP and ANi links

Search still reads `cid=0`, then planning keeps only public NEP (`-1001216816802`, `https://t.me/AnimeNep/...`) and ANi (`-1001308315775`, `https://t.me/channel_ani/...`) hits. NC-Raws, unknown channels, and `t.me/c/...` private links are dropped, so a newer private file no longer beats an older public one. Group topic messages stay `原视频` / `评论区`. Private subscriber messages now name the tracked `name_cn` and episode, with the original-video preview above the HTML text.

## Day 3 — 2026-12-19

### Private Bangumi bind lists this season

In a private chat, `/bind` accepts a Bangumi personal access token from `https://next.bgm.tv/demo/access-token`. The bot checks `GET /v0/me`, then reads that user's anime wish and doing collections, including private ones. It replies with the current-season titles afanime already tracks, and names the current-season wish or doing titles that are not tracked yet. `/subs` shows the same list again. `/unbind` deletes the stored token, and `/subs` then asks the user to bind.

The token is stored on a `BangumiBinding` row keyed by Telegram user id, with the private chat id, Bangumi user id, and username kept for a later delivery change. The token field is `select: false`. Replies, logs, and error text never include it. The bot deletes the token message in private chat. An invalid or expired token is rejected and not stored. `/bind`, `/subs`, and `/unbind` refuse group chats. A token pasted in a group is not stored.

Group episode push, matching, contiguous planning, and `status=2` rows are unchanged. Daily private delivery is not in this change.

### Failed admin notices stay in the log

A push or fetch failure still tries to tell the admin group. `sendServerMessageAsync` started that Telegram send and dropped the promise unless the caller asked for it. A rejected notice then became an unhandled rejection and the process exited with code 1. The discarded send is now caught and written to the log. The process stays up.

The weekly meta job still walks every airing row. If one row fails and the error notice also fails to send, that send is logged and the next anime still runs. `status=2` rows stay skipped. Planning still stops at the first missing episode. `current_episode` still moves only after Telegram accepts the episode send.

Call-stack reporting and a weekly stall check are left out.

### Topic lookups and the push notice read the database

PR #98 made the next episode send use the `threadID` stored for that anime. The `「…」推送中！` notice still took the title from the map loaded at startup, and `/info` and `/meta` still found the anime by looking up that map with the current topic id. Those reads now use the database row. A topic id changed after startup is enough for `/info` and `/meta` in the new topic. The notice title is the stored `name_cn`. Matching, contiguous episode order, and completed titles are unchanged.

### `/create` cancels on a first `/exit` query

After the Bangumi id and topic id, `/create` asks for the RealSearch query. Typing `/exit` there used to continue, and the new row was saved with query `/exit`. That first query now uses the same collector as the dashboard query and match prompts. `/exit` cancels. A slash command other than `/exit` is refused. A normal query still saves.

### Incomplete RealSearch pages do not jump `current_episode`

Discovery already reads up to 6 pages of 24 hits and stops at a short page. Planning still stops at the first missing episode, and `current_episode` moves only after Telegram accepts a send. A later page that only has episode 13, with episode 1 missing, leaves `current_episode` at 0.

### Alias matches keep the match string constraints

A stored Bangumi alias used to count as a full replacement for the match string. For `我的可爱对黑岩目高不管用`, the alias `Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai` matched an NC-Raws episode 07 file that the match string `heibaiSub  Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai  | WebRip | AVC-8bit 1080P AAC | CHT&JPN` excluded. The topic then received that file.

An alias can still match a file by title. The subgroup, source, and language pieces of the match string still have to be present. `黑暗召唤师在地下恋爱中` still matches `與暗黑召喚師秘密戀愛中`. `愚者之夜` still does not match `沦落者之夜`. Episode pushes still stop at the first missing episode. Completed titles stay completed.

### Title match ignores punctuation

A match pattern without punctuation, such as `莉可麗絲 友誼是時間的竊賊`, did not match a filename that still contained a colon, such as `莉可麗絲：友誼是時間的竊賊`. Title comparison now drops punctuation and symbols on both sides, so that pattern matches, and the same pattern still matches when it keeps the colon. `与游戏中心的少女异文化交流的故事 - S01E02` still matches and reads episode 2. `遊樂場少女的異文化交流 (EP 01)` still matches and reads episode 1. `愚者之夜` still does not match `沦落者之夜`. A missing episode still ends the plan. Completed titles stay completed.

### Slash commands are not stored as menu values

While the bot is waiting for a query string or a match string, a message that starts with `/` is no longer written to the database. `/dashboard` used to replace the stored value and the bot replied `更新成功`. That input is now refused. The bot says it was not accepted and asks for another value, or `/exit`. `/exit` still cancels. A normal value such as `孤独摇滚` still saves.

### Dependency security patches

`moment` is 2.31.0, `axios` is 1.22.0, and `mongoose` is 8.24.15. The direct `mongodb` driver is 6.22.0. Mongoose 8 still depends on `mongodb@~6.20.0`, so a pnpm override also pins that driver copy to 6.22.0. The existing picomatch overrides stay in the lockfile, and `pnpm install --frozen-lockfile` succeeds.

MongoDB Node driver 7 is not used. Nothing in this repo imports `mongodb` directly, mongoose 8 does not move onto the 7.x driver, and mongoose 9 is a major bump. Driver 6.22.0 patches the `timeoutMS` pool bug. The SRV redirect and OIDC token advisories have no 6.x release. This app connects with `mongodb://` and does not set `timeoutMS` or OIDC callbacks.

### Stored sequels keep the Bangumi start

A row saved before sequel offsets were stored still had `eps: 1` and empty aliases. Planning `药屋少女的呢喃 第三季` from that row returned episodes 1-12, the previous season. Before planning or pushing, an airing row now takes `eps` and aliases from Bangumi. If the title is a sequel and Bangumi has no episode `sort`, the push is refused. It does not fall back to episode 1. Completed rows stay untouched.

`药屋少女的呢喃 第三季` then plans 49-52 and stops before missing 53. `冰之城墙 第二季` plans 15-26. `黑暗召唤师在地下恋爱中` can match later alias filenames through episode 11. `愚者之夜` still matches nothing, including `沦落者之夜`.

### Catch-up for shows already in the library

Seasonal provision still skips a show that is already stored, and it still creates no second topic. An airing skipped show whose `current_episode` is 0 is backfilled on the same ordered discovery and send path. A show already past episode 0 is left alone. Completed titles such as 无职, 黄泉, 主播, and 尖帽子 are not reopened. The catch-up list is the current season heat chart, not the whole library. A dry run does not backfill.

### Episode pushes use the database thread

The anime-to-topic map is loaded at startup and `ensure` does not replace a threadID that is already in memory. After a manual edit, a database import, or a recreated topic, the next push still used the old thread and Telegram returned `message thread not found`. Discovery already reads `threadID` from the database for that anime. The send path now posts to that planned thread. An unchanged threadID still goes to the same topic. Matching, contiguous episode order, and completed titles are unchanged.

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
