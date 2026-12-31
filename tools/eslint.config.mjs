// Yalnız gerçek hatayı arar: tanımsız ad, iki kez yazılan anahtar, sabite atama. Biçim denetlemez.
// Neden: 31 Aralık 2026'da seyrek çalışan bir dalda tanımsız ad bütün analizi durduruyordu; testler o dala hiç girmemişti.
const ad = s => Object.fromEntries(s.split(' ').map(x => [x, 'readonly']));
export default [{
  files: ['**/*.js', '**/*.mjs'], ignores: ['**/vendor/**', '**/dist/**', '**/node_modules/**'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: ad('window document navigator location history localStorage sessionStorage self caches clients fetch Request Response Headers URL URLSearchParams Blob File FileReader FormData Worker WebSocket MessageChannel BroadcastChannel Event CustomEvent MouseEvent KeyboardEvent DragEvent ClipboardItem DataTransfer DOMParser XMLSerializer Node Element HTMLElement SVGElement MutationObserver ResizeObserver IntersectionObserver Image AbortController AbortSignal ReadableStream WritableStream TransformStream DecompressionStream CompressionStream TextEncoder TextDecoder performance crypto atob btoa console alert confirm prompt matchMedia getComputedStyle getSelection requestAnimationFrame cancelAnimationFrame requestIdleCallback setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask structuredClone addEventListener removeEventListener postMessage importScripts innerWidth innerHeight scrollTo scrollY open close print CSS CSSStyleSheet process Buffer global globalThis require module exports __dirname __filename WebAssembly acquireVsCodeApi') },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  rules: { 'no-undef': 'error', 'no-dupe-keys': 'error', 'no-const-assign': 'error', 'no-unsafe-negation': 'error', 'no-dupe-args': 'error' }
}];
