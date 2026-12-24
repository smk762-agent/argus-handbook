import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { deflateSync, gzipSync } from "node:zlib";

import { gateDenylist, imageOpsecFindings, opsecFindings, parseDenylist } from "./docsOpsec";

describe("opsecFindings", () => {
  it("passes placeholders, loopback and container paths", () => {
    const ok = [
      "COMFYUI_URL=http://<GPU_HOST>:8188",
      "curl http://localhost:8101/health and http://127.0.0.1:11434",
      "mount the models at /data/models or ~/models",
      "the doc range 192.0.2.10 and version 10.4.1",
    ].join("\n");
    expect(opsecFindings(ok, [])).toEqual([]);
  });

  it("refuses private, CGNAT and link-local addresses", () => {
    const rules = opsecFindings("10.0.0.5 172.20.1.1 192.168.200.20 100.70.0.1 169.254.1.1 fe80::1 fd12:3456::1", []).map(
      (f) => f.rule,
    );
    expect(rules).toEqual(["private-ip", "private-ip", "private-ip", "private-ip", "link-local", "private-ip", "link-local"]);
  });

  it("refuses home and host-mount paths and emails, with the line", () => {
    const found = opsecFindings("ok\nsee /home/alice/models\n(/mnt/nas/photos)\nmail someone@realmail.net", []);
    expect(found.map((f) => [f.rule, f.line])).toEqual([
      ["home-path", 2],
      ["server-path", 3],
      ["email", 4],
    ]);
  });

  it("refuses a home or host-mount path whatever punctuation comes before it", () => {
    for (const text of ["file:///home/alice/x", "PATH=$PATH:/home/alice/bin", "a:/home/alice", "[/mnt/tank]", "<code>/mnt/tank</code>", ">/srv/host", "source=a,/srv/host", "./x:/mnt/disk1"]) {
      expect(opsecFindings(text, []).map((f) => f.rule), text).toHaveLength(1);
    }
    for (const text of ["/data/mnt/models", "/app/home/x", "https://example.org/srv/x", "~/models"]) expect(opsecFindings(text, []), text).toEqual([]);
  });

  // Audit pack-argus-handbook-c6df940265: Windows paths ignore case and take either slash, or an escaped backslash.
  it("refuses a Windows home path in any case, with either slash", () => {
    for (const text of ["C:\\Users\\alice", "c:\\users\\alice", "C:\\USERS\\alice", "C:/Users/alice", "C:\\\\Users\\\\alice", '{"p": "d:\\\\users\\\\alice"}']) {
      expect(opsecFindings(text, []).map((f) => f.rule), text).toEqual(["home-path"]);
    }
    for (const text of ["C:\\Program Files\\x", "C:\\Users\\", "%USERPROFILE%\\models"]) expect(opsecFindings(text, []), text).toEqual([]);
  });

  it("lets reserved example domains through (RFC 2606 / 6761)", () => {
    const text = "UA argus-quarry/0.1 (you@example.com), a@b.example.org, c@host.test, d@x.invalid, e@localhost.localhost";
    expect(opsecFindings(text, [])).toEqual([]);
    expect(opsecFindings("f@notexample.com", []).map((x) => x.rule)).toEqual(["email"]);
  });

  it("reports a denylist hit without echoing the term", () => {
    const found = opsecFindings("the Secret-Host box", parseDenylist(" secret-host ,\n\n"));
    expect(found).toEqual([{ rule: "denylist", match: "denylist entry #1", line: 1 }]);
  });

  // Audit pack-argus-handbook-6ad7fc7dc9: a path or email that contains a denylist term must not repeat it.
  it("redacts a denylist term inside another rule's match", () => {
    const found = opsecFindings("/home/alice/notes and /home/bob/notes and ada@alice.com", ["alice"]);
    expect(found.map((f) => f.rule)).toEqual(["home-path", "home-path", "email", "denylist"]);
    expect(found.map((f) => f.match)).toEqual([
      "<redacted: denylist entry #1>",
      "/home/bob",
      "<redacted: denylist entry #1>",
      "denylist entry #1",
    ]);
    expect(JSON.stringify(found)).not.toContain("alice");
  });

  // Audit pack-argus-handbook-ae2ed19917: no default denylist, so a caller can't drop it and pass private terms.
  it("refuses to run without a denylist", () => {
    // @ts-expect-error the denylist is required
    expect(() => opsecFindings("the Secret-Host box")).toThrow(/denylist/);
    // @ts-expect-error the denylist is required
    expect(() => imageOpsecFindings("a.svg", Buffer.from("<svg/>"))).toThrow(/denylist/);
  });
});

describe("gateDenylist", () => {
  it("refuses to run without the denylist in GitHub Actions", () => {
    expect(() => gateDenylist({ GITHUB_ACTIONS: "true", CI: "true" })).toThrow(/DOCS_OPSEC_DENYLIST/);
    expect(() => gateDenylist({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST: " ,\n" })).toThrow(/DOCS_OPSEC_DENYLIST/);
  });

  it("runs on the built-in patterns alone only when ci.yml says the pull request gets no secrets", () => {
    const denylist = gateDenylist({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST: "", DOCS_OPSEC_NO_SECRETS: "true" });
    expect(denylist).toEqual([]);
    expect(opsecFindings("ssh 192.168.1.20", denylist).map((f) => f.rule)).toEqual(["private-ip"]);
    // What the expression in ci.yml gives on a push or this repo's own pull request.
    for (const flag of ["false", ""]) {
      expect(() => gateDenylist({ GITHUB_ACTIONS: "true", DOCS_OPSEC_NO_SECRETS: flag }), flag).toThrow(/DOCS_OPSEC_DENYLIST/);
    }
  });

  it("returns the parsed list there, and allows an empty one elsewhere", () => {
    expect(gateDenylist({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST: "a, b" })).toEqual(["a", "b"]);
    expect(gateDenylist({})).toEqual([]);
    expect(gateDenylist({ CI: "true" })).toEqual([]);
  });
});

// The gate itself: every published docs source must pass, the package docs
// imported under src/content/packages included. CI supplies the
// private denylist as the DOCS_OPSEC_DENYLIST secret, and the gate fails in
// GitHub Actions without it (gateDenylist), rather than passing on an empty list. Only a fork's or
// Dependabot's pull request, which gets no secrets, runs on the built-in patterns alone.
// web/public is served verbatim (icons, the manifest, _redirects, the imported package images), so it is gated too.
const ROOT = join(__dirname, "..");
const PUBLISHED = [join(ROOT, "app"), join(ROOT, "content"), join(ROOT, "..", "public")];

/**
 * How the gate reads a file under a published tree: as text (so a `.js`, `.json`, `.yaml` or `.txt` can't carry an
 * address past it), as an image (its EXIF, XMP, comments and text chunks; an SVG's source in any encoding, gzipped
 * or not, and the images it embeds; through imageOpsecFindings), or not at all: only tests and fonts.
 */
export function gateKind(name: string): "text" | "image" | null {
  if (/\.test\.[cm]?[jt]sx?$/.test(name) || /\.(woff2?|ttf|otf)$/i.test(name)) return null;
  return /\.(png|jpe?g|gif|webp|avif|ico|svgz?)$/i.test(name) ? "image" : "text";
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return gateKind(name) ? [p] : [];
  });
}

// Audit pack-argus-handbook-58360036b3: the gate reads every text file, not four extensions.
// Audit pack-argus-handbook-6b1f2ffee8: and the metadata of every image, which can carry text too.
describe("gateKind", () => {
  it("reads every text source and image, and skips only tests and fonts", () => {
    for (const name of ["page.mdx", "a.md", "x.ts", "y.tsx", "route.js", "c.jsx", "data.json", "nav.yaml", "nav.yml", "snippet.txt", ".env.example", "globals.css"]) {
      expect(gateKind(name), name).toBe("text");
    }
    for (const name of ["logo.png", "photo.JPG", "a.jpeg", "b.gif", "c.webp", "d.avif", "favicon.ico", "icon.svg", "e.svgz"]) {
      expect(gateKind(name), name).toBe("image");
    }
    for (const name of ["docsOpsec.test.ts", "Nav.test.tsx", "font.woff2", "font.ttf"]) {
      expect(gateKind(name), name).toBeNull();
    }
  });
});

// Audit pack-argus-handbook-15e13bbb86: the gate covers web/public, and a moved tree can't empty it unnoticed.
describe("published trees", () => {
  it("include web/public, and every one exists", () => {
    expect(PUBLISHED.map((dir) => relative(ROOT, dir))).toContain(join("..", "public"));
    for (const dir of PUBLISHED) expect(existsSync(dir), dir).toBe(true);
    expect(files(join(ROOT, "..", "public")).some((file) => file.endsWith("site.webmanifest"))).toBe(true);
  });
});

describe("published docs opsec gate", () => {
  // Read inside the tests, so a missing secret in GitHub Actions fails them rather than the file's collection.
  let cached: string[] | undefined;
  const denylist = () => (cached ??= gateDenylist());
  it("has the private denylist when running in GitHub Actions", () => {
    const list = denylist();
    if (process.env.GITHUB_ACTIONS === "true" && process.env.DOCS_OPSEC_NO_SECRETS !== "true") expect(list.length).toBeGreaterThan(0);
  });
  for (const file of PUBLISHED.flatMap(files)) {
    it(relative(ROOT, file), () => {
      const findings =
        gateKind(file) === "image" ? imageOpsecFindings(file, readFileSync(file), denylist()) : opsecFindings(readFileSync(file, "utf8"), denylist());
      expect(findings).toEqual([]);
    });
  }
});

describe("imageOpsecFindings", () => {
  const chunk = (type: string, body: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    return Buffer.concat([length, Buffer.from(type, "latin1"), body, Buffer.alloc(4)]);
  };
  const png = (...chunks: Buffer[]) =>
    Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks, chunk("IEND", Buffer.alloc(0))]);
  const segment = (marker: number, body: string) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(Buffer.byteLength(body) + 2, 2);
    return Buffer.concat([head, Buffer.from(body)]);
  };
  const jpeg = (...segments: Buffer[]) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, Buffer.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);

  it("reads an SVG's source", () => {
    expect(imageOpsecFindings("a.svg", Buffer.from('<svg><text x="1">mount /mnt/tank</text></svg>'), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.svg", Buffer.from('<svg><text x="1">/data/models</text></svg>'), [])).toEqual([]);
  });

  it("reads a PNG's text chunks, compressed or not", () => {
    expect(imageOpsecFindings("a.png", png(chunk("tEXt", Buffer.from("Source\0/home/alice/shot.png"))), []).map((f) => f.rule)).toEqual(["home-path"]);
    const ztxt = Buffer.concat([Buffer.from("Comment\0\0"), deflateSync(Buffer.from("host 192.168.4.2"))]);
    expect(imageOpsecFindings("a.png", png(chunk("zTXt", ztxt)), []).map((f) => f.rule)).toEqual(["private-ip"]);
    const itxt = Buffer.concat([Buffer.from("XML:com.adobe.xmp\0\x01\0en\0\0"), deflateSync(Buffer.from("<x>someone@realmail.net</x>"))]);
    expect(imageOpsecFindings("a.png", png(chunk("iTXt", itxt)), []).map((f) => f.rule)).toEqual(["email"]);
    expect(imageOpsecFindings("a.png", png(chunk("tEXt", Buffer.from("Software\0a tool"))), [])).toEqual([]);
  });

  it("reads a JPEG's EXIF, XMP and comments, and the denylist", () => {
    expect(imageOpsecFindings("a.jpg", jpeg(segment(0xe1, "Exif\0\0 /Users/alice/Pictures")), []).map((f) => f.rule)).toEqual(["home-path"]);
    expect(imageOpsecFindings("a.jpg", jpeg(segment(0xfe, "shot on Secret-Box")), ["secret-box"]).map((f) => f.match)).toEqual(["denylist entry #1"]);
    expect(imageOpsecFindings("a.jpg", jpeg(segment(0xe0, "JFIF\0")), [])).toEqual([]);
  });

  // Audit pack-argus-handbook-dd4f7b619e: the ICC profile is zlib data, so it is inflated before it is read.
  it("reads a PNG's compressed ICC profile", () => {
    const iccp = Buffer.concat([Buffer.from("ICC Profile\0\0"), deflateSync(Buffer.from("desc made on /home/alice/box cprt"))]);
    expect(imageOpsecFindings("a.png", png(chunk("iCCP", iccp)), []).map((f) => f.rule)).toEqual(["home-path"]);
    const clean = Buffer.concat([Buffer.from("sRGB\0\0"), deflateSync(Buffer.from("desc sRGB IEC61966-2.1"))]);
    expect(imageOpsecFindings("a.png", png(chunk("iCCP", clean)), [])).toEqual([]);
  });

  // Audit pack-argus-handbook-d5998c37d0: an SVG in UTF-16 (with or without a BOM) or gzipped is decoded first.
  it("reads an SVG saved as UTF-16 or gzipped", () => {
    const source = '<svg><text x="1">mount /mnt/tank</text></svg>';
    const le = Buffer.from(source, "utf16le");
    const be = Buffer.from(le).swap16();
    for (const data of [le, be, Buffer.concat([Buffer.from([0xff, 0xfe]), le]), Buffer.concat([Buffer.from([0xfe, 0xff]), be])]) {
      expect(imageOpsecFindings("a.svg", data, []).map((f) => f.rule)).toEqual(["server-path"]);
    }
    expect(imageOpsecFindings("a.svgz", gzipSync(Buffer.from(source)), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.svg", gzipSync(Buffer.from(source)), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.svgz", gzipSync(Buffer.from("<svg/>")), [])).toEqual([]);
  });

  // Audit pack-argus-handbook-bd3311deca: the name does not choose the parser.
  it("reads a raster file by its bytes when the name says svg, and scans a non-XML svg", () => {
    const ztxt = Buffer.concat([Buffer.from("Comment\0\0"), deflateSync(Buffer.from("host 192.168.4.2"))]);
    expect(imageOpsecFindings("photo.svg", png(chunk("zTXt", ztxt)), []).map((f) => f.rule)).toEqual(["private-ip"]);
    const le = Buffer.from("XPComment C:\\Users\\alice", "utf16le");
    const head = Buffer.from([0xff, 0xe1, 0, 0]);
    head.writeUInt16BE(le.length + 8, 2);
    expect(imageOpsecFindings("photo.svg", jpeg(Buffer.concat([head, Buffer.from("Exif\0\0"), le])), []).map((f) => f.rule)).toEqual(["home-path"]);
    const riffChunk = (type: string, body: Buffer) => {
      const chunkHead = Buffer.alloc(8);
      chunkHead.write(type, 0, "latin1");
      chunkHead.writeUInt32LE(body.length, 4);
      return Buffer.concat([chunkHead, body, Buffer.alloc(body.length % 2)]);
    };
    const xmp = Buffer.from("C:\\Users\\alice", "utf16le");
    const body = Buffer.concat([Buffer.from("WEBP"), riffChunk("XMP ", xmp)]);
    const webp = Buffer.from("RIFF\0\0\0\0");
    webp.writeUInt32LE(body.length, 4);
    expect(imageOpsecFindings("photo.svg", Buffer.concat([webp, body]), []).map((f) => f.rule)).toEqual(["home-path"]);
    const note = Buffer.concat([Buffer.from("note "), Buffer.from("/home/alice/notes", "utf16le")]);
    expect(imageOpsecFindings("note.svg", note, []).map((f) => f.rule)).toEqual(["home-path"]);
  });

  // Audit pack-argus-handbook-624833a521: a raster image embedded in an SVG keeps its EXIF; it is decoded and read.
  it("reads the images an SVG embeds as data URIs", () => {
    const photo = jpeg(segment(0xe1, "Exif\0\0 /Users/alice/Pictures")).toString("base64");
    const svg = (href: string) => Buffer.from(`<svg><image href="${href}"/></svg>`);
    expect(imageOpsecFindings("a.svg", svg(`data:image/jpeg;base64,${photo}`), []).map((f) => f.rule)).toEqual(["home-path"]);
    const inner = Buffer.from("<svg><text>10.0.0.5</text></svg>").toString("base64");
    expect(imageOpsecFindings("a.svg", svg(`data:image/svg+xml;base64,${inner}`), []).map((f) => f.rule)).toEqual(["private-ip"]);
    const clean = jpeg(segment(0xe0, "JFIF\0")).toString("base64");
    expect(imageOpsecFindings("a.svg", svg(`data:image/jpeg;base64,${clean}`), [])).toEqual([]);
  });

  it("scans every printable run of a format it cannot parse", () => {
    expect(imageOpsecFindings("a.gif", Buffer.from("GIF89a\0\0comment /srv/host/x\0"), []).map((f) => f.rule)).toEqual(["server-path"]);
  });

  // Audit pack-argus-handbook-3759c4b043: EXIF XP* tags, a UNICODE UserComment and some XMP are UTF-16.
  it("reads UTF-16 metadata, little- or big-endian", () => {
    const le = Buffer.from("XPComment \\\\192.168.1.20\\share by C:\\Users\\alice", "utf16le");
    const be = Buffer.from(le).swap16();
    const exif = (text: Buffer) => {
      const head = Buffer.from([0xff, 0xe1, 0, 0]);
      head.writeUInt16BE(text.length + 8, 2);
      return Buffer.concat([head, Buffer.from("Exif\0\0"), text]);
    };
    for (const text of [le, be]) {
      expect(imageOpsecFindings("a.jpg", jpeg(exif(text)), []).map((f) => f.rule)).toEqual(["private-ip", "home-path"]);
      expect(imageOpsecFindings("a.png", png(chunk("eXIf", text)), []).map((f) => f.rule)).toEqual(["private-ip", "home-path"]);
      expect(imageOpsecFindings("a.gif", Buffer.concat([Buffer.from("GIF89a"), text]), []).map((f) => f.rule)).toEqual(["private-ip", "home-path"]);
    }
    expect(imageOpsecFindings("a.png", png(chunk("eXIf", Buffer.from("Software a tool", "utf16le"))), [])).toEqual([]);
  });

  // Audit pack-argus-handbook-e554f48823: no part of a PNG, JPEG or WebP goes unread.
  it("reads a PNG's private and other non-pixel chunks, and bytes after IEND", () => {
    expect(imageOpsecFindings("a.png", png(chunk("prVt", Buffer.from("path /home/alice/x"))), []).map((f) => f.rule)).toEqual(["home-path"]);
    expect(imageOpsecFindings("a.png", png(chunk("iCCP", Buffer.from("/mnt/tank profile\0\0"))), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.png", Buffer.concat([png(), Buffer.from("trailer 10.0.0.5")]), []).map((f) => f.rule)).toEqual(["private-ip"]);
  });

  it("reads a PNG that is truncated or has a chunk past the end as a whole file", () => {
    const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const long = Buffer.from([0, 0, 0x10, 0, 0x49, 0x44, 0x41, 0x54]); // IDAT claiming 4 KiB
    expect(imageOpsecFindings("a.png", Buffer.concat([head, long, Buffer.from(" /srv/host/x ")]), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.png", Buffer.concat([head, chunk("IDAT", Buffer.from(" 10.0.0.5 "))]), []).map((f) => f.rule)).toEqual(["private-ip"]);
  });

  // Audit pack-argus-handbook-a2cc88fe03: a file the parsers cannot follow still has its compressed text inflated.
  it("inflates compressed text in a malformed or truncated image", () => {
    const ztxt = chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0"), deflateSync(Buffer.from("host 192.168.4.2"))]));
    const badItxt = chunk("iTXt", Buffer.from("XML:com.adobe.xmp\0\x01\0en\0\0not zlib data"));
    expect(imageOpsecFindings("a.png", png(ztxt, badItxt), []).map((f) => f.rule)).toEqual(["private-ip"]);
    const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(imageOpsecFindings("a.png", Buffer.concat([head, ztxt]), []).map((f) => f.rule)).toEqual(["private-ip"]); // no IEND
    const cut = deflateSync(Buffer.from("made on /home/alice/box ".repeat(4)));
    const truncated = chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0"), cut.subarray(0, cut.length - 6)]));
    expect(imageOpsecFindings("a.png", png(truncated), []).map((f) => f.rule)).toContain("home-path");
    const svgz = gzipSync(Buffer.from('<svg><text x="1">mount /mnt/tank</text></svg>'));
    expect(imageOpsecFindings("a.svgz", svgz.subarray(0, svgz.length - 4), []).map((f) => f.rule)).toEqual(["server-path"]);
    expect(imageOpsecFindings("a.png", png(chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0"), deflateSync(Buffer.from("a tool"))])), badItxt), [])).toEqual([]);
  });

  it("reads a JPEG through its scans to EOI, and bytes after it", () => {
    const scan = Buffer.from([0xff, 0xda, 0, 2, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]);
    const later = Buffer.concat([Buffer.from([0xff, 0xd8]), scan, segment(0xfe, "late comment /home/alice"), Buffer.from([0xff, 0xd9])]);
    expect(imageOpsecFindings("a.jpg", later, []).map((f) => f.rule)).toEqual(["home-path"]);
    const appended = Buffer.concat([jpeg(), jpeg(segment(0xe1, "Exif\0\0 192.168.0.9"))]);
    expect(imageOpsecFindings("a.jpg", appended, []).map((f) => f.rule)).toEqual(["private-ip"]);
  });

  it("reads a malformed JPEG as a whole file", () => {
    const tiny = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]); // a segment length below 2
    expect(imageOpsecFindings("a.jpg", Buffer.concat([tiny, Buffer.from(" /mnt/tank ")]), []).map((f) => f.rule)).toEqual(["server-path"]);
    const stray = Buffer.from([0xff, 0xd8, 0x00]); // no marker where one belongs
    expect(imageOpsecFindings("a.jpg", Buffer.concat([stray, Buffer.from(" /mnt/tank ")]), []).map((f) => f.rule)).toEqual(["server-path"]);
    const noEoi = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xdb, "  /mnt/tank  ")]); // a table, never read as text
    expect(imageOpsecFindings("a.jpg", noEoi, []).map((f) => f.rule)).toEqual(["server-path"]);
  });

  it("reads a WebP's non-pixel chunks and what follows it, and a truncated one as a whole file", () => {
    const riffChunk = (type: string, body: Buffer) => {
      const head = Buffer.alloc(8);
      head.write(type, 0, "latin1");
      head.writeUInt32LE(body.length, 4);
      return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
    };
    const webp = (...chunks: Buffer[]) => {
      const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]);
      const head = Buffer.from("RIFF\0\0\0\0");
      head.writeUInt32LE(body.length, 4);
      return Buffer.concat([head, body]);
    };
    expect(imageOpsecFindings("a.webp", webp(riffChunk("XMP ", Buffer.from("<x>/home/alice</x>"))), []).map((f) => f.rule)).toEqual(["home-path"]);
    expect(imageOpsecFindings("a.webp", webp(riffChunk("prVt", Buffer.from("host 10.1.2.3"))), []).map((f) => f.rule)).toEqual(["private-ip"]);
    expect(imageOpsecFindings("a.webp", Buffer.concat([webp(), Buffer.from(" /srv/host/x ")]), []).map((f) => f.rule)).toEqual(["server-path"]);
    const truncated = webp(riffChunk("VP8 ", Buffer.from(" 10.1.2.3 ")));
    truncated.writeUInt32LE(4096, 16); // the VP8 chunk claims more than the file holds
    expect(imageOpsecFindings("a.webp", truncated, []).map((f) => f.rule)).toEqual(["private-ip"]);
    expect(imageOpsecFindings("a.webp", webp(riffChunk("XMP ", Buffer.from("<x>a tool</x>"))), [])).toEqual([]);
  });

  // Audit pack-argus-handbook-4a8aa9c10e: decompression has an output cap, and crossing it fails the gate.
  it("refuses an image whose compressed text inflates past the output cap", () => {
    const bomb = Buffer.alloc(4 * 1024 * 1024 + 64 * 1024, 0x41);
    const zlib = deflateSync(bomb);
    const gzip = gzipSync(bomb);
    expect(zlib.length).toBeLessThan(64 * 1024);
    expect(gzip.length).toBeLessThan(64 * 1024);
    expect(() => imageOpsecFindings("note.bin", zlib, [])).toThrow(/inflates past/);
    expect(() => imageOpsecFindings("a.svgz", gzip, [])).toThrow(/inflates past/);
    const ztxt = chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0"), zlib]));
    expect(() => imageOpsecFindings("a.png", png(ztxt), [])).toThrow(/inflates past/);
  });

  // Audit pack-argus-handbook-291937eb2e: a tail after a parsed image, and an embed past the depth cap, still inflate.
  it("inflates compressed text after the image ends, and inside an SVG nested past the depth cap", () => {
    const secret = deflateSync(Buffer.from("host 192.168.4.2"));
    expect(secret.includes(Buffer.from("192.168.4.2"))).toBe(false);
    expect(imageOpsecFindings("a.png", Buffer.concat([png(), secret]), []).map((f) => f.rule)).toEqual(["private-ip"]);
    expect(imageOpsecFindings("a.jpg", Buffer.concat([jpeg(), secret]), []).map((f) => f.rule)).toEqual(["private-ip"]);
    const riffChunk = (type: string, body: Buffer) => {
      const head = Buffer.alloc(8);
      head.write(type, 0, "latin1");
      head.writeUInt32LE(body.length, 4);
      return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
    };
    const body = Buffer.concat([Buffer.from("WEBP"), riffChunk("VP8 ", Buffer.from("pixels"))]);
    const webp = Buffer.from("RIFF\0\0\0\0");
    webp.writeUInt32LE(body.length, 4);
    expect(imageOpsecFindings("a.webp", Buffer.concat([webp, body, secret]), []).map((f) => f.rule)).toEqual(["private-ip"]);

    const ztxt = Buffer.concat([Buffer.from("Comment\0\0"), secret]);
    let svg: Buffer = Buffer.from(`<svg><image href="data:image/png;base64,${png(chunk("zTXt", ztxt)).toString("base64")}"/></svg>`);
    for (let i = 0; i < 4; i++) svg = Buffer.from(`<svg><image href="data:image/svg+xml;base64,${svg.toString("base64")}"/></svg>`);
    expect(svg.includes(Buffer.from("192.168.4.2"))).toBe(false);
    expect(imageOpsecFindings("a.svg", svg, []).map((f) => f.rule)).toEqual(["private-ip"]);
  });
});
