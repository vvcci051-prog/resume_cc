import { NextRequest } from 'next/server'
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx'

function markdownToDocx(markdown: string): Paragraph[] {
  const lines = markdown.split('\n')
  const paragraphs: Paragraph[] = []

  for (const line of lines) {
    if (line.startsWith('# ')) {
      paragraphs.push(new Paragraph({
        text: line.slice(2).trim(),
        heading: HeadingLevel.TITLE,
        spacing: { after: 120 },
      }))
    } else if (line.startsWith('## ')) {
      paragraphs.push(new Paragraph({
        text: line.slice(3).trim(),
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 120 },
      }))
    } else if (line.startsWith('### ')) {
      paragraphs.push(new Paragraph({
        text: line.slice(4).trim(),
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 80 },
      }))
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      paragraphs.push(new Paragraph({
        text: line.slice(2).trim(),
        bullet: { level: 0 },
        spacing: { after: 60 },
      }))
    } else if (line.trim() === '') {
      paragraphs.push(new Paragraph({ text: '', spacing: { after: 60 } }))
    } else {
      // 处理加粗 **text**
      const parts = line.split(/(\*\*[^*]+\*\*)/)
      const runs = parts.map(p => {
        if (p.startsWith('**') && p.endsWith('**')) {
          return new TextRun({ text: p.slice(2, -2), bold: true })
        }
        return new TextRun({ text: p })
      })
      paragraphs.push(new Paragraph({ children: runs, spacing: { after: 60 } }))
    }
  }
  return paragraphs
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { markdown, format } = body as { markdown: string; format: 'pdf' | 'word' }

    if (!markdown?.trim()) {
      return Response.json({ error: '简历内容不能为空' }, { status: 400 })
    }

    if (format === 'word') {
      const doc = new Document({
        sections: [{ properties: {}, children: markdownToDocx(markdown) }],
      })
      const buffer = await Packer.toBuffer(doc)
      return new Response(buffer as unknown as BodyInit, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': 'attachment; filename="resume-tailored.docx"',
        },
      })
    }

    return Response.json({ error: '不支持的导出格式' }, { status: 400 })
  } catch (err) {
    const message = err instanceof Error ? err.message : '导出失败'
    return Response.json({ error: message }, { status: 500 })
  }
}
