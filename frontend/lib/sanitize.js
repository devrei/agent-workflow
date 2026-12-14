const RULES = [
  ["email addresses", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]"],
  ["web links", /\b(?:https?:\/\/|www\.)[^\s<>{}\[\]]+/gi, "[link]"],
  ["API keys or tokens", /\bBearer\s+[A-Z0-9._~+/-]{12,}={0,2}/gi, "[secret]"],
  ["API keys or tokens", /\b(?:api[_ -]?key|token|secret)\s*[:=]\s*[^\s,;.!?]+/gi, "[secret]"],
  ["API keys or tokens", /\b(?:sk-[A-Z0-9_-]{12,}|gh[pousr]_[A-Z0-9]{20,}|AIza[A-Z0-9_-]{20,})\b/gi, "[secret]"],
  ["phone numbers", /(?<!\w)\+\d{1,3}(?:[\s().-]*\d){7,14}(?!\w)/g, "[phone]"],
  ["phone numbers", /(?<!\w)(?:\+?1[\s.-]?)?(?:\([2-9]\d{2}\)|[2-9]\d{2})[\s.-]?[2-9]\d{2}[\s.-]?\d{4}(?!\w)/g, "[phone]"],
  ["common explicit language", /\b(?:fuck(?:ed|er|ers|ing)?|shit(?:ting|ty)?|bitch(?:es|y)?|assholes?|bastards?|damn(?:ed|it)?)\b/gi, "[language]"],
];
const CARD_CANDIDATE = /\b(?:\d[ -]?){12,18}\d\b/g;

function passesLuhn(value) {
  const digits = [...value.replace(/\D/g, "")].map(Number);
  if (digits.length < 13 || digits.length > 19) return false;
  const parity = digits.length % 2;
  const total = digits.reduce((sum, original, index) => {
    let digit = original;
    if (index % 2 === parity) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    return sum + digit;
  }, 0);
  return total % 10 === 0;
}

export function sanitizeUserInput(value) {
  const categories = new Set();
  let text = value;
  for (const [category, pattern, replacement] of RULES) {
    text = text.replace(pattern, () => {
      categories.add(category);
      return replacement;
    });
  }
  text = text.replace(CARD_CANDIDATE, (candidate) => {
    if (!passesLuhn(candidate)) return candidate;
    categories.add("payment-card numbers");
    return "[card]";
  });
  return { text, categories: [...categories] };
}
