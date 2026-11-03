/**
 * 管理后台「系统文档 → 系统日志」的内容数据源。
 *
 * ⚠ 后端**没有日志存储**（数据库里没有 logs 表），只有两个运行时打印的组件：
 *   - `common/interceptors/logging.interceptor.ts`（生效，往控制台打请求/响应）
 *   - `common/middleware/logger.middleware.ts`（**空实现**，只调 next()）
 * 所以这一页是**排查手册**，不是日志查看器 —— 不读接口、不做分页、不查数据库。
 * 想改成真正的日志查看器，得先在后端建表 + 拦截器落库 + 查询接口。
 *
 * 内容维护：改 `main.ts` 的全局装配顺序、或改拦截器/过滤器的打印格式后，这里要跟着改。
 * 对照路径：
 *   shop-admin-server/src/main.ts
 *   shop-admin-server/src/common/interceptors/logging.interceptor.ts
 *   shop-admin-server/src/common/interceptors/transform.interceptor.ts
 *   shop-admin-server/src/common/filters/http-exception.filter.ts
 *   shop-admin-server/src/common/guards/jwt-auth.guard.ts
 */

/* ============================================================
 * 一、日志长什么样（贴真实输出）
 * ============================================================ */
const LOG_FORMAT_ROWS = [
  {
    name: '启动横幅',
    source: 'main.ts',
    desc: '服务起来后打印两行：服务地址与 Swagger 地址。看到这两行说明端口已监听成功。',
    sample: ['🚀 服务已启动: http://localhost:3000', '📖 Swagger 文档: http://localhost:3000/docs']
  },
  {
    name: 'Swagger 导出',
    source: 'main.ts',
    desc: '非生产环境（或显式 `SWAGGER_EMIT=1`）启动时，会把 OpenAPI 文档写到 `docs/swagger.json`。生产环境不生成。',
    sample: ['📝 Swagger JSON 已生成: /…/docs/swagger.json']
  },
  {
    name: '请求进入',
    source: 'LoggingInterceptor',
    desc: '每个进到 Controller 的请求各打一行，方法名左对齐补到 7 位，末尾是**本地时间的时分秒**。',
    sample: ['➡️  GET     /api/products  [14:32:05]', '➡️  POST    /api/orders  [14:32:11]']
  },
  {
    name: '响应返回',
    source: 'LoggingInterceptor',
    desc: '同一个请求处理完后打第二行，末尾是**耗时**。小于 1 秒显示毫秒，超过 1 秒换算成秒（保留两位）。',
    sample: ['⬅️  GET     /api/products  38ms', '⬅️  GET     /api/orders  2.14s']
  }
]

/* ============================================================
 * 二、日志组件与装配顺序
 * ============================================================ */
const COMPONENT_ROWS = [
  {
    name: 'LoggingInterceptor',
    source: 'common/interceptors/logging.interceptor.ts',
    desc: '**真正打日志的地方**。用 rxjs 的 `tap()` 在响应流结束时补打耗时。Logger 上下文标记是 `📡 HTTP`。',
    values: ['状态：已生效', '装配：main.ts 全局注册']
  },
  {
    name: 'LoggerMiddleware',
    source: 'common/middleware/logger.middleware.ts',
    desc: '**空实现**：方法体只有 `next()`，什么都不打印。看代码别以为它记日志，实际输出全靠上面的拦截器。',
    values: ['状态：空实现', '装配：未在 AppModule 注册']
  },
  {
    name: 'TransformInterceptor',
    source: 'common/interceptors/transform.interceptor.ts',
    desc: '统一包装响应成 `{ code, data, message }`。**它不打日志**，但决定了你看到的数据形态 —— 排查时先看它有没有把数据包歪。',
    values: ['状态：已生效', '装配：main.ts 全局注册']
  },
  {
    name: 'HttpExceptionFilter',
    source: 'common/filters/http-exception.filter.ts',
    desc: '统一错误响应。**它也不打日志** —— 这意味着「接口报错了但终端什么都没多打一行」是正常现象，错误信息只在响应体里。',
    values: ['状态：已生效', '装配：main.ts 全局注册']
  },
  {
    name: 'JwtAuthGuard',
    source: 'common/guards/jwt-auth.guard.ts',
    desc: '校验 Token。失败抛 `UnauthorizedException`（HTTP 401），最终被过滤器映射成业务码 **1002**。',
    values: ['状态：已生效']
  }
]

/* ============================================================
 * 三、日志级别
 * ============================================================ */
const LEVEL_ROWS = [
  { name: 'log / LOG', source: 'Logger.log()', desc: '普通信息。**本项目的请求日志全在这一级**。', level: 'ok' },
  { name: 'error / ERROR', source: 'Logger.error()', desc: '错误。未捕获异常会由 Nest 默认异常层往这里打；本项目的 HttpExceptionFilter 自己吞了异常、**不透传**，所以业务报错未必出现在日志里。', level: 'danger' },
  { name: 'warn / WARN', source: 'Logger.warn()', desc: '警告。本项目目前没有主动调用。', level: 'warn' },
  { name: 'debug / DEBUG', source: 'Logger.debug()', desc: '调试信息，默认**不输出**。需要时用 `NEST_DEBUG` 等环境变量放开，或临时改代码。', level: 'info' },
  { name: 'verbose', source: 'Logger.verbose()', desc: '最啰嗦的一级，默认不输出，排查启动期的依赖注入问题才用得上。', level: 'info' }
]

/* ============================================================
 * 四、排查手册：按现象组织
 * ============================================================ */
const TROUBLESHOOT = [
  {
    symptom: '接口返回错误，但终端一行都没多打',
    cause: '`HttpExceptionFilter` 捕获异常后直接改写响应，**不打日志也不透传**。',
    steps: [
      '先看响应体里的 `message` —— 真正的错误原因在那里，不在终端。',
      '浏览器 F12 → Network → 该请求 → Response，读 `{ code, message }`。',
      '如果 `code` 是 1002，说明卡在 JwtAuthGuard（Token 无效/过期），跟业务无关。',
      '确实想在终端看到错误，需要改 `HttpExceptionFilter` 加一行 `Logger.error()`（当前没有）。'
    ]
  },
  {
    symptom: '请求很慢（终端显示好几百 ms 或几秒）',
    cause: '`LoggingInterceptor` 打出的 `⬅️` 那行的末尾就是耗时。',
    steps: [
      '对比同接口的两次调用：`➡️` 与 `⬅️` 之间的时间差就是服务端处理时间。',
      '超过 1 秒的会显示成 `x.xxs`，一眼能挑出来。',
      '注意：耗时**只统计服务端**，不含浏览器排队与网络传输；前端体验更慢时看 F12 的 Timing。',
      '常见慢因：TypeORM 查询没走索引、`synchronize` 在启动时改表、Swagger JSON 生成。'
    ]
  },
  {
    symptom: '登录后所有接口都 401 / 报 1002',
    cause: 'Token 失效或没带上。',
    steps: [
      '确认 localStorage 里还有 `token`（F12 → Application → Local Storage）。',
      '请求头要有 `Authorization: Bearer <token>`，由 `src/utils/request.js` 的请求拦截器自动加。',
      '判断 Token 是否过期：`.env` 的 `JWT_EXPIRES_IN=7d`，过期后需要重新登录。',
      '⚠ 前端响应拦截器**只做统一报错提示，不会自动登出**；1002 时不会自动跳登录页，这是当前实现。'
    ]
  },
  {
    symptom: '某个接口一直 404 / 报 1004',
    cause: '路由不存在，或路径前缀不对。',
    steps: [
      '后端全局前缀是 `/api`（`app.setGlobalPrefix(\'api\')`），前端 baseURL 已是 `/api`，别重复拼。',
      '⚠ **404 被 `HttpExceptionFilter` 包成了 HTTP 200 + `code: 1004`** —— 只看 HTTP 状态码判断不出来，必须读 `code`。',
      '确认 Controller 上的 `@Controller(\'xxx\')` 与调用路径一致。',
      'Swagger 里能搜到该接口 = 路由存在，问题在前端调用侧。'
    ]
  },
  {
    symptom: '改了后端 .ts 但行为没变',
    cause: '跑的是 `dist` 编译产物，不是源码。',
    steps: [
      '`node dist/main.js` 启动的话，**必须先 `nest build` 再重启**，改 `.ts` 不重新构建不会生效。',
      '重启命令：`cd shop-admin-server && node node_modules/@nestjs/cli/bin/nest.js build`，然后 kill 旧进程再 `node dist/main.js`。',
      '找 PID：`netstat -ano` 筛 `:3000`；停进程用 `MSYS_NO_PATHCONV=1 taskkill /PID <pid> /F`。',
      '⚠ 重启后端前先确认没有正在跑的联调，它会短暂中断服务。'
    ]
  },
  {
    symptom: '启动日志里没看到「服务已启动」',
    cause: '启动失败，通常是端口占用或数据库连不上。',
    steps: [
      '端口占用：3000 被上一个进程占着 → 先把它 kill 掉。',
      '数据库连不上：检查 `.env` 的 `DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD/DB_DATABASE`，以及 MySQL 服务是否在跑。',
      '⚠ TypeORM `synchronize: true`，实体改了但库结构与它冲突时会启动报错（如列类型不兼容）。',
      '启动失败时 Nest 会把堆栈直接打到终端，往上翻最早的报错行更接近根因。'
    ]
  }
]

/* ============================================================
 * 五、能看到日志的位置 / 常用命令
 * ============================================================ */
const LOCATION_ROWS = [
  { name: 'npm run start:dev', source: 'package.json', desc: '开发模式，watch 源码自动重启，**日志直接打在运行终端**。日常开发首选。' },
  { name: 'npm run start:prod', source: 'package.json', desc: '生产模式，跑 `dist` 产物。改 `.ts` 不生效，需先 build。' },
  { name: 'node dist/main.js', source: '—', desc: '最直接的手动启动方式。本机联调常用，日志同样在终端。' },
  { name: 'Swagger /docs', source: 'main.ts', desc: '不是日志，但排查接口时最有用：能看到全部路由与参数定义，确认接口到底存不存在。' },
  { name: 'docs/swagger.json', source: 'main.ts', desc: '启动时导出的 OpenAPI 快照，可以 diff 两次启动的差异、或丢给工具生成客户端。' }
]

const NOTES = [
  '**日志只往控制台打，不落库、不写文件。** 终端一关就没了 —— 这也是为什么这一页是「说明」而不是「日志列表」。',
  '**没有请求 ID / traceId。** 并发请求的 `➡️` 与 `⬅️` 只能靠「方法 + 路径」配对，同一接口同时打多个请求时会串行交织、不好分辨。要精确定位得在拦截器里加一个 traceId。',
  '**没有请求体与响应体记录**，也不记录操作人（哪个 userId 干的）。想知道「谁改了这笔订单」，当前日志答不了。',
  '**没有日志轮转与保留策略**：因为是终端输出，由谁启动进程就由谁决定重定向到哪（如 `> server.log 2>&1`）。',
  '若以后要做真正的操作审计（谁在何时改了什么），需要新增日志表 + 在 Service 里显式写审计记录，光靠拦截器记不到业务语义。'
]

/* ============================================================
 * 五之二、日志说明（预置内容 + 页面新增条目）
 * ------------------------------------------------------------
 * 这一组是「预置内容」。用户在页面里点「添加说明」新增的条目走
 * `/api/log-notes` 接口存进后端 `log_notes` 表，与这份预置内容合并展示 ——
 * 所以新增的说明是团队共享的、换设备也在（早期版本存 localStorage，已废弃）。
 * 保留预置内容的意义：这几条最常用，而且不依赖后端可用性（接口挂了照样显示）。
 * 要沉淀团队说明，直接用页面上的「添加说明」即可，会直接落库。
 * ============================================================ */

const LOG_NOTE_ROWS = [
  { name: '日志在哪看', source: '—', desc: '日志只打在**启动后端那个终端**里，没有文件、也没有网页界面。用 `npm run start:dev` 或 `node dist/main.js` 启动，终端就是唯一的日志出口。' },
  { name: '只看请求日志', source: '—', desc: '每个请求会打两行：进入 `➡️` 与返回 `⬅️`。想快速定位某个接口，直接在终端里搜路径（如 `/api/orders`）即可。' },
  { name: '怎么判断接口慢', source: '—', desc: '`⬅️` 那行末尾就是**服务端耗时**。超过 1 秒会换算成秒显示（保留两位），一眼能看出。' },
  { name: '报错为什么没日志', source: '—', desc: '`HttpExceptionFilter` 捕获异常后直接改写响应，**不打日志也不透传**。错误原因要看响应体里的 `message`，不是看终端。' },
  { name: '新增的说明存在哪', source: 'log_notes', desc: '在这里点「添加说明」新增的内容保存在后端数据库 **`log_notes` 表**，所有管理员共享，换设备或清缓存都不会丢。下面这几条预置说明则写在 `src/config/logDocs.js` 里，不占这张表。' }
]

/* ============================================================
 * 六、装配
 * ============================================================ */
export const LOG_GROUPS = [
  {
    // 「日志说明」：内置若干条说明，页面右上角还有「添加说明」按钮，
    // 新增的条目走 /api/log-notes 落库（见 DocsPanel 的 loadCustomRows），
    // 与内置内容合并展示 —— 所以 config 里这份是「预置内容」。
    key: 'notes',
    title: '日志说明',
    desc: '在这里记录日志相关的说明与约定，点右上角「添加说明」可继续补充。',
    columns: LOG_NOTE_ROWS,
    addable: true
  },
  {
    key: 'format',
    title: '日志格式',
    desc: '终端里实际打出来的四类日志，以及它们分别由谁负责。',
    columns: LOG_FORMAT_ROWS
  },
  {
    key: 'components',
    title: '日志组件',
    desc: 'main.ts 里的全局装配清单。特别注意：只有 LoggingInterceptor 会打日志，过滤器与包装器都不打。',
    columns: COMPONENT_ROWS
  },
  {
    key: 'levels',
    title: '日志级别',
    desc: 'Nest Logger 的五档级别，以及本项目实际用到哪几档。',
    columns: LEVEL_ROWS
  },
  {
    key: 'troubleshoot',
    title: '排查手册',
    desc: '按「现象 → 原因 → 怎么做」组织，覆盖最常见六个问题。',
    troubleshoot: TROUBLESHOOT
  },
  {
    key: 'where',
    title: '在哪看 / 常用命令',
    desc: '启动方式与查看日志的位置。',
    columns: LOCATION_ROWS,
    rules: NOTES
  }
]

export const DEFAULT_LOG_KEY = LOG_GROUPS[0].key
