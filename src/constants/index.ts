import type { Command } from '#root/types/index.js'
import { config } from '#root/config/index.js'

export const TIMER_INTERVAL_IN_SECONDS = 60 * 60 * 24

export const commandList: Command[] = [
  { command: 'start', description: '欢迎信息.' },
  { command: 'help', description: '显示所有命令' },
  { command: 'settings', description: '打开机器人设置' },
  { command: 'about', description: `关于${config.botName ? config.botName : '这个机器人'}` },
  { command: 'create', description: '创建一个新的动画, 使用/getid命令可以获取当前频道的id' },
  { command: 'season', description: '接入本季 Bangumi 热度前排。/season dry 只预览' },
  { command: 'dashboard', description: '显示数据库中所有动画的统计信息(推荐私聊！）' },
  { command: 'info', description: '显示当前动画的元信息' },
  { command: 'menu', description: '显示当前频道绑定动画的菜单' },
  { command: 'getid', description: '获取当前频道ID，请先打开群组的频道并且创建频道！' },
  { command: 'schedule', description: '显示本周动画放送时间表' },
  { command: 'cron', description: '通过cron表达式设定定时任务的频率' },
  { command: 'bind', description: '私聊绑定 Bangumi Access Token，并列出本季订阅' },
  { command: 'subs', description: '私聊查看本季 Bangumi 订阅' },
  { command: 'unbind', description: '解除 Bangumi 绑定并删除保存的令牌' },
  { command: 'feedback', description: '私聊发送反馈' },
]

export const welcomeMessages: string[] = [
  '你好！',
  'こんにちは！',
  'Hello! ',
]
