import mammoth from 'mammoth'
import OpenAI from 'openai'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'node:module'
import { parseText } from './textParser'

const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg']

// ─────────────────────────────────────────────────────────────────
// 只判定极端情况：完全无可读字符
// ─────────────────────────────────────────────────────────────────
function isTotallyGarbled(text: string): boolean {
  if (!text || text.trim().length < 10) return true
  const readable = (text.match(/[\u4e00-\u9fa5a-zA-Z]/g) ?? []).length
  return readable < 10
}

// ─────────────────────────────────────────────────────────────────
// 统一的 pdfjs-dist 文档加载（带 CMap + 标准字体 + NodeCanvasFactory）
// ─────────────────────────────────────────────────────────────────
interface PDFJSDocument {
  numPages: number
  getPage: (n: number) => Promise<PDFJSPage>
  canvasFactory: {
    create: (w: number, h: number, bg?: boolean) => { canvas: NodeCanvas; context: unknown }
  }
}
interface PDFJSPage {
  getTextContent: () => Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }>
  getViewport: (opts: { scale: number }) => { width: number; height: number }
  render: (opts: { canvas: NodeCanvas; viewport: unknown }) => { promise: Promise<void> }
}
interface NodeCanvas {
  toBuffer: (mime: string) => Buffer
}

async function loadPDFDocument(buffer: Buffer): Promise<PDFJSDocument> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdfjsPath = path.dirname(
    createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
  )

  const doc = await (pdfjs as unknown as { getDocument: (o: Record<string, unknown>) => { promise: Promise<PDFJSDocument> } }).getDocument({
    data: new Uint8Array(buffer),
    standardFontDataUrl: path.join(pdfjsPath, 'standard_fonts') + path.sep,
    cMapUrl: path.join(pdfjsPath, 'cmaps') + path.sep,
    cMapPacked: true,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise

  return doc
}

// ─────────────────────────────────────────────────────────────────
// 文本提取
// ─────────────────────────────────────────────────────────────────
async function extractPDFText(doc: PDFJSDocument): Promise<string> {
  const parts: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    let line = ''
    for (const item of content.items) {
      if ('str' in item) {
        line += item.str ?? ''
        if (item.hasEOL) { parts.push(line); line = '' }
      }
    }
    if (line) parts.push(line)
  }
  return parts.join('\n')
}

// ─────────────────────────────────────────────────────────────────
// 页面渲染为 PNG Buffer（扫描件 OCR 降级）
// ─────────────────────────────────────────────────────────────────
async function renderPDFPages(doc: PDFJSDocument, maxPages = 3, scale = 2): Promise<Buffer[]> {
  const results: Buffer[] = []
  const pageCount = Math.min(doc.numPages, maxPages)
  for (let i = 1; i <= pageCount; i++) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale })
    const { canvas } = doc.canvasFactory.create(viewport.width, viewport.height, true)
    await page.render({ canvas, viewport }).promise
    results.push(canvas.toBuffer('image/png'))
  }
  return results
}

// ─────────────────────────────────────────────────────────────────
// 主 PDF 解析
// ─────────────────────────────────────────────────────────────────
export async function parsePDF(buffer: Buffer): Promise<string> {
  let debugLog = `=== PDF 解析 ${new Date().toISOString()} ===\n`
  debugLog += `PDF 大小: ${buffer.length} bytes\n`

  try {
    const doc = await loadPDFDocument(buffer)
    debugLog += `页数: ${doc.numPages}\n`

    // 第一步：尝试提取文字
    const rawText = await extractPDFText(doc)
    const cleaned = parseText(rawText)
    const chineseCount = (cleaned.match(/[\u4e00-\u9fa5]/g) ?? []).length
    const asciiCount = (cleaned.match(/[a-zA-Z]/g) ?? []).length
    debugLog += `文本模式 → 总字符:${cleaned.length} 中文:${chineseCount} 英文:${asciiCount}\n`

    if (!isTotallyGarbled(cleaned)) {
      debugLog += `✅ 文本模式成功\n`
      fs.writeFileSync(path.join(process.cwd(), 'pdf-debug.log'), debugLog)
      return cleaned
    }

    // 第二步：扫描件降级到 OCR
    debugLog += `⚠️ 文本模式失败，降级到 OCR...\n`
    const pageImages = await renderPDFPages(doc, 3, 2)
    debugLog += `渲染了 ${pageImages.length} 页图片\n`

    const ocrText = await parseImages(
      pageImages.map(buf => ({ buffer: buf, mimeType: 'image/png' }))
    )
    debugLog += `OCR 提取字符: ${ocrText.length}\n`
    debugLog += `OCR 前 500 字:\n${ocrText.slice(0, 500)}\n`

    fs.writeFileSync(path.join(process.cwd(), 'pdf-debug.log'), debugLog)

    if (!ocrText.trim()) {
      throw new Error('PDF 无法识别文字内容，请手动截图后上传图片格式。')
    }
    return ocrText
  } catch (err) {
    debugLog += `\n!! 解析错误: ${err instanceof Error ? err.message : String(err)}\n`
    debugLog += `${err instanceof Error ? err.stack : ''}\n`
    fs.writeFileSync(path.join(process.cwd(), 'pdf-debug.log'), debugLog)
    throw err
  }
}

// ─────────────────────────────────────────────────────────────────
// Word 解析
// ─────────────────────────────────────────────────────────────────
export async function parseWord(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer })
  return parseText(result.value)
}

// ─────────────────────────────────────────────────────────────────
// 图片 OCR（Kimi 视觉模型）
// ─────────────────────────────────────────────────────────────────
export async function parseImages(
  images: { buffer: Buffer; mimeType: string }[]
): Promise<string> {
  const client = new OpenAI({
    apiKey: process.env.KIMI_API_KEY,
    baseURL: process.env.KIMI_BASE_URL ?? 'https://api.moonshot.cn/v1',
  })

  const imageContents = images.slice(0, 3).map(({ buffer, mimeType }) => ({
    type: 'image_url' as const,
    image_url: { url: `data:${mimeType};base64,${buffer.toString('base64')}` },
  }))

  const response = await client.chat.completions.create({
    model: process.env.KIMI_VISION_MODEL ?? 'moonshot-v1-8k-vision-preview',
    messages: [
      {
        role: 'user',
        content: [
          ...imageContents,
          {
            type: 'text',
            text: '请将图片中的所有文字内容完整提取出来，保持原有的段落和结构，多张图片按顺序合并，不要遗漏任何信息，不要添加任何解释。',
          },
        ],
      },
    ],
  })

  return parseText(response.choices[0]?.message?.content ?? '')
}

// ─────────────────────────────────────────────────────────────────
// 根据文件类型自动选择解析器
// ─────────────────────────────────────────────────────────────────
export async function parseFile(buffer: Buffer, mimeType: string): Promise<string> {
  if (mimeType === 'application/pdf') return parsePDF(buffer)
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    return parseWord(buffer)
  }
  if (IMAGE_MIME_TYPES.includes(mimeType)) {
    return parseImages([{ buffer, mimeType }])
  }
  return parseText(buffer.toString('utf-8'))
}
