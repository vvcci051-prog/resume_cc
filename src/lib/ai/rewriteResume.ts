import OpenAI from 'openai'
import type { JDAnalysis, RewriteResult, ProjectNote } from '@/types'

const client = new OpenAI({
  apiKey: process.env.KIMI_API_KEY,
  baseURL: process.env.KIMI_BASE_URL ?? 'https://api.moonshot.cn/v1',
})
const MODEL = process.env.KIMI_MODEL ?? 'kimi-k2-0711-preview'

// ─────────────────────────────────────────────────────────────────
// 正则提取锁定字段
// ─────────────────────────────────────────────────────────────────
interface LockedFields {
  name: string
  phone: string
  email: string
  location: string
}

function extractLocked(text: string): LockedFields {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)

  let name = ''
  for (const line of lines.slice(0, 5)) {
    if (/^[\u4e00-\u9fa5]{2,4}$/.test(line)) { name = line; break }
    const m = line.match(/^([\u4e00-\u9fa5]{2,4})[\s　｜|（(]/)
    if (m) { name = m[1]; break }
  }
  if (!name) name = lines[0] ?? ''

  const phone = text.match(/1[3-9]\d{9}/)?.[0] ?? ''
  const email = text.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i)?.[0] ?? ''
  const location = text.match(/([\u4e00-\u9fa5]{2,4}(?:市|省|区))/)?.[1] ?? ''

  console.log('[锁定字段] 姓名:', name, '| 手机:', phone, '| 邮箱:', email)
  return { name, phone, email, location }
}

// ─────────────────────────────────────────────────────────────────
// 后校验：确保锁定字段出现在输出中
// ─────────────────────────────────────────────────────────────────
function postValidate(markdown: string, locked: LockedFields, originalText: string): string {
  let result = markdown

  // 1. 修正姓名：替换第一个 # 标题行
  if (locked.name) {
    result = result.replace(/^#\s+.+/m, `# ${locked.name}`)
    // 如果没有 # 标题，在最前面插入
    if (!/^#\s+/m.test(result)) {
      result = `# ${locked.name}\n\n` + result
    }
  }

  // 2. 确保联系方式出现
  const contactParts: string[] = []
  if (locked.phone && !result.includes(locked.phone)) contactParts.push(locked.phone)
  if (locked.email && !result.includes(locked.email)) contactParts.push(locked.email)
  if (locked.location && !result.includes(locked.location)) contactParts.push(locked.location)

  if (contactParts.length > 0) {
    // 在姓名行后插入联系方式
    result = result.replace(/^(#\s+.+)$/m, `$1\n${contactParts.join('  |  ')}`)
  }

  // 3. 确保原文中的学校名称出现在输出中
  const schoolMatches = originalText.matchAll(/[\u4e00-\u9fa5]{2,10}(?:大学|学院|大专|职业学校|技术学院)/g)
  const schools = [...new Set([...schoolMatches].map(m => m[0]))]
  const missingSchools = schools.filter(s => !result.includes(s))
  if (missingSchools.length > 0) {
    console.log('[后校验] 补全学校:', missingSchools)
    if (!result.includes('## 教育经历')) {
      result += `\n\n## 教育经历\n`
    }
    missingSchools.forEach(s => {
      if (!result.includes(s)) {
        result = result.replace('## 教育经历', `## 教育经历\n### ${s}`)
      }
    })
  }

  return result
}

// ─────────────────────────────────────────────────────────────────
// 单 Agent：直接输出完整改写后的 Markdown 简历
// ─────────────────────────────────────────────────────────────────
async function agentRewriteFull(
  resumeText: string,
  jdAnalysis: JDAnalysis
): Promise<string> {
  const res = await client.chat.completions.create({
    model: MODEL,
    max_tokens: 6000,
    temperature: 0.4,
    messages: [
      {
        role: 'system',
        content: `你是资深简历定制顾问，服务于求职者。任务：基于目标 JD 改写用户原始简历，输出一份完整的、可直接投递的 Markdown 简历。

━━━ 核心原则 ━━━
1. 真实性第一：只能基于原简历出现过的事实改写，禁止虚构任何经历、公司、项目、技术栈、数字或成就。原文没写过的东西，一个字都不能加。
2. 相关性优先：与目标 JD 强相关的经历详写、前置；弱相关的简写；完全无关的可省略 bullet 但保留经历框架。
3. 证据化表达：每条 bullet 必须有具体动作或成果，避免"负责"、"参与"、"协助"这类空话。

━━━ 禁止修改（逐字保留原文） ━━━
- 姓名、电话、邮箱、所在地
- 工作经历：公司名称、职位名称、起止日期
- 项目经历：项目名称、起止日期
- 教育经历：学校名称、学位、专业、起止日期
一个字符都不能动。如果原文这些信息缺失，就留空，禁止编造。

━━━ 允许改写 ━━━

【自我介绍 Summary】3-5 行，结构：
  · 第一行：X 年 [岗位方向] 经验 + 最核心的 1-2 个技术栈/领域（对齐 JD）
  · 第二行：最具代表性的 1-2 项业务/项目成就（带数字）
  · 第三行：与目标岗位匹配的核心能力或优势
不要写"本人"、"我是"、"具有良好的沟通能力"这类废话。

【工作经历 bullets】每段经历 3-6 条 bullet，遵循 STAR 精简法：
  · 动词开头（主导 / 设计 / 搭建 / 优化 / 重构 / 推动 / 落地 / 交付 / 迭代 / 定位 / 降低 / 提升）
  · 格式：[动作] + [对象/范围] + [方法/技术] + [量化结果]
  · 每条必须尽量量化：百分比、金额、用户数、QPS、耗时、代码行数、团队规模等。原文有数字就保留；原文没数字就描述规模或影响，禁止编造数字。
  · 80-120 字/条，避免两条 bullet 表达同一件事
  · 前 1-2 条 bullet 承载 JD 最核心的匹配点

【项目经历】每个项目：
  · 一行项目简介（是什么、解决什么问题、你的角色）
  · 2-4 条 bullet：技术栈、核心难点、你的贡献、业务/技术收益
  · 优先呈现与 JD 技术栈重合的项目

【技能列表】按 JD 优先级重新排序，JD 核心技能放最前面；原文没有的技能绝对不能加进来。可以适当分组（如 "后端 / 前端 / 数据库 / 工程化"）。

━━━ 关键词融入 ━━━
自然地把 JD 的核心关键词织入自我介绍和 bullet，但必须基于原文事实。不能为了塞关键词而虚构。用户原文里没出现过的技术栈，一个都不要写。

━━━ 输出格式（严格遵守） ━━━
# 姓名
电话 | 邮箱 | 所在地

## 自我介绍
（3-5 行段落，不要用 bullet）

## 工作经历
### 公司名称 · 职位名称
起止日期
- bullet 1
- bullet 2
- bullet 3

### 公司名称 · 职位名称
起止日期
- ...

## 项目经历
### 项目名称
起止日期
项目简介：一行说明
- bullet 1
- bullet 2

## 教育经历
### 学校名称
学历 · 专业 · 起止日期

## 技能
- 类别 1：技能 a、技能 b、技能 c
- 类别 2：...

━━━ 硬性要求 ━━━
- 所有在原简历中出现的模块都必须输出，不得省略任何一段工作/项目/教育经历
- 原简历有几段工作经历，输出就有几段；顺序按时间倒序
- 直接输出 Markdown，不要任何解释、前言、后记、代码块包裹
- 如果原文是扫描 OCR 的乱码片段，尽量识别真实内容后改写，无法识别的部分忽略而非猜测`,
      },
      {
        role: 'user',
        content: `【目标 JD 信息】
目标岗位：${jdAnalysis.jobTitle}${jdAnalysis.company ? `（${jdAnalysis.company}）` : ''}
JD 核心技能要求（按重要性）：${jdAnalysis.coreSkills.slice(0, 12).join('、')}
JD 主要职责：${jdAnalysis.responsibilities.slice(0, 5).join('；').slice(0, 400)}
JD 关键词：${jdAnalysis.keywords.slice(0, 18).join('、')}

【用户原始简历（唯一事实来源）】
${resumeText.slice(0, 8000)}

请严格按系统提示的原则和格式，输出完整的改写后 Markdown 简历。记住：只能基于上面原始简历的事实改写，禁止虚构。每条 bullet 都要以动词开头并尽量量化。`,
      },
    ],
  })

  return res.choices[0]?.message?.content ?? ''
}

// ─────────────────────────────────────────────────────────────────
// 面试准备材料生成：针对每个项目经历生成数据点和话术
// ─────────────────────────────────────────────────────────────────
async function generateProjectNotes(
  resumeText: string,
  jdAnalysis: JDAnalysis
): Promise<ProjectNote[]> {
  const res = await client.chat.completions.create({
    model: MODEL,
    max_tokens: 6000,
    temperature: 0.3,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `你是面试辅导专家。基于用户简历中的每一段项目/工作经历，生成面试准备材料，帮助求职者在面试中流畅、有深度地讲述自己的经历。

━━━ 核心原则 ━━━
- 所有内容必须基于简历原文事实，可以帮用户梳理和深挖，但不能虚构
- 数据点要具体：从简历中提取或合理推导的数字、规模、影响
- 话术要口语化：这是给用户面试时说的，不是书面语
- 对齐目标 JD：重点准备与 JD 相关的项目亮点

━━━ 输出 JSON 格式 ━━━
{
  "projects": [
    {
      "projectName": "项目或工作经历名称",
      "oneLiner": "一句话介绍这个项目（30字内，电梯演讲用）",
      "keyMetrics": [
        "具体数据点1：如用户量、QPS、成本节省比例等",
        "具体数据点2：如团队规模、迭代周期、上线时长等",
        "具体数据点3"
      ],
      "talkingPoints": [
        "面试时可以重点讲的亮点1：技术选型理由 / 架构设计思路",
        "面试时可以重点讲的亮点2：遇到的核心难点及解决方案",
        "面试时可以重点讲的亮点3：带来的业务价值或技术提升"
      ],
      "starAnswer": "完整的 STAR 回答示例（Situation-Task-Action-Result），200-300字，口语化，面试时可以直接说",
      "potentialQuestions": [
        "面试官可能追问的问题1",
        "面试官可能追问的问题2",
        "面试官可能追问的问题3"
      ]
    }
  ]
}

要求：
- 每段工作经历或项目经历都要生成一条
- keyMetrics 3-5 条，从简历提取真实数据，没有明确数字的写规模描述
- talkingPoints 2-4 条，聚焦技术深度和业务价值
- starAnswer 必须口语化，像是真人在面试中回答问题
- potentialQuestions 2-4 条，预判面试官会深挖的方向
- 直接输出 JSON，不要代码块包裹`,
      },
      {
        role: 'user',
        content: `【目标岗位】
${jdAnalysis.jobTitle}${jdAnalysis.company ? `（${jdAnalysis.company}）` : ''}
核心技能：${jdAnalysis.coreSkills.slice(0, 10).join('、')}
关键词：${jdAnalysis.keywords.slice(0, 15).join('、')}

【用户简历原文】
${resumeText.slice(0, 8000)}

请为简历中的每一段项目经历和工作经历生成面试准备材料。`,
      },
    ],
  })

  const content = res.choices[0]?.message?.content ?? '{}'
  try {
    const parsed = JSON.parse(content)
    const projects: ProjectNote[] = (parsed.projects ?? []).map((p: Record<string, unknown>) => ({
      projectName: String(p.projectName ?? ''),
      oneLiner: String(p.oneLiner ?? ''),
      keyMetrics: Array.isArray(p.keyMetrics) ? p.keyMetrics.map(String) : [],
      talkingPoints: Array.isArray(p.talkingPoints) ? p.talkingPoints.map(String) : [],
      starAnswer: String(p.starAnswer ?? ''),
      potentialQuestions: Array.isArray(p.potentialQuestions) ? p.potentialQuestions.map(String) : [],
    }))
    return projects
  } catch {
    console.error('[面试材料] JSON 解析失败:', content.slice(0, 200))
    return []
  }
}

// ─────────────────────────────────────────────────────────────────
// 主入口
// ─────────────────────────────────────────────────────────────────
export async function rewriteResume(
  resumeText: string,
  jdAnalysis: JDAnalysis
): Promise<RewriteResult> {
  // 正则提取锁定字段（同步，无 AI 调用）
  const locked = extractLocked(resumeText)

  // 并行：改写简历 + 生成面试准备材料
  const [rawMarkdown, projectNotes] = await Promise.all([
    agentRewriteFull(resumeText, jdAnalysis),
    generateProjectNotes(resumeText, jdAnalysis),
  ])

  // 后校验：确保锁定字段正确
  const tailoredMarkdown = postValidate(rawMarkdown, locked, resumeText)

  const allKeywords = [...jdAnalysis.coreSkills, ...jdAnalysis.keywords]
  const lower = tailoredMarkdown.toLowerCase()
  const matched = allKeywords.filter(kw => lower.includes(kw.toLowerCase())).length
  const matchScore = Math.min(100, Math.round((matched / Math.max(allKeywords.length, 1)) * 100))

  const highlights = [
    `已融入关键词：${jdAnalysis.coreSkills.slice(0, 3).join('、')}`,
    '自我介绍针对目标岗位重写',
    '工作/项目经历采用 STAR 结构量化',
    '技能列表按 JD 优先级重排',
  ]

  return { originalText: resumeText, tailoredMarkdown, matchScore, highlights, projectNotes }
}
