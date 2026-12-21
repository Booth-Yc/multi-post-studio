/**
 * 正在进行的发布任务状态（引擎内存里一份，界面通过 /api/status 读）
 * ---------------------------------------------------------------
 * 真实发布是大文件上传时间很长的活儿，以前界面只能显示一个"正在发布…"，
 * 用户看到自动化打开的 Chrome 窗口停在投稿第一页，会以为"只是跳转了、没在发"。
 * 现在每个阶段都写一句话，界面能实时看到"上传到哪一步了"。
 */
export interface PublishRunState {
  id: string;
  startedAt: string;
  platforms: string[];
  stage: string;
  finished: boolean;
  results?: { succeeded: number; failed: number };
}

let current: PublishRunState | null = null;
/** 最近一次已结束的任务，重启引擎前可查 */
let last: PublishRunState | null = null;

export function beginRun(platforms: string[]): PublishRunState {
  current = {
    id: Math.random().toString(36).slice(2, 10),
    startedAt: new Date().toISOString(),
    platforms,
    stage: '准备启动本机浏览器…',
    finished: false,
  };
  return current;
}

export function setStage(stage: string): void {
  if (!current) return;
  current.stage = stage;
  // 同步打到引擎日志，终端里也能看到进度
  console.log(`[发布进度] ${stage}`);
}

export function endRun(succeeded: number, failed: number): void {
  if (!current) return;
  current.finished = true;
  current.results = { succeeded, failed };
  current.stage = `已结束：成功 ${succeeded} 个、失败 ${failed} 个`;
  last = current;
  console.log(`[发布进度] ${current.stage}`);
  current = null;
}

export function getRun(): PublishRunState | null {
  return current || last;
}
