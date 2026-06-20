// Centralised, fully-localised mapping of every auth error the backend (and the
// browser) can produce during sign-in / sign-up / verification into friendly,
// branded toast copy. Keeps Login.tsx and OAuthCallback.tsx free of ad-hoc
// `err.message || fallback` strings and guarantees RU + EN coverage.

export type Lang = 'ru' | 'en'

interface Msg {
  ru: string
  en: string
}

// Keys are the backend `detail` strings, lower-cased. The same canonical copy is
// returned regardless of which language the backend happened to emit.
const MESSAGES: Record<string, Msg> = {
  // --- Login / credentials ---
  'invalid email or password': {
    ru: 'Неверный email или пароль',
    en: 'Invalid email or password',
  },
  'account is blocked': {
    ru: 'Аккаунт заблокирован. Обратитесь в поддержку.',
    en: 'Your account is blocked. Please contact support.',
  },
  'email not verified': {
    ru: 'Email не подтверждён. Введите код из письма.',
    en: 'Email is not verified. Enter the code from the email.',
  },

  // --- Registration ---
  'этот email уже зарегистрирован. войдите или восстановите пароль.': {
    ru: 'Этот email уже зарегистрирован. Войдите или восстановите пароль.',
    en: 'This email is already registered. Sign in or reset your password.',
  },
  'некорректный email': {
    ru: 'Введите корректный email',
    en: 'Enter a valid email address',
  },
  'некорректный никнейм': {
    ru: 'Некорректный никнейм: 3–30 символов, только a-z, 0-9, _',
    en: 'Invalid username: 3–30 characters, only a-z, 0-9, _',
  },
  'username already taken': {
    ru: 'Этот никнейм уже занят',
    en: 'This username is already taken',
  },
  'пароль должен быть минимум 8 символов': {
    ru: 'Пароль должен быть минимум 8 символов',
    en: 'Password must be at least 8 characters long',
  },
  'пароль должен содержать хотя бы одну букву': {
    ru: 'Пароль должен содержать хотя бы одну букву',
    en: 'Password must contain at least one letter',
  },
  'пароль должен содержать хотя бы одну цифру': {
    ru: 'Пароль должен содержать хотя бы одну цифру',
    en: 'Password must contain at least one digit',
  },
  'необходимо принять документы для регистрации': {
    ru: 'Для регистрации необходимо принять документы',
    en: 'You must accept the documents to register',
  },

  // --- Verification code ---
  'invalid code': {
    ru: 'Неверный код подтверждения',
    en: 'Invalid verification code',
  },
  'user not found': {
    ru: 'Пользователь с таким email не найден',
    en: 'No account found with this email',
  },
  'already verified': {
    ru: 'Email уже подтверждён — просто войдите',
    en: 'Email is already verified — just sign in',
  },

  // --- Captcha ---
  'подтвердите, что вы не робот': {
    ru: 'Подтвердите, что вы не робот',
    en: 'Please confirm that you are not a robot',
  },
  'капча не пройдена': {
    ru: 'Проверка капчи не пройдена. Попробуйте ещё раз.',
    en: 'Captcha check failed. Please try again.',
  },
  'не удалось проверить капчу': {
    ru: 'Не удалось проверить капчу. Попробуйте ещё раз.',
    en: 'Could not verify the captcha. Please try again.',
  },
  'сервис проверки капчи недоступен': {
    ru: 'Сервис проверки капчи временно недоступен',
    en: 'The captcha service is temporarily unavailable',
  },

  // --- Rate limiting ---
  'too many requests, try again later': {
    ru: 'Слишком много запросов. Подождите немного и попробуйте снова.',
    en: 'Too many requests. Please wait a moment and try again.',
  },
  'too many attempts, try again later': {
    ru: 'Слишком много попыток. Подождите немного и попробуйте снова.',
    en: 'Too many attempts. Please wait a moment and try again.',
  },

  // --- OAuth: Telegram ---
  'invalid telegram auth data': {
    ru: 'Не удалось войти через Telegram. Попробуйте ещё раз.',
    en: 'Telegram sign-in failed. Please try again.',
  },
  'telegram auth failed': {
    ru: 'Не удалось войти через Telegram. Попробуйте ещё раз.',
    en: 'Telegram sign-in failed. Please try again.',
  },
  'no telegram auth data received': {
    ru: 'Не получены данные Telegram. Попробуйте войти ещё раз.',
    en: 'No Telegram data received. Please try signing in again.',
  },

  // --- OAuth: hh.ru ---
  'failed to authenticate with hh.ru': {
    ru: 'Не удалось войти через hh.ru. Попробуйте ещё раз.',
    en: 'Could not sign in with hh.ru. Please try again.',
  },
  'failed to get hh.ru user info': {
    ru: 'Не удалось получить данные с hh.ru. Попробуйте ещё раз.',
    en: 'Could not fetch your hh.ru profile. Please try again.',
  },
  'hh.ru api timeout': {
    ru: 'hh.ru не отвечает. Попробуйте позже.',
    en: 'hh.ru is not responding. Please try again later.',
  },
  'hh auth failed': {
    ru: 'Не удалось войти через hh.ru. Попробуйте ещё раз.',
    en: 'Could not sign in with hh.ru. Please try again.',
  },
  'no authorization code received': {
    ru: 'Не получен код авторизации. Попробуйте войти ещё раз.',
    en: 'No authorization code received. Please try signing in again.',
  },

  // --- Generic per-flow fallbacks emitted by the API client ---
  'registration failed': {
    ru: 'Не удалось зарегистрироваться. Попробуйте ещё раз.',
    en: 'Registration failed. Please try again.',
  },
  'login failed': {
    ru: 'Не удалось войти. Попробуйте ещё раз.',
    en: 'Sign-in failed. Please try again.',
  },
  'verification failed': {
    ru: 'Не удалось подтвердить код. Попробуйте ещё раз.',
    en: 'Verification failed. Please try again.',
  },
  'failed to resend code': {
    ru: 'Не удалось отправить код повторно. Попробуйте позже.',
    en: 'Could not resend the code. Please try again later.',
  },
  'authentication failed': {
    ru: 'Не удалось выполнить вход. Попробуйте ещё раз.',
    en: 'Authentication failed. Please try again.',
  },
  'not authenticated': {
    ru: 'Сессия истекла. Войдите снова.',
    en: 'Your session has expired. Please sign in again.',
  },
}

const NETWORK: Msg = {
  ru: 'Нет соединения с сервером. Проверьте интернет и попробуйте снова.',
  en: 'No connection to the server. Check your internet and try again.',
}

const SERVER: Msg = {
  ru: 'Сервер временно недоступен. Попробуйте позже.',
  en: 'The server is temporarily unavailable. Please try again later.',
}

const GENERIC: Msg = {
  ru: 'Что-то пошло не так. Попробуйте ещё раз.',
  en: 'Something went wrong. Please try again.',
}

function rawMessage(err: unknown): string {
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message
    if (typeof m === 'string') return m
  }
  return ''
}

// fetch() rejects with a TypeError when the network is down / CORS-blocked.
function isNetworkError(err: unknown, msg: string): boolean {
  if (err instanceof TypeError) return true
  return /failed to fetch|networkerror|load failed|fetch failed/i.test(msg)
}

// A non-JSON body (502/504 HTML, gateway pages) makes response.json() throw.
function isServerHiccup(err: unknown, msg: string): boolean {
  if (err instanceof SyntaxError) return true
  return /unexpected token|in json|is not valid json/i.test(msg)
}

/** Translate any auth error into branded, localised, user-facing copy. */
export function mapAuthError(err: unknown, lang: Lang): string {
  const msg = rawMessage(err).trim()
  if (isNetworkError(err, msg)) return NETWORK[lang]
  if (isServerHiccup(err, msg)) return SERVER[lang]
  if (!msg) return GENERIC[lang]

  const hit = MESSAGES[msg.toLowerCase()]
  if (hit) return hit[lang]

  // Unknown detail: surface it only if its language matches the UI language,
  // otherwise fall back to a generic branded message (never show RU copy to an
  // EN user, or vice versa).
  const looksCyrillic = /[а-яё]/i.test(msg)
  if (lang === 'ru' && looksCyrillic) return msg
  if (lang === 'en' && !looksCyrillic) return msg
  return GENERIC[lang]
}
