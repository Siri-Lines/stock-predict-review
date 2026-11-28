import type { DomainErrorCode } from '@/lib/db/errors';

/**
 * Every user-visible string, in one place.
 *
 * The error copy is keyed by the domain code from the data access layer, not by
 * SQLSTATE and not by a Postgres message: the database's advice ("new row
 * violates check constraint theses_probability_check") is for developers, and
 * showing it to a user is both unhelpful and a small information leak.
 */

export const ERROR_COPY: Readonly<Record<DomainErrorCode, string>> = {
  invalid_input: '输入内容不合法，请检查标红的字段。',
  unauthenticated: '登录状态已失效，请重新登录。',
  not_found: '找不到这条观点，可能已被删除或不属于你。',
  invalid_transition: '当前状态不允许这个操作。',
  validation_failed: '数值超出允许范围，请检查后重试。',
  already_exists: '这个操作已经做过了，不能重复提交。',
  forbidden: '没有权限执行这个操作。',
  unknown: '出现了未预期的错误，请稍后重试。',
};

/** Field labels, reused by the form and the confirmation screen. */
export const FIELD_LABELS = {
  assetSymbol: '标的代码',
  market: '市场',
  claim: '命题',
  probability: '概率',
  resolveAt: '结算日',
  direction: '方向',
  thesisText: '论点正文',
  bullCase: '看涨理由',
  bearCase: '看跌理由',
  invalidations: '失效条件',
  targetPrice: '目标价',
  targetCurrency: '目标价币种',
  initialPrice: '提交时价格',
  initialPriceSource: '价格来源',
  side: '方向',
  quantity: '数量',
  price: '成交价',
  fees: '手续费',
  currency: '币种',
  tradedAt: '成交时间',
} as const;

export const MARKET_LABELS: Readonly<Record<string, string>> = {
  US: '美股',
  CN: 'A 股',
  CRYPTO: '加密货币',
  OTHER: '其他',
};

export const DIRECTION_LABELS: Readonly<Record<string, string>> = {
  bullish: '看涨',
  bearish: '看跌',
  neutral: '中性',
};

export const EVENT_LABELS: Readonly<Record<string, string>> = {
  created: '创建并冻结',
  updated: '追加更新',
  evidence_added: '补充证据',
  resolved: '结算',
  cancelled: '取消',
  reviewed: '复盘',
};

export const STATUS_LABELS: Readonly<Record<string, string>> = {
  active: '进行中',
  pending_resolution: '待结算',
  resolved: '已结算',
  cancelled: '已取消',
  reviewed: '已复盘',
};

/** trades.side: check (side in ('buy','sell','short','cover')) */
export const SIDE_LABELS: Readonly<Record<string, string>> = {
  buy: '买入',
  sell: '卖出',
  short: '做空',
  cover: '平空',
};

/**
 * A verdict, as a glyph plus words.
 *
 * The glyph is `aria-hidden` wherever it is rendered: the words already say it,
 * and a screen reader announcing "check mark 命题为真" is noise. Neither the glyph
 * nor the text is coloured — a verdict is a fact about the world, not a gain or a
 * loss, and in a Chinese finance UI a green tick reads as 跌 to half the audience.
 */
export const OUTCOME_GLYPH: Readonly<Record<'true' | 'false', string>> = {
  true: '✓',
  false: '✗',
};

export const VALIDATION = {
  required: (label: string) => `${label}不能为空。`,
  probabilityRange: '概率必须是 1 到 99 之间的整数。',
  resolveAtMinimum: '结算日不能早于明天。',
  resolveAtMissing: '请选择一个结算日。',
  notANumber: (label: string) => `${label}必须是数字。`,
  negative: (label: string) => `${label}不能是负数。`,
  directionInvalid: '方向只能是看涨、看跌或中性。',
  outcomeRequired: '请选择命题为真还是为假。',
  quantityPositive: '数量必须大于 0。',
  sideInvalid: '方向只能是买入、卖出、做空或平空。',
  tradedAtMissing: '请选择成交时间。',
  earlyNoteRequired: '提前结算必须在备注里写清楚为什么现在结算。',
} as const;

export const CLAIM_GUIDANCE = {
  rule: '必须写成一句到结算日能被判定为真或假的话。',
  /**
   * The example is generated from the resolve date the reader is choosing, not
   * written down. A hard-coded year becomes a wrong example within months, and
   * an example that is already expired teaches the opposite of the rule.
   */
  good: (resolveDate: string) => `BTC 在 ${resolveDate} 收盘价高于 80,000 美元`,
  bad: 'BTC 会涨',
  why: '“会涨”没有判定标准，结算日无法判断对错，因此不能作为命题。',
} as const;

/** The five regret dimensions, in the order they appear on the review form. */
export const REGRET_LABELS = {
  thesisRegret: {
    label: '判断',
    hint: '方向本身错得有多离谱',
  },
  timingRegret: {
    label: '时机',
    hint: '方向对了，但进场或离场太早／太晚',
  },
  positionRegret: {
    label: '仓位',
    hint: '该重的时候轻，该轻的时候重',
  },
  executionRegret: {
    label: '执行',
    hint: '计划与成交之间的差：滑点、追单、没按纪律走',
  },
  opportunityRegret: {
    label: '机会',
    hint: '同一笔钱本可以放在更好的地方',
  },
} as const;

/**
 * Auth copy.
 *
 * `invalidCredentials` is deliberately vague about which half was wrong: a
 * message that says "no such account" turns the sign-in form into an account
 * enumerator.
 */
export const AUTH = {
  title: '登录',
  body: '邮箱加密码。匿名访客要等到 demo 阶段。',
  email: '邮箱',
  password: '密码',
  passwordHint: '至少 6 位。',
  signIn: '登录',
  signUp: '创建账号',
  working: '处理中…',
  invalidCredentials: '邮箱或密码不正确。',
  invalidEmail: '邮箱格式不正确。',
  passwordTooShort: '密码至少 6 位。',
} as const;

export const UI = {
  appTagline: '冻结预测 · 只追加更新 · 五维复盘',
  newThesis: '新建观点',
  newThesisTitle: '新建观点',
  newThesisBody: '写下一条到结算日能被判定真假的预测。提交后立即冻结。',
  theses: '我的观点',
  signIn: '登录',
  signOut: '退出登录',
  nav: { label: '主导航' },
  loading: '加载中…',
  error: {
    title: '这一页加载失败',
    body: '可能是数据库暂时不可用，或者你的登录状态已过期。',
    retry: '重试',
  },
  emptyTheses: {
    title: '还没有观点',
    body: '写下第一个可被判定真假的预测，它会立刻被冻结，之后只能追加、不能修改。',
    action: '新建观点',
  },
  form: {
    submit: '下一步：确认冻结',
    back: '返回修改',
    confirm: '确认并冻结',
    submitting: '提交中…',
    hydrating: '准备中…',
    optional: '选填',
    invalidationsHint: '一行一条；结算前若触发，视为判断失效。',
    probabilityHint: '1 到 99 之间的整数。不要写 0 或 100 —— 那等于声称确定。',
    /**
     * The boundary is the server's, so the hint names the server's zone. Telling
     * a reader in UTC+8 that "not before tomorrow" is computed in UTC would be
     * accurate and useless; naming the zone is the only honest version.
     */
    resolveAtHint: (timeZone: string) => `不早于明天（按服务器时区 ${timeZone} 计算）。`,
  },
  freeze: {
    title: '确认冻结',
    body: '下面这些内容将被写入数据库并永久冻结。冻结后无法修改或删除，只能追加更新。',
    setByDatabase:
      '提交时间',
    setByDatabaseNote: '由数据库在写入瞬间生成；内容哈希同样由数据库计算。',
    empty: '未填写',
  },
  detail: {
    backToList: '返回列表',
    frozenAt: '冻结于',
    resolveOn: '结算日',
    currentProbability: '当前概率',
    initialProbability: '初始概率',
    target: '目标价',
    priceAtSubmission: '提交时价格',
    invalidations: '失效条件',
    outcome: '结算结果',
    outcomeTrue: '命题为真',
    outcomeFalse: '命题为假',
    settlementTiming: '结算时机',
    /** Only rendered when the settlement happened before the resolve date. */
    earlyBy: (days: number) => `提前 ${days} 天结算`,
    timeline: '事件时间线',
    noEvents: '暂无事件。',
    frozenNotice: '这条记录已冻结，不能修改或删除。下面只能追加。',
    lockedNotice: '当前状态不允许继续追加更新。',
    appendTitle: '追加更新',
    appendHint: '写清楚发生了什么、你为什么还这么判断。概率可以不变。',
    appendSubmit: '追加',
    updateText: '更新内容',
    newProbability: '新概率',
    reason: '原因',
  },
  notFound: {
    title: '找不到这条观点',
    body: '它可能不存在，或者不属于当前账号。',
  },
  outcome: {
    sectionTitle: '结算与取消',
    sectionBody: '两者都不可撤销，写下之前会先让你确认一次。',
    resolveTitle: '结算',
    resolveStep1: '第一步：结果',
    resolveStep2: '确认结算',
    resolveConfirmBody:
      '结算会写入一条永久的结算事件，之后这条观点不能再追加更新，也不能改判。',
    resolveSubmit: '下一步：确认结算',
    resolveFinal: '确认结算，不可撤销',
    resolveWarning: '结算不可撤销。写完就没有回头路，也不能再追加更新。',
    /**
     * Early settlement: settling before the resolve date. Nothing in the database
     * forbids it, but it changes what the number means — the proposition was
     * judged before the moment that was supposed to decide it — so it gets its
     * own step, a required note, and a permanent mark on the record.
     */
    earlyStep: '下一步：确认提前结算',
    earlyTitle: '提前结算',
    earlyBody: (resolveOn: string, days: number) =>
      `结算日是 ${resolveOn}，还没到，还有 ${days} 天。现在结算会记为「提前 ${days} 天结算」，写进记录，并计入准确率统计。`,
    earlyWarning: '提前结算不可撤销，且这条记录会永久标注提前的天数。',
    earlyFinal: '确认提前结算，不可撤销',
    earlyNoteHint: '必填。写清楚是什么让你提前下结论 —— 这条备注是日后复盘时唯一能还原当时判断的依据。',
    trueLabel: '命题为真',
    falseLabel: '命题为假',
    resolutionPrice: '结算价',
    note: '备注',
    cancelTitle: '取消',
    cancelBody: '判断已经失效、或条件不再成立时使用。取消不等于结算，不进入准确率统计。',
    cancelReason: '取消原因',
    cancelReasonHint:
      '必填。取消不计入准确率统计，但这条原因会永久留在记录里 —— 分析页会显示取消的数量和占比。',
    cancelStep2: '确认取消',
    cancelConfirmBody: '取消会写入一条永久的取消事件，之后不能再结算，也不能追加更新。',
    cancelSubmit: '下一步：确认取消',
    cancelFinal: '确认取消，不可撤销',
    cancelWarning: '取消不可撤销。取消之后既不能结算，也不能追加更新。',
    willSave: '将写入',
  },
  review: {
    title: '复盘',
    body: '五个维度各自独立。不适用的维度请选“不适用”，而不是打 0 —— 0 是“一点也不后悔”，那是一个判断，不是一个省略。',
    onlyOnce: '复盘只能创建一次，提交后不能编辑。',
    notApplicable: '不适用',
    scoreSuffix: (value: number) => `${value} / 10`,
    mainReason: '主要原因',
    lesson: '教训',
    redoPlan: '下次怎么做',
    submit: '下一步：确认复盘',
    confirmTitle: '确认复盘',
    confirmBody: '下面这些内容将被保存，且不能编辑或删除。',
    confirm: '确认保存复盘',
    savedTitle: '已复盘',
    savedAt: '复盘于',
    lockedNotice: '已经复盘过了。复盘不能编辑，也不能重做。',
  },
  trades: {
    title: '交易',
    body: '简版流水：一笔成交一行。可以关联到观点，也可以不关联。',
    new: '记一笔交易',
    newTitle: '记一笔交易',
    assetSymbol: '标的代码',
    side: '方向',
    quantity: '数量',
    price: '成交价',
    fees: '手续费',
    currency: '币种',
    tradedAt: '成交时间',
    broker: '券商／交易所',
    notes: '备注',
    linkThesis: '关联观点',
    linkThesisNone: '不关联',
    linkThesisHint: '可选。关联后，这笔交易会出现在该观点的详情页。',
    submit: '保存',
    empty: {
      title: '还没有交易记录',
      body: '记录成交，才能把观点与实际操作对上。',
      action: '记一笔交易',
    },
    linkedThesis: '关联观点',
    noLinkedThesis: '未关联',
    savedNotice: '已保存。',
  },
  filter: {
    label: '按状态筛选',
    all: '全部',
    overdueBanner: (count: number) => `有 ${count} 条观点已到期但还没结算。`,
    overdueTag: '已到期',
    emptyForFilter: '这个状态下没有观点。',
    clear: '清除筛选',
  },
  /**
   * Analysis copy.
   *
   * Written to state facts and refuse conclusions. Nothing here says "you are
   * overconfident": a page that turns four predictions into a verdict about the
   * reader is worse than a page that shows n and stops. The two sample thresholds
   * are named in the copy because a reader is entitled to know why the numbers
   * are being qualified.
   */
  analysis: {
    title: '分析',
    body: '只读你自己的记录。已结算的观点进入准确率统计，取消的和还没结算的都不进入。',

    emptyTitle: '还没有可分析的数据',
    emptyBody:
      '分析建立在已结算的观点上：没有判定真假的记录，就没有可以对照的概率。写一条预测，等它到期结算，这里才会有数字。',
    emptyAction: '新建观点',

    openOnlyTitle: (open: number) => `已结算 0 条，还有 ${open} 条没结果`,
    openOnlyBody:
      '准确率只统计已经有结果的观点。开着的和取消的都不进入打分 —— 否则「还没输」会让分数看起来更好。',

    insufficientTitle: (n: number, threshold: number) =>
      `已结算 ${n} 条，低于 ${threshold} 条`,
    insufficientBody: (threshold: number) =>
      `${threshold} 条以下，一个结果就能让 Brier 分数变动超过不同预测水平之间的真实差距。下面的数字照常列出，但不作为结论；校准表里每一桶都单独标了 n。`,

    activity: {
      title: '记录构成',
      body: '这四个数字要一起看：准确率的分母只是「已结算」，所以取消的数量本身就说明了些什么。',
      settled: '已结算',
      early: '其中提前结算',
      cancelled: '取消',
      overdue: '到期未结算',
      active: '进行中',
      total: (n: number) => `共 ${n} 条记录`,
      earlyNote: '提前结算是已结算的子集，不额外计入分母。',
      cancelledNote: '取消不计入准确率。取消的数量和占比列在这里，是因为它是最方便用来回避坏结果的操作。',
      shareOfTotal: '占全部记录',
    },

    brier: {
      title: 'Brier 分数',
      body: '每个已结算观点取 (概率 − 结果)² 再求平均，概率用冻结那一刻的值。越低越准，0 是完美。',
      primary: '按初始概率',
      secondary: '按最新概率',
      secondaryTag: '次要指标',
      secondaryNote: (updated: number, n: number) =>
        `口径与上面不同：${n} 条里有 ${updated} 条改过概率，其余的两项分数完全一样。改概率是在知道更多信息之后做的，所以这个数字不能和主分数直接比较。`,
      baseline: '50% 基准',
      baselineNote: '永远说 50% 的分数。高于它，说明概率没有带来信息。',
      deltaBetter: (value: string) => `比基准低 ${value}`,
      deltaWorse: (value: string) => `比基准高 ${value}`,
      deltaSame: '与基准相同',
    },

    calibration: {
      title: '校准',
      body: '按冻结时的概率分桶，比较「你说多少」和「实际发生了多少」。这里只列事实，不对你的判断倾向下评语。',
      bucket: '概率区间',
      n: 'n',
      predicted: '平均预测',
      observed: '实际发生',
      gap: '差',
      weak: '样本不足',
      weakNote: (threshold: number) =>
        `n 不到 ${threshold} 的区间标为「样本不足」，不给趋势判断，也不连成曲线。`,
      noData: '—',
    },

    regret: {
      title: '后悔值',
      body: '五个维度分开平均。「不适用」不计入，所以每个维度各有自己的 n，不能互相比较。',
      dimension: '维度',
      mean: '平均',
      n: 'n',
      none: '还没有任何维度被打分。',
    },

    market: {
      title: '按市场',
      body: '每个市场各自的 n 和 Brier 分数。n 小的分组不要单独解读。',
      market: '市场',
    },

    period: {
      title: '按周期',
      body: '按提交月份分组。看的是「同一个我，在不同时期」的水平，不是市场变了多少。',
      month: '月份',
    },

    trades: {
      title: '交易',
      body: '只统计笔数，不算盈亏：简版流水没有仓位成本基准，任何盈亏数字都会是编出来的。',
      total: '成交笔数',
      linked: '已关联观点',
      unlinked: '未关联',
    },
  },
} as const;

export function errorMessage(code: DomainErrorCode): string {
  return ERROR_COPY[code] ?? ERROR_COPY.unknown;
}
