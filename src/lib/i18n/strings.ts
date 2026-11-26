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

export const VALIDATION = {
  required: (label: string) => `${label}不能为空。`,
  probabilityRange: '概率必须是 1 到 99 之间的整数。',
  resolveAtMinimum: '结算日不能早于明天。',
  resolveAtMissing: '请选择一个结算日。',
  notANumber: (label: string) => `${label}必须是数字。`,
  negative: (label: string) => `${label}不能是负数。`,
  directionInvalid: '方向只能是看涨、看跌或中性。',
} as const;

export const CLAIM_GUIDANCE = {
  rule: '必须写成一句到结算日能被判定为真或假的话。',
  good: 'BTC 在 2026-06-30 收盘价高于 80,000 美元',
  bad: 'BTC 会涨',
  why: '“会涨”没有判定标准，结算日无法判断对错，因此不能作为命题。',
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
    optional: '选填',
    invalidationsHint: '一行一条；结算前若触发，视为判断失效。',
    probabilityHint: '1 到 99 之间的整数。不要写 0 或 100 —— 那等于声称确定。',
    resolveAtHint: '不早于明天。',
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
} as const;

export function errorMessage(code: DomainErrorCode): string {
  return ERROR_COPY[code] ?? ERROR_COPY.unknown;
}
