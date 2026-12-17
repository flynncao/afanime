import { Menu } from '@grammyjs/menu'
import { STATUS } from '#root/types/index.js'

const statusLabelArr = ['🟡', '🟢', '✅', '⭕']

export const DASHBOARD_MENU_ID = 'anime-dashboard'

export interface DashboardAnime {
  id: number
  name_cn: string
  current_episode: number
  eps: number
  total_episodes: number
  status: number
}

export interface DashboardMenuDeps {
  readAnimes: () => Promise<DashboardAnime[]>
  visibility: () => number
  setVisibility: (value: number) => void
  actionMarkup: () => unknown
  onDaily: (ctx: any) => void
  onWeekly: (ctx: any) => void
  onOpen?: (id: number) => void
  log?: (message: string) => void
}

export function animeDashboardLabel(item: DashboardAnime): string {
  const current = item.current_episode < item.eps ? '~' : String(item.current_episode)
  const total = item.total_episodes + item.eps - 1
  return `${item.name_cn}  (${current}/${total}) ${statusLabelArr[item.status] ?? ''}`
}

export function visibleDashboardAnimes(animes: DashboardAnime[], visibility: number): DashboardAnime[] {
  if (visibility === 0)
    return animes
  return animes.filter(item => item.status === STATUS.AIRED)
}

// Callback data is `anime-dashboard/<row>/<col>/<bangumi id>/h<hash>`.
// The hash is only a staleness check. The id is the show the user pressed.
export function animeIdFromDashboardCallback(data: string | undefined): number | null {
  if (!data)
    return null
  const parts = data.split('/')
  if (parts[0] !== DASHBOARD_MENU_ID)
    return null
  const id = Number(parts[3])
  if (!Number.isInteger(id) || id <= 0)
    return null
  return id
}

export function createAnimeDashboardMenu(deps: DashboardMenuDeps) {
  // grammy skips a dynamic button, with no log, when the label or the row
  // count changed after the message was sent. A newly added show does that.
  // The bangumi id in the callback data still names the show, so open it.
  let menu: Menu<any>
  const open = async (ctx: any) => {
    const id = animeIdFromDashboardCallback(ctx.callbackQuery?.data)
    if (!id) {
      await ctx.answerCallbackQuery({ text: '菜单已更新，请再点一次' })
      await ctx.editMessageReplyMarkup({ reply_markup: menu })
      return
    }
    const rows = await deps.readAnimes()
    const item = rows.find(row => row.id === id)
    const name = item?.name_cn ?? String(id)
    const episode = item?.current_episode ?? 0
    deps.onOpen?.(id)
    deps.log?.(`dashboard open ${id} ${name}`)
    await ctx.answerCallbackQuery()
    await ctx.reply(`${name} :第${episode}集已推送`, { reply_markup: deps.actionMarkup() })
  }

  menu = new Menu(DASHBOARD_MENU_ID, {
    autoAnswer: false,
    onMenuOutdated: open,
  }).dynamic(async (_ctx, range) => {
    const rows = visibleDashboardAnimes(await deps.readAnimes(), deps.visibility())
    for (const item of rows)
      range.text({ text: animeDashboardLabel(item), payload: String(item.id) }, open).row()
  }).text(
    () => `🔄当前显示${deps.visibility() === 0 ? '全部' : '追番中'}动画信息`,
    async (ctx) => {
      deps.setVisibility(deps.visibility() === 0 ? 1 : 0)
      await ctx.answerCallbackQuery({ text: '切换成功' })
      await ctx.menu.update({ immediate: true })
    },
  ).row().text(
    () => '🔆执行日常番剧放送任务',
    async (ctx) => {
      await ctx.answerCallbackQuery({ text: '执行成功' })
      deps.onDaily(ctx)
    },
  ).text(
    () => '📥执行周常元信息拉取任务',
    async (ctx) => {
      await ctx.answerCallbackQuery({ text: '执行成功' })
      deps.onWeekly(ctx)
    },
  ).row().text('取消', ctx => ctx.deleteMessage())

  return menu
}
