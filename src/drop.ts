// 拖放的数据存储区只在 drop 事件中可读。先取出所有入口，再异步遍历。
export type Source = File[] | ((signal: AbortSignal) => Promise<File[]>)

export function droppedFiles(data: DataTransfer): Source {
  const items = Array.from(data.items).filter((item) => item.kind === 'file')
  if (!items.length) return Array.from(data.files)
  const entries = items.map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile())
  return async (signal) => {
    const files: File[] = []
    let seen = 0
    async function visit(entry: FileSystemEntry | File | null, depth: number) {
      signal.throwIfAborted()
      if (!entry) throw Error('无法读取拖入的内容，请改用“打开”选择文件或文件夹')
      if (depth > 32 || ++seen > 4096) throw Error('目录层级或条目过多，请选择更小的子目录')
      if (entry.name.startsWith('.') || entry.name === '__MACOSX') return
      if ('isDirectory' in entry && entry.isDirectory) {
        const reader = (entry as FileSystemDirectoryEntry).createReader()
        for (;;) {
          signal.throwIfAborted()
          const next = await new Promise<FileSystemEntry[]>((ok, fail) =>
            reader.readEntries(ok, fail),
          )
          if (!next.length) break
          for (const child of next) await visit(child, depth + 1)
        }
      } else {
        if (files.length >= 512) throw Error('一次最多导入 512 份文件，请按序列分批打开')
        const file =
          'isFile' in entry
            ? await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail))
            : entry
        files.push(file)
      }
    }
    for (const entry of entries) await visit(entry, 0)
    return files
  }
}
