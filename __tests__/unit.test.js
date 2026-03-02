/**
 * PageMind AI — Unit Tests
 * Tests pure logic functions extracted from popup.js and background.js
 */

// ─── Helpers extracted from popup.js ─────────────────────────────────────────

function pdec(s) {
  return s.replace(/\\(\\|n|r|t|\d{3}|.)/g, (_, c) => {
    if (c === "\\") return "\\";
    if (c === "n" || c === "r") return " ";
    if (c === "t") return " ";
    if (/^\d{3}$/.test(c)) return String.fromCharCode(parseInt(c, 8));
    return c;
  });
}

function parseCMap(cmapText, map) {
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfcharRe.exec(cmapText)) !== null) {
    for (const [, src, dst] of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const code = parseInt(src, 16);
      let uni = "";
      for (let i = 0; i < dst.length; i += 4)
        uni += String.fromCodePoint(parseInt(dst.slice(i, i + 4), 16) || 0x20);
      if (uni) map.set(code, uni);
    }
  }
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(cmapText)) !== null) {
    for (const [, s, e, d] of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const start = parseInt(s, 16), end = parseInt(e, 16), dst = parseInt(d, 16);
      for (let i = 0; i <= end - start; i++)
        map.set(start + i, String.fromCodePoint(dst + i));
    }
  }
}

function parsePdfContentStream(content, toUnicode) {
  const decodeHex = (hex) => {
    const step = hex.length % 4 === 0 && hex.length >= 4 ? 4 : 2;
    let t = "";
    for (let i = 0; i < hex.length; i += step) {
      const code = parseInt(hex.slice(i, i + step), 16);
      t += toUnicode?.get(code) ?? (code >= 0x20 ? String.fromCodePoint(code) : "");
    }
    return t;
  };

  const TOK = /\[([^\]]*)\]\s*TJ|\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj|<([0-9a-fA-F]{2,})>\s*Tj|([-\d.]+)\s+([-\d.]+)\s+T[dD]|[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+([-\d.]+)\s+([-\d.]+)\s+Tm|T\*/g;

  let out = "";
  for (const blk of (content.match(/BT[\s\S]*?ET/g) || [])) {
    let s = "";
    let tmY = null;
    for (const m of blk.matchAll(TOK)) {
      if (m[1] !== undefined) {
        for (const it of (m[1].match(/<[0-9a-fA-F]+>|\([^)]*\)|[-\d.]+/g) || [])) {
          if (it[0] === "<") s += decodeHex(it.slice(1, -1));
          else if (it[0] === "(") s += pdec(it.slice(1, -1));
          else if (parseFloat(it) < -100 && !/[ \n]$/.test(s)) s += " ";
        }
      } else if (m[2] !== undefined) {
        s += pdec(m[2]);
      } else if (m[3] !== undefined) {
        s += decodeHex(m[3]);
      } else if (m[4] !== undefined) {
        const x = parseFloat(m[4]), y = parseFloat(m[5]);
        if (Math.abs(y) > 0.1) {
          s = s.trimEnd() + "\n";
        } else if (x > 1 && !/[ \n]$/.test(s)) {
          s += " ";
        }
      } else if (m[6] !== undefined) {
        const y = parseFloat(m[7]);
        if (tmY !== null && Math.abs(y - tmY) > 2) {
          s = s.trimEnd() + "\n";
        } else if (s.length && !/[ \n]$/.test(s)) {
          s += " ";
        }
        tmY = y;
      } else {
        s = s.trimEnd() + "\n";
      }
    }
    out += s.trim() + "\n";
  }
  return out;
}

function buildMailto(addr, subject, body) {
  const params = [];
  if (subject) params.push("subject=" + encodeURIComponent(subject));
  if (body)    params.push("body="    + encodeURIComponent(body));
  return `mailto:${encodeURIComponent(addr)}` + (params.length ? "?" + params.join("&") : "");
}

// ─── manifest.json integrity ──────────────────────────────────────────────────

const fs   = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("manifest.json", () => {
  test("is manifest_version 3", () => {
    expect(manifest.manifest_version).toBe(3);
  });
  test("has required fields", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.action.default_popup).toBe("popup.html");
    expect(manifest.background.service_worker).toBe("background.js");
  });
  test("declares required permissions", () => {
    expect(manifest.permissions).toContain("activeTab");
    expect(manifest.permissions).toContain("storage");
    expect(manifest.permissions).toContain("scripting");
  });
  test("has Anthropic and Hunter host permissions", () => {
    expect(manifest.host_permissions).toContain("https://api.anthropic.com/*");
    expect(manifest.host_permissions).toContain("https://api.hunter.io/*");
  });
  test("all referenced files exist", () => {
    const files = [
      manifest.action.default_popup,
      manifest.background.service_worker,
      ...(manifest.content_scripts || []).flatMap(cs => cs.js || []),
      "icons/icon16.png", "icons/icon48.png", "icons/icon128.png",
    ];
    for (const f of files) {
      expect(fs.existsSync(path.join(ROOT, f))).toBe(true);
    }
  });
});

describe("pdec()", () => {
  test("decodes octal escapes", () => {
    expect(pdec("\\101")).toBe("A");     // \101 = 65 = 'A'
    expect(pdec("\\110\\145\\154\\154\\157")).toBe("Hello");
  });
  test("decodes newline/tab escapes to spaces", () => {
    expect(pdec("hello\\nworld")).toBe("hello world");
    expect(pdec("a\\tb")).toBe("a b");
  });
  test("decodes escaped backslash", () => {
    expect(pdec("C:\\\\path")).toBe("C:\\path");
  });
  test("passes through normal strings unchanged", () => {
    expect(pdec("Hello World")).toBe("Hello World");
  });
});

describe("parseCMap()", () => {
  test("parses beginbfchar mappings", () => {
    const cmap = `
      beginbfchar
      <0036> <0053>
      <002B> <0048>
      <003A> <0057>
      endbfchar
    `;
    const map = new Map();
    parseCMap(cmap, map);
    expect(map.get(0x36)).toBe("S");
    expect(map.get(0x2B)).toBe("H");
    expect(map.get(0x3A)).toBe("W");
  });

  test("parses beginbfrange mappings", () => {
    const cmap = `
      beginbfrange
      <0041> <005A> <0041>
      endbfrange
    `;
    const map = new Map();
    parseCMap(cmap, map);
    // A-Z identity range
    expect(map.get(0x41)).toBe("A");
    expect(map.get(0x5A)).toBe("Z");
    expect(map.get(0x4D)).toBe("M");
  });

  test("handles multiple bfchar sections", () => {
    const cmap = `
      beginbfchar
      <0001> <0020>
      endbfchar
      beginbfchar
      <0002> <0041>
      endbfchar
    `;
    const map = new Map();
    parseCMap(cmap, map);
    expect(map.get(1)).toBe(" ");
    expect(map.get(2)).toBe("A");
  });

  test("ignores malformed lines without crashing", () => {
    const cmap = `beginbfchar\ngarbage line\n<0041> <0041>\nendbfchar`;
    const map = new Map();
    expect(() => parseCMap(cmap, map)).not.toThrow();
    expect(map.get(0x41)).toBe("A");
  });
});

describe("parsePdfContentStream()", () => {
  test("decodes (string) Tj with standard encoding", () => {
    const content = "BT (Hello World) Tj ET";
    expect(parsePdfContentStream(content, null).trim()).toBe("Hello World");
  });

  test("decodes [array] TJ with multiple strings", () => {
    const content = "BT [(Hello) ( ) (World)] TJ ET";
    expect(parsePdfContentStream(content, null).trim()).toBe("Hello World");
  });

  test("decodes <hex> Tj using ToUnicode map", () => {
    const toUnicode = new Map([[0x0053, "S"], [0x0048, "H"], [0x0057, "W"]]);
    const content = "BT <0053> Tj <0048> Tj <0057> Tj ET";
    expect(parsePdfContentStream(content, toUnicode).trim()).toBe("SHW");
  });

  test("inserts word space for large negative TJ kerning", () => {
    const toUnicode = new Map([[0x0048, "H"], [0x0069, "i"]]);
    // -150 gap between Hi and !
    const content = "BT [<0048><0069> -150 <0021>] TJ ET";
    const result = parsePdfContentStream(content, toUnicode).trim();
    expect(result).toBe("Hi !");
  });

  test("does NOT insert space for small TJ kerning (< 100)", () => {
    const toUnicode = new Map([[0x0041, "A"], [0x0042, "B"]]);
    const content = "BT [<0041> -30 <0042>] TJ ET";
    expect(parsePdfContentStream(content, toUnicode).trim()).toBe("AB");
  });

  test("inserts newline for vertical Td movement", () => {
    const content = "BT (Line1) Tj 0 -14 Td (Line2) Tj ET";
    const result = parsePdfContentStream(content, null);
    expect(result).toContain("Line1");
    expect(result).toContain("Line2");
    const lines = result.trim().split("\n").filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(2);
  });

  test("inserts space for horizontal Td gap", () => {
    const content = "BT (Hello) Tj 20 0 Td (World) Tj ET";
    expect(parsePdfContentStream(content, null).trim()).toBe("Hello World");
  });

  test("handles multiple BT/ET blocks", () => {
    const content = "BT (Block1) Tj ET\nBT (Block2) Tj ET";
    const result = parsePdfContentStream(content, null);
    expect(result).toContain("Block1");
    expect(result).toContain("Block2");
  });

  test("returns empty string for content with no BT/ET", () => {
    expect(parsePdfContentStream("no pdf operators here", null).trim()).toBe("");
  });
});

describe("buildMailto()", () => {
  test("builds basic mailto with subject and body", () => {
    const url = buildMailto("test@example.com", "Hello", "World");
    expect(url).toContain("mailto:test%40example.com");
    expect(url).toContain("subject=Hello");
    expect(url).toContain("body=World");
  });

  test("encodes spaces as %20 (not +)", () => {
    const url = buildMailto("a@b.com", "Hi there", "How are you today");
    expect(url).not.toContain("+");
    expect(url).toContain("%20");
  });

  test("works with no subject or body", () => {
    const url = buildMailto("x@y.com", "", "");
    expect(url).toBe("mailto:x%40y.com");
  });

  test("encodes special characters in body", () => {
    const url = buildMailto("a@b.com", "Test", "Hello & welcome!\nLine 2");
    expect(url).toContain("%26");  // &
    expect(url).toContain("%0A");  // newline
  });
});

describe("file integrity", () => {
  const requiredFiles = ["popup.js", "popup.html", "background.js", "content.js", "manifest.json"];
  for (const f of requiredFiles) {
    test(`${f} exists and is non-empty`, () => {
      const fullPath = path.join(ROOT, f);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(100);
    });
  }

  test("popup.html references popup.js", () => {
    const html = fs.readFileSync(path.join(ROOT, "popup.html"), "utf8");
    expect(html).toContain("popup.js");
  });

  test("popup.html references popup.css or has style tag", () => {
    const html = fs.readFileSync(path.join(ROOT, "popup.html"), "utf8");
    expect(html.includes("<style") || html.includes(".css")).toBe(true);
  });

  test("background.js exports no require() calls (MV3 service worker)", () => {
    const src = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
    expect(src).not.toMatch(/\brequire\s*\(/);
  });

  test("content.js does not use chrome.storage (not allowed in content scripts)", () => {
    const src = fs.readFileSync(path.join(ROOT, "content.js"), "utf8");
    expect(src).not.toContain("chrome.storage");
  });
});
