import { NextRequest } from 'next/server'
import { analyzeJD } from '@/lib/ai/analyzeJD'
import { rewriteResume } from '@/lib/ai/rewriteResume'
import { parseFile, parseImages } from '@/lib/parsers/pdfParser'
import { parseText } from '@/lib/parsers/textParser'

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg'])

/**
 * 处理一组混合文件：
 * - 如果全部是图片：一起送进视觉模型（保持阅读顺序）
 * - 否则：逐个按类型解析后拼接
 */
async function parseMixedFiles(files: File[]): Promise<string> {
  if (files.length === 0) return ''

  const allImages = files.every(f => IMAGE_TYPES.has(f.type))
  if (allImages) {
    const images = await Promise.all(
      files.slice(0, 3).map(async (f) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        mimeType: f.type,
      }))
    )
    return parseImages(images)
  }

  // 混合或非图片：按顺序逐个解析
  const parts: string[] = []
  for (const f of files.slice(0, 3)) {
    const buffer = Buffer.from(await f.arrayBuffer())
    if (IMAGE_TYPES.has(f.type)) {
      parts.push(await parseImages([{ buffer, mimeType: f.type }]))
    } else {
      parts.push(await parseFile(buffer, f.type))
    }
  }
  return parts.filter(Boolean).join('\n\n')
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') ?? ''
    let jdText = ''
    let resumeText = ''

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()

      const jdFiles = form.getAll('jdFiles') as File[]
      jdText = jdFiles.length > 0
        ? await parseMixedFiles(jdFiles)
        : parseText((form.get('jdText') as string) ?? '')

      const resumeFiles = form.getAll('resumeFiles') as File[]
      resumeText = resumeFiles.length > 0
        ? await parseMixedFiles(resumeFiles)
        : parseText((form.get('resumeText') as string) ?? '')
    } else {
      const body = await request.json()
      jdText = parseText(body.jdText ?? '')
      resumeText = parseText(body.resumeText ?? '')
    }

    if (!jdText.trim()) return Response.json({ error: 'JD 内容不能为空' }, { status: 400 })
    if (!resumeText.trim()) return Response.json({ error: '简历内容不能为空' }, { status: 400 })

    const jdAnalysis = await analyzeJD(jdText)
    const result = await rewriteResume(resumeText, jdAnalysis)

    return Response.json({ result, jdAnalysis })
  } catch (err) {
    const message = err instanceof Error ? err.message : '改写失败'
    return Response.json({ error: message }, { status: 500 })
  }
}
