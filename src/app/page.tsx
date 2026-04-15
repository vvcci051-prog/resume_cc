'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileUploader } from '@/components/upload/FileUploader'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

export default function Home() {
  const router = useRouter()
  const [jdText, setJdText] = useState('')
  const [resumeText, setResumeText] = useState('')
  const [jdFiles, setJdFiles] = useState<File[]>([])
  const [resumeFiles, setResumeFiles] = useState<File[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const hasJd = jdFiles.length > 0 || jdText.trim().length > 0
  const hasResume = resumeFiles.length > 0 || resumeText.trim().length > 0

  const handleStart = async () => {
    if (!hasJd) return setError('请输入或上传 JD')
    if (!hasResume) return setError('请输入或上传简历')

    setError('')
    setLoading(true)

    try {
      let body: BodyInit
      const headers: Record<string, string> = {}

      if (jdFiles.length > 0 || resumeFiles.length > 0) {
        const form = new FormData()
        jdFiles.forEach((f) => form.append('jdFiles', f))
        resumeFiles.forEach((f) => form.append('resumeFiles', f))
        if (jdFiles.length === 0) form.append('jdText', jdText)
        if (resumeFiles.length === 0) form.append('resumeText', resumeText)
        body = form
      } else {
        body = JSON.stringify({ jdText, resumeText })
        headers['Content-Type'] = 'application/json'
      }

      const res = await fetch('/api/rewrite', { method: 'POST', headers, body })
      const data = await res.json()
      if (data.error) throw new Error(data.error)

      sessionStorage.setItem('rewriteResult', JSON.stringify(data.result))
      sessionStorage.setItem('jdAnalysis', JSON.stringify(data.jdAnalysis))
      router.push('/result')
    } catch (err) {
      setError(err instanceof Error ? err.message : '处理失败，请重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Resume Tailor</h1>
          <p className="text-gray-500">上传 JD 和简历，AI 自动为你定制匹配简历</p>
        </div>

        <div className="flex items-center justify-center gap-2 mb-8 text-xs">
          {['输入 JD', '输入简历', 'AI 分析改写', '查看 & 导出'].map((s, i) => (
            <span key={i} className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs">{i + 1}</span>
              <span className="text-gray-600">{s}</span>
              {i < 3 && <span className="text-gray-300">›</span>}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <Card title="第一步：输入职位描述（JD）">
            <FileUploader
              label="JD"
              placeholder="将职位描述（JD）粘贴到这里..."
              text={jdText}
              onTextChange={setJdText}
              onFilesChange={setJdFiles}
            />
          </Card>
          <Card title="第二步：输入你的简历">
            <FileUploader
              label="简历"
              placeholder="将简历内容粘贴到这里..."
              text={resumeText}
              onTextChange={setResumeText}
              onFilesChange={setResumeFiles}
            />
          </Card>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
            {error}
          </div>
        )}

        <div className="flex justify-center">
          <Button onClick={handleStart} loading={loading} className="px-10 py-3 text-base">
            {loading ? 'AI 分析改写中...' : '开始定制简历'}
          </Button>
        </div>

        {loading && (
          <div className="mt-4 text-center">
            <p className="text-sm text-gray-500">AI 正在分析 JD 并逐模块改写你的简历，约需 15-30 秒...</p>
          </div>
        )}
      </div>
    </div>
  )
}
