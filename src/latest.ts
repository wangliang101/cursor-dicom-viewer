// 每次只允许最近一次选择提交。即便旧任务忽略了 AbortSignal，也不能写回结果。
export class Latest {
  private generation = 0
  private running?: AbortController
  cancel() {
    this.generation++
    this.running?.abort()
    this.running = undefined
  }
  async run<T>(
    work: (signal: AbortSignal) => Promise<T>,
    success: (result: T) => void,
    failure: (e: unknown) => void,
  ) {
    this.cancel()
    const id = this.generation
    const controller = new AbortController()
    this.running = controller
    try {
      const result = await work(controller.signal)
      if (id === this.generation) success(result)
    } catch (e) {
      if (id === this.generation) failure(e)
    } finally {
      if (id === this.generation) this.running = undefined
    }
  }
}
