import { NextRequest } from 'next/server'
import { analyzeJD } from '@/lib/ai/analyzeJD'
import { parseFile, parseImages } from '@/lib/parsers/pdfParser'
import { parseText } from '@/lib/parsers/textParser'

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg']

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') ?? ''
    let jdText = ''

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      const text = form.get('text') as string | null

      // 多张图片
      const imageFiles = form.getAll('images') as File[]
      if (imageFiles.length > 0) {
        const images = await Promise.all(
          imageFiles.slice(0, 3).map(async (f) => ({
            buffer: Buffer.from(await f.arrayBuffer()),
            mimeType: f.type,
          }))
        )
        jdText = await parseImages(images)
      } else {
        // 单文件（PDF / Word / TXT）
        const file = form.get('file') as File | null
        if (file) {
          jdText = await parseFile(Buffer.from(await file.arrayBuffer()), file.type)
        } else if (text) {
          jdText = parseText(text)
        }
      }
    } else {
      const body = await request.json()
      jdText = parseText(body.jdText ?? '')
    }

    if (!jdText.trim()) {
      return Response.json({ error: 'JD 内容不能为空' }, { status: 400 })
    }

    const analysis = await analyzeJD(jdText)
    return Response.json({ analysis })
  } catch (err) {
    const message = err instanceof Error ? err.message : '分析失败'
    return Response.json({ error: message }, { status: 500 })
  }
}
