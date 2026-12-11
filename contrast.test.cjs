const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { themes } = require('./package.json').logseq;

const styles = Object.fromEntries(themes.map(({ mode, url }) => [
  mode, fs.readFileSync(path.resolve(__dirname, url), 'utf8').replace(/\r\n/g, '\n')
]));

test('standalone themes share the same layout and editor rules', () => {
  function shared(css) {
    const start = css.indexOf('/* --- Shared rules');
    assert.ok(start >= 0, 'Missing shared rules section');
    return css.slice(css.indexOf('\n', start)).trim();
  }
  assert.equal(shared(styles.light), shared(styles.dark));
});

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const n = parseInt(pair, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const [mode, source] of Object.entries(styles)) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const colors = new Map();
  for (const [, name, value] of css.matchAll(/--([\w-]+):\s*([^;!]+)/g)) {
    colors.set(name, value.trim());
  }

  function brightness(name) {
    const value = colors.get(name);
    assert.ok(value, 'Missing --' + name);
    const alias = value.match(/^var\(--([\w-]+)\)$/);
    return luminance(alias ? colors.get(alias[1]) : value);
  }

  // Read the foreground actually assigned to each selector, including grouped rules.
  const text = new Map();
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const color = body.match(/(?:^|;)\s*color:\s*var\(--([\w-]+)\)/);
    if (color) {
      for (const selector of selectors.split(',')) text.set(selector.trim(), color[1]);
    }
  }

  function check(selector, background) {
    test(mode + ' contrast for ' + selector, () => {
      assert.ok(text.has(selector), 'Missing color rule for ' + selector);
      const a = brightness(text.get(selector));
      const b = brightness(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, 'Expected 4.5:1 or higher, got ' + ratio.toFixed(2));
    });
  }

  for (const token of ['comment', 'keyword', 'string', 'string-2', 'number', 'atom', 'def', 'property']) {
    check('.CodeMirror .cm-' + token, 'biolume-code-bg');
  }
  for (const marker of ['TODO', 'LATER', 'DOING', 'NOW', 'WAITING']) {
    check('.block-marker.' + marker, 'ls-primary-background-color');
  }
}
