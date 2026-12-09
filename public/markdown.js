(() => {
  "use strict";

  const parser = window.markdownit?.({ html: false, breaks: true });
  if (parser) {
    const validateLink = parser.validateLink.bind(parser);
    parser.validateLink = (url) => /^(?:https?:\/\/|mailto:)/i.test(url) && validateLink(url);
    parser.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
      tokens[index].attrSet("target", "_blank");
      tokens[index].attrSet("rel", "noopener noreferrer");
      return renderer.renderToken(tokens, index, options);
    };
    parser.renderer.rules.image = (tokens, index, options, env, renderer) =>
      parser.utils.escapeHtml(renderer.renderInlineAsText(tokens[index].children, options, env));
    parser.renderer.rules.table_open = () => '<div class="markdown-table-scroll"><table>\n';
    parser.renderer.rules.table_close = () => "</table></div>\n";
    for (const cell of ["th_open", "td_open"]) {
      parser.renderer.rules[cell] = (tokens, index, options, _env, renderer) => {
        const token = tokens[index];
        const style = token.attrIndex("style");
        if (style >= 0) {
          const alignment = token.attrs[style][1].match(/^text-align:(left|center|right);?$/)?.[1];
          token.attrs.splice(style, 1);
          if (alignment) token.attrJoin("class", "markdown-align-" + alignment);
        }
        return renderer.renderToken(tokens, index, options);
      };
    }
  }

  const listMarker = /^([ \t]*(?:>[ \t]*)*)[–—](?=[ \t])/gm;
  const spacedStrong = /(?<!\*)\*\*(?:[ \t][^*\r\n]+|[^*\r\n]+[ \t])\*\*(?!\*)/;
  const codeOrStrong = /(?<![\x60\\])(\x60+)(?!\x60)[^\r\n]*?(?<!\x60)\1(?!\x60)|(?<![\\*])\*\*(?!\*)([^*\r\n]+)\*\*(?!\*)/g;

  function repairTranslation(text) {
    if (!parser || (!text.match(listMarker) && !spacedStrong.test(text))) return text;

    // Repair misplaced spaces and typographic list markers from translation
    // without changing fenced or indented code in the saved message.
    const codeBlocks = parser.parse(text, {})
      .filter((token) => token.type === "fence" || token.type === "code_block")
      .map((token) => token.map);
    const lines = text.split(/(\r\n|\n|\r)/);
    let block = 0;
    for (let index = 0; index < lines.length; index += 2) {
      const line = index / 2;
      while (codeBlocks[block]?.[1] <= line) block++;
      if (codeBlocks[block]?.[0] <= line) continue;
      lines[index] = lines[index]
        .replace(listMarker, "$1-")
        .replace(codeOrStrong, (match, _ticks, label) => {
          if (!label?.trim() || label === label.trim()) return match;
          const [, before, content, after] = label.match(/^([ \t]*)(.*?)([ \t]*)$/s);
          return before + "**" + content + "**" + after;
        });
    }
    return lines.join("");
  }

  function render(element, text) {
    if (parser) {
      element.innerHTML = parser.render(text);
      element.classList.add("message-markdown");
    } else {
      element.textContent = text;
    }
  }

  function previewText(text) {
    const excerpt = text.slice(0, 600);
    return excerpt.replace(/\s+/g, " ").trim().replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+)+/, "")
      .replace(/\*\*([^*\r\n]+)\*\*/g, "$1")
      .replace(/\x60([^\x60\r\n]+)\x60/g, "$1");
  }

  window.yibanMarkdown = { render, repairTranslation, previewText };
})();
