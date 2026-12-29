const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

function toSuperscript(expr: string): string {
  const trimmed = expr.trim();
  if (!trimmed) return '';
  let out = '';
  for (const ch of trimmed) {
    const mapped = SUPERSCRIPT_MAP[ch];
    if (!mapped) return `^(${trimmed})`;
    out += mapped;
  }
  return out;
}

/**
 * Converts stray LaTeX math delimiters and commands ($...$, ^2, \times, \frac, \sqrt)
 * into clean, readable Unicode typography for students.
 */
export function formatReadableMath(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = String(raw);

  // Strip display/inline LaTeX wrappers while preserving inner expression
  text = text
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\\\[([\s\S]*?)\\\]/g, '$1')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$1')
    .replace(/(^|[^\\])\$([^$\n]+?)\$/g, '$1$2')
    .replace(/\\\$/g, '$');

  // Remove \text{...}, \mathrm{...}, \mathbf{...} wrappers
  text = text.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, '$1');

  // Convert simple \frac{a}{b} -> a/b or (a)/(b)
  for (let i = 0; i < 3; i++) {
    text = text.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_m, num: string, den: string) => {
      const n = num.trim();
      const d = den.trim();
      const wrapN = /[+\-\s]/.test(n) ? `(${n})` : n;
      const wrapD = /[+\-\s]/.test(d) ? `(${d})` : d;
      return `${wrapN}/${wrapD}`;
    });
  }

  // Convert \sqrt{x} -> √x or √(x)
  text = text.replace(/\\sqrt\{([^{}]+)\}/g, (_m, inner: string) => {
    const clean = inner.trim();
    return clean.length <= 2 && /^[a-zA-Z0-9]+$/.test(clean) ? `√${clean}` : `√(${clean})`;
  });

  // Replace common LaTeX operator commands with clean Unicode symbols
  text = text
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\div\b/g, '÷')
    .replace(/\\pm\b/g, '±')
    .replace(/\\leq?\b/g, '≤')
    .replace(/\\geq?\b/g, '≥')
    .replace(/\\neq?\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\degree\b|\^\\circ\b/g, '°')
    .replace(/\\(?:Rightarrow|implies)\b/g, '⇒')
    .replace(/\\(?:rightarrow|to)\b/g, '→')
    .replace(/\\left|\\right/g, '')
    .replace(/\\,/g, ' ');

  // Convert exponents like ^{2}, ^{-1}, ^2, ^3 into clean Unicode superscripts
  text = text.replace(/\^\{([0-9+\-=()ni\s]+)\}/g, (_m, exp: string) => toSuperscript(exp));
  text = text.replace(/\^([0-9n])(?![0-9])/g, (_m, exp: string) => toSuperscript(exp));

  // Clean up any leftover lone $ symbols around math
  text = text.replace(/\$(?=[a-zA-Z0-9(\-+])/g, '').replace(/(?<=[a-zA-Z0-9).])\$/g, '');

  return text;
}
