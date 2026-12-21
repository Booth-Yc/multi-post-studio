/** 浏览器上下文的中文环境设置：避免平台按语言/时区把页面切到海外版。 */
import type { BrowserContextOptions } from 'playwright';

export const CN_CONTEXT: Partial<BrowserContextOptions> = {
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  extraHTTPHeaders: { 'Accept-Language': 'zh-CN,zh;q=0.9' },
};
