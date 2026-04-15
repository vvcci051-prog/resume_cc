import OpenAI from 'openai'
import { jsonrepair } from 'jsonrepair'
import type { JDAnalysis } from '@/types'

function safeParseJSON<T>(raw: string): T {
  let cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start !== -1 && end !== -1) cleaned = cleaned.slice(start, end + 1)
  try {
    return JSON.parse(cleaned) as T
  } catch {
    return JSON.parse(jsonrepair(cleaned)) as T
  }
}

const client = new OpenAI({
  apiKey: process.env.KIMI_API_KEY,
  baseURL: process.env.KIMI_BASE_URL ?? 'https://api.moonshot.cn/v1',
})

const MODEL = process.env.KIMI_MODEL ?? 'kimi-k2-0711-preview'
const MAX_JD_CHARS = 4000

export async function analyzeJD(jdText: string): Promise<JDAnalysis> {
  const safeJD = jdText.length > MAX_JD_CHARS ? jdText.slice(0, MAX_JD_CHARS) + '…' : jdText

  const response = await client.chat.completions.create({
    model: MODEL,
    max_tokens: 1024,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: '你是一位专业的招聘顾问，擅长分析职位描述并提取关键信息。只返回 JSON，不要有任何额外文字。',
      },
      {
        role: 'user',
        content: `请仔细分析以下职位描述（JD），提取关键信息。

**职位描述：**
${safeJD}

请以 JSON 格式返回分析结果，严格遵循以下结构：
{
  "jobTitle": "职位名称",
  "company": "公司名称（如未提及则填空字符串）",
  "coreSkills": ["核心技术技能1", "核心技术技能2"],
  "experienceRequirements": ["经验要求1", "经验要求2"],
  "responsibilities": ["主要职责1", "主要职责2"],
  "softSkills": ["软性要求1", "软性要求2"],
  "keywords": ["其他重要关键词1", "其他重要关键词2"]
}`,
      },
    ],
  })

  const text = response.choices[0]?.message?.content ?? ''
  return safeParseJSON<JDAnalysis>(text)
}
