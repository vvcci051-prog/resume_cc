'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import ReactMarkdown from 'react-markdown'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import type { RewriteResult, JDAnalysis, ProjectNote } from '@/types'

export default function ResultPage() {
  const router = useRouter()
  const [result, setResult] = useState<RewriteResult | null>(null)
  const [jdAnalysis, setJdAnalysis] = useState<JDAnalysis | null>(null)
  const [exporting, setExporting] = useState(false)
  const [expandedNotes, setExpandedNotes] = useState<Set<number>>(new Set())

  useEffect(() => {
    const r = sessionStorage.getItem('rewriteResult')
    const j = sessionStorage.getItem('jdAnalysis')
    if (!r) { router.push('/'); return }
    setResult(JSON.parse(r))
    if (j) setJdAnalysis(JSON.parse(j))
  }, [router])

  const toggleNote = (idx: number) => {
    setExpandedNotes(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const handleExportWord = async () => {
    if (!result) return
    setExporting(true)
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markdown: result.tailoredMarkdown, format: 'word' }),
      })
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'resume-tailored.docx'
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  if (!result) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">加载中...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4 print:hidden">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => router.push('/')} className="text-sm text-gray-500 hover:text-gray-800">
              ← 重新定制
            </button>
            <h1 className="font-semibold text-gray-900">定制结果</h1>
            {jdAnalysis && (
              <span className="text-sm text-gray-500">
                目标岗位：{jdAnalysis.jobTitle}{jdAnalysis.company ? ` @ ${jdAnalysis.company}` : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 bg-green-50 border border-green-200 rounded-full px-3 py-1">
              <span className="text-xs text-green-700 font-medium">匹配度</span>
              <span className="text-sm font-bold text-green-700">{result.matchScore}%</span>
            </div>
            <Button variant="secondary" onClick={handleExportWord} loading={exporting}>
              导出 Word
            </Button>
            <Button onClick={() => window.print()}>
              打印 / PDF
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-4 print:hidden">
        {/* 改动说明 */}
        {result.highlights.length > 0 && (
          <Card title="AI 主要改动说明">
            <ul className="flex flex-wrap gap-2">
              {result.highlights.map((h, i) => (
                <li key={i} className="flex items-center gap-1.5 text-sm text-gray-700 bg-blue-50 rounded-full px-3 py-1">
                  <span className="w-4 h-4 rounded-full bg-blue-500 text-white text-xs flex items-center justify-center flex-shrink-0">{i + 1}</span>
                  {h}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* JD 关键词 */}
        {jdAnalysis && (
          <Card title="JD 关键词">
            <div className="flex flex-wrap gap-2">
              {[...jdAnalysis.coreSkills, ...jdAnalysis.keywords].map((kw, i) => (
                <span key={i} className="px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded-full border border-blue-100">{kw}</span>
              ))}
            </div>
          </Card>
        )}

        {/* 对比区 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 左：原始简历文本 */}
          <Card title="原始简历">
            <pre className="whitespace-pre-wrap text-xs text-gray-700 leading-relaxed font-sans overflow-y-auto max-h-[700px]">
              {result.originalText}
            </pre>
          </Card>

          {/* 右：改写后 Markdown */}
          <Card title="定制简历">
            <div className="prose prose-sm max-w-none overflow-y-auto max-h-[700px] text-gray-800
              prose-h1:text-xl prose-h1:font-bold prose-h1:mb-1
              prose-h2:text-base prose-h2:font-semibold prose-h2:border-b prose-h2:border-gray-200 prose-h2:pb-1 prose-h2:mt-4 prose-h2:mb-2
              prose-h3:text-sm prose-h3:font-semibold prose-h3:mt-3 prose-h3:mb-1
              prose-p:text-sm prose-p:my-1
              prose-li:text-sm prose-li:my-0.5
              prose-ul:my-1">
              <ReactMarkdown>{result.tailoredMarkdown}</ReactMarkdown>
            </div>
          </Card>
        </div>
      </div>

      {/* 面试准备材料 */}
      {result.projectNotes && result.projectNotes.length > 0 && (
        <div className="max-w-7xl mx-auto px-4 pb-6 print:hidden">
          <Card title="面试准备材料（每个项目的数据和话术，用来背的）">
            <div className="space-y-3">
              {result.projectNotes.map((note: ProjectNote, idx: number) => (
                <div key={idx} className="border border-gray-200 rounded-lg overflow-hidden">
                  {/* 项目标题行 - 可展开/收起 */}
                  <button
                    onClick={() => toggleNote(idx)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-indigo-500 text-white text-xs flex items-center justify-center font-bold flex-shrink-0">
                        {idx + 1}
                      </span>
                      <div>
                        <span className="font-medium text-gray-900 text-sm">{note.projectName}</span>
                        {note.oneLiner && (
                          <p className="text-xs text-gray-500 mt-0.5">{note.oneLiner}</p>
                        )}
                      </div>
                    </div>
                    <span className="text-gray-400 text-sm flex-shrink-0 ml-2">
                      {expandedNotes.has(idx) ? '收起 ▲' : '展开 ▼'}
                    </span>
                  </button>

                  {/* 展开内容 */}
                  {expandedNotes.has(idx) && (
                    <div className="px-4 py-4 space-y-4">
                      {/* 关键数据点 */}
                      {note.keyMetrics.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-indigo-600 uppercase tracking-wide mb-2">关键数据点</h4>
                          <div className="flex flex-wrap gap-2">
                            {note.keyMetrics.map((m, i) => (
                              <span key={i} className="inline-block px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs rounded-lg border border-indigo-100">
                                {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 面试话术要点 */}
                      {note.talkingPoints.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-emerald-600 uppercase tracking-wide mb-2">面试话术要点</h4>
                          <ul className="space-y-1.5">
                            {note.talkingPoints.map((t, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                                <span className="text-emerald-500 mt-0.5 flex-shrink-0">●</span>
                                {t}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* STAR 回答范例 */}
                      {note.starAnswer && (
                        <div>
                          <h4 className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-2">STAR 回答范例（可直接背）</h4>
                          <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                            {note.starAnswer}
                          </div>
                        </div>
                      )}

                      {/* 面试官可能追问 */}
                      {note.potentialQuestions.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-rose-600 uppercase tracking-wide mb-2">面试官可能追问</h4>
                          <ul className="space-y-1.5">
                            {note.potentialQuestions.map((q, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                                <span className="text-rose-400 mt-0.5 flex-shrink-0">Q{i + 1}.</span>
                                {q}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* 打印区 */}
      <div className="hidden print:block p-8 prose prose-sm max-w-none">
        <ReactMarkdown>{result.tailoredMarkdown}</ReactMarkdown>
      </div>
    </div>
  )
}
