#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const inputPath = path.resolve(process.cwd(), process.argv[2] || "linkedin.html");
const outputPath = path.resolve(
  process.cwd(),
  process.argv[3] || `${inputPath.replace(/\.html$/, "")}-shortened.html`,
);

function stripTagBlocks(html, tagName) {
  const pairTagPattern = new RegExp(
    `<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`,
    "gi",
  );
  const selfClosingPattern = new RegExp(`<${tagName}\\b[^>]*\\/?>`, "gi");

  return html.replace(pairTagPattern, "").replace(selfClosingPattern, "");
}

function stripInlineStyles(html) {
  return html.replace(/\sstyle\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi, "");
}

function stripComments(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
}

function shortenHtml(html) {
  let result = html;

  for (const tagName of ["script", "svg", "video", "iframe", "img", "image"]) {
    result = stripTagBlocks(result, tagName);
  }

  result = stripInlineStyles(result);
  result = stripComments(result);

  return result;
}

try {
  const originalHtml = fs.readFileSync(inputPath, "utf8");
  const shortenedHtml = shortenHtml(originalHtml);

  fs.writeFileSync(outputPath, shortenedHtml, "utf8");

  console.log(`Created ${path.basename(outputPath)} from ${path.basename(inputPath)}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
