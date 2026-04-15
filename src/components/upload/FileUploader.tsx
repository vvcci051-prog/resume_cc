'use client'

import { useRef, useState, DragEvent, ChangeEvent } from 'react'

const ACCEPT_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/msword': 'Word',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'image/jpg': 'JPG',
}
const MAX_FILES = 3

interface FileUploaderProps {
  label: string
  placeholder: string
  text: string
  onTextChange: (text: string) => void
  onFilesChange: (files: File[]) => void
}

export function FileUploader({ label, placeholder, text, onTextChange, onFilesChange }: FileUploaderProps) {
  const [dragging, setDragging] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const addFiles = (incoming: File[]) => {
    const valid = incoming.filter(f => f.type in ACCEPT_TYPES)
    if (valid.length === 0) return
    setFiles(prev => {
      const merged = [...prev, ...valid].slice(0, MAX_FILES)
      onFilesChange(merged)
      onTextChange(`[已选择 ${merged.length} 个文件]`)
      return merged
    })
  }

  const removeFile = (idx: number) => {
    setFiles(prev => {
      const next = prev.filter((_, i) => i !== idx)
      onFilesChange(next)
      if (next.length === 0) onTextChange('')
      else onTextChange(`[已选择 ${next.length} 个文件]`)
      return next
    })
  }

  const clearFiles = () => {
    setFiles([])
    onFilesChange([])
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    addFiles(Array.from(e.dataTransfer.files))
  }

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files ?? []))
    e.target.value = ''
  }

  const isImage = (f: File) => f.type.startsWith('image/')
  const fileLabel = (f: File) => ACCEPT_TYPES[f.type] ?? '文件'

  return (
    <div className="flex flex-col gap-3">
      {/* 拖拽/点击上传区 */}
      <div
        className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
          dragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-blue-400'
        } ${files.length >= MAX_FILES ? 'opacity-50 cursor-not-allowed' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => files.length < MAX_FILES && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
          multiple
          className="hidden"
          onChange={onChange}
        />
        <p className="text-sm text-gray-500">
          {files.length > 0
            ? `已选择 ${files.length}/${MAX_FILES} 个文件，点击继续添加`
            : `拖拽或点击上传${label}（PDF / Word / PNG / JPG，最多${MAX_FILES}个）`}
        </p>
      </div>

      {/* 文件预览列表 */}
      {files.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {files.map((f, i) => (
            <div key={i} className="relative group flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2 bg-white">
              {isImage(f) ? (
                <img
                  src={URL.createObjectURL(f)}
                  alt={f.name}
                  className="w-12 h-12 object-cover rounded"
                />
              ) : (
                <div className="w-12 h-12 flex items-center justify-center bg-gray-100 rounded text-xs font-medium text-gray-500">
                  {fileLabel(f)}
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-xs text-gray-700 truncate max-w-[120px]">{f.name}</span>
                <span className="text-xs text-gray-400">{(f.size / 1024).toFixed(0)} KB</span>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); removeFile(i) }}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                x
              </button>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-gray-400 text-center">— 或直接粘贴文本 —</p>

      <textarea
        value={files.length > 0 ? '' : text}
        onChange={(e) => { clearFiles(); onTextChange(e.target.value) }}
        placeholder={placeholder}
        disabled={files.length > 0}
        className="w-full h-36 p-3 text-sm border border-gray-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
      />
    </div>
  )
}
