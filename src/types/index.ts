// ─── JD 分析结果 ──────────────────────────────────────────────
export interface JDAnalysis {
  jobTitle: string
  company: string
  coreSkills: string[]
  experienceRequirements: string[]
  responsibilities: string[]
  softSkills: string[]
  keywords: string[]
}

// ─── 项目面试准备材料 ─────────────────────────────────────────
export interface ProjectNote {
  projectName: string          // 项目名称
  oneLiner: string             // 一句话描述（电梯演讲）
  keyMetrics: string[]         // 关键数据点：数字、规模、影响
  talkingPoints: string[]      // 面试话术要点
  starAnswer: string           // 完整 STAR 回答范例
  potentialQuestions: string[] // 面试官可能追问的问题
}

// ─── 改写结果（文本形式，不再解析为结构化 JSON）─────────────────
export interface RewriteResult {
  originalText: string       // 用户原始简历文本，原样保存
  tailoredMarkdown: string   // AI 改写后的 Markdown 简历
  matchScore: number
  highlights: string[]
  projectNotes: ProjectNote[] // 面试准备材料
}

// ─── API 请求/响应 ────────────────────────────────────────────
export interface AnalyzeResponse {
  analysis: JDAnalysis
}

export interface ExportRequest {
  markdown: string
  format: 'pdf' | 'word'
}

// ─── UI 状态 ──────────────────────────────────────────────────
export type ProcessStep = 'idle' | 'analyzing' | 'rewriting' | 'done' | 'error'
