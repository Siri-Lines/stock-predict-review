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
    trueLabel: '命题为真',
    falseLabel: '命题为假',
    resolutionPrice: '结算价',
    note: '备注',
    cancelTitle: '取消',
    cancelBody: '判断已经失效、或条件不再成立时使用。取消不等于结算，不进入准确率统计。',
    cancelReason: '取消原因',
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
    overdueTag: '已到期 · 待结算',
    emptyForFilter: '这个状态下没有观点。',
    clear: '清除筛选',
  },
} as const;

export function errorMessage(code: DomainErrorCode): string {
  return ERROR_COPY[code] ?? ERROR_COPY.unknown;
}
