// ZIP 只是本地输入容器。展开后的普通文件仍需通过 DICOM 头、几何与像素检查。
const MiB = 1024 * 1024
const zipCore = () => import('@zip.js/zip.js/lib/zip-core-custom.js')

class ImportError extends Error {}

function checkBatch(count: number, bytes: number) {
  if (count > 512 || bytes > 256 * MiB)
    throw new ImportError('导入前及展开后均限 512 份文件、合计 256 MiB，请按序列分批打开')
}

function ignored(path: string) {
  const parts = path.split(/[\\/]/)
  return (
    parts.some((s) => s.startsWith('.') || s === '__MACOSX') ||
    /^(DICOMDIR|Thumbs\.db|desktop\.ini)$/i.test(parts.at(-1)!)
  )
}

async function isZip(file: File) {
  if (/\.zip$/i.test(file.name)) return true
  const [p, k, a, b] = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  return (
    p === 80 && k === 75 && ((a === 3 && b === 4) || (a === 5 && b === 6) || (a === 7 && b === 8))
  )
}

export async function expandFiles(
  files: File[],
  signal?: AbortSignal,
  progress?: (message: string) => void,
): Promise<File[]> {
  signal?.throwIfAborted()
  checkBatch(
    files.length,
    files.reduce((sum, file) => sum + file.size, 0),
  )
  const result: File[] = []
  let total = 0
  let entries = 0
  function reserve(bytes: number) {
    checkBatch(result.length + 1, total + bytes)
    total += bytes
  }
  for (const file of files) {
    signal?.throwIfAborted()
    if (ignored(file.webkitRelativePath || file.name)) continue
    if (!(await isZip(file))) {
      reserve(file.size)
      result.push(file)
      continue
    }
    const { BlobReader, ZipReader, BlobWriter } = await zipCore()
    // zip.js 会一次读取中央目录，文件数量校验之前也要限制这次分配。
    class LocalReader extends BlobReader {
      override readUint8Array(index: number, length: number) {
        if (length > 16 * MiB) throw new ImportError('ZIP 目录过大，请按序列分包')
        return super.readUint8Array(index, length)
      }
    }
    const reader = new ZipReader(new LocalReader(file), {
      useWebWorkers: false,
      strictness: 'strict',
      checkCrc32: true,
      checkOverlappingEntry: true,
      signal,
    })
    try {
      for await (const entry of reader.getEntriesGenerator()) {
        signal?.throwIfAborted()
        if (++entries > 4096) throw new ImportError('ZIP 目录条目过多，请按序列分包')
        if (entry.directory || ignored(entry.filename) || entry.symlink) continue
        if (entry.encrypted) throw new ImportError('不支持加密 ZIP，请在本机解压后选择影像文件')
        if (![0, 8].includes(entry.compressionMethod))
          throw new ImportError('不支持此 ZIP 压缩方式，请在本机解压后打开')
        if (entry.uncompressedSize > 16 * MiB)
          throw new ImportError('ZIP 展开后单文件不能超过 16 MiB')
        // 先按声明长度预留，zip.js 在解码流中校验实际输出长度及 CRC。
        reserve(entry.uncompressedSize)
        progress?.('正在展开 ZIP · 第 ' + (result.length + 1) + ' 份文件')
        signal?.throwIfAborted()
        const blob = await entry.getData(new BlobWriter())
        const part = new File([blob], entry.filename.split(/[\\/]/).pop()!)
        if (await isZip(part)) throw new ImportError('不支持嵌套 ZIP，请先在本机解压')
        result.push(part)
      }
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof ImportError) throw error
      throw new ImportError('ZIP 损坏或格式不受支持，请检查压缩包或在本机解压后打开')
    } finally {
      await reader.close()
    }
  }
  signal?.throwIfAborted()
  if (!result.length) throw new ImportError('未找到影像文件，请选择包含 CT 切片的文件夹或 ZIP')
  return result
}

// 调用方只传入程序生成的教学体模，文件名不沿用原目录或检查信息。
export async function makeSampleZip(files: File[]): Promise<Blob> {
  const { BlobReader, BlobWriter, ZipWriter } = await zipCore()
  const writer = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false })
  for (const [i, file] of files.entries()) {
    const name = 'CT/slice-' + String(i + 1).padStart(3, '0') + '.dcm'
    await writer.add(name, new BlobReader(file))
  }
  return writer.close()
}
