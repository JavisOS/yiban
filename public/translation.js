(function () {
  'use strict';

  const directions = {
    'en-zh': { sourceLanguage: 'en', targetLanguage: 'zh' },
    'zh-en': { sourceLanguage: 'zh', targetLanguage: 'en' },
  };

  function languagePair(direction) {
    if (!Object.hasOwn(directions, direction)) throw new Error('请选择翻译方向。');
    return directions[direction];
  }

  async function availability(direction) {
    const pair = languagePair(direction);
    if (!window.Translator) return 'unsupported';
    try {
      return await window.Translator.availability(pair);
    } catch {
      return 'unavailable';
    }
  }

  async function translateLine(translator, line, signal) {
    if (!line.trim()) return line;
    const [, prefix, content, suffix] = line.match(/^([\t ]*(?:(?:#{1,6}|[-+*>]|\d+[.)])[\t ]+)?)(.*?)([\t ]*)$/s);
    if (!content) return line;

    let translated;
    if (content.length > 1800 && typeof translator.translateStreaming === 'function') {
      translated = '';
      for await (const chunk of translator.translateStreaming(content, { signal })) {
        translated += chunk;
      }
    } else {
      translated = await translator.translate(content, { signal });
    }

    if (!translated.trim()) throw new Error('浏览器没有返回译文。');
    return prefix + translated + suffix;
  }

  async function translate(text, direction, { onProgress, signal } = {}) {
    const pair = languagePair(direction);
    if (typeof text !== 'string' || !text.trim()) throw new Error('请先输入需要翻译的文字。');
    signal?.throwIfAborted();
    const engine = window.Translator;
    if (!engine) throw new Error('此浏览器没有内置翻译功能。请在最新版桌面 Chrome 中打开。');
    const permissions = document.permissionsPolicy || document.featurePolicy;
    if (permissions?.allowsFeature?.('translator') === false) {
      throw new Error('当前预览限制了内置翻译。请在桌面 Chrome 的独立标签页打开。');
    }

    let translator;
    try {
      // Start creation inside the translate button gesture so Chrome can download the model.
      translator = await engine.create({
        ...pair,
        signal,
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            if (!signal?.aborted && Number.isFinite(event.loaded)) {
              onProgress?.(Math.max(0, Math.min(1, event.loaded)));
            }
          });
        },
      });

      // Preserve newlines, Markdown list markers, and fenced code from copied replies.
      const parts = text.split(/(\r\n|\n|\r)/);
      let openFence = '';
      for (let index = 0; index < parts.length; index += 2) {
        signal?.throwIfAborted();
        const line = parts[index];
        const fence = line.match(/^[\t ]*(`{3,}|~{3,})([^\r\n]*)$/);
        if (openFence) {
          if (fence && fence[1].startsWith(openFence) && !fence[2].trim()) openFence = '';
        } else if (fence) {
          openFence = fence[1];
        } else {
          parts[index] = await translateLine(translator, line, signal);
        }
      }
      signal?.throwIfAborted();
      return parts.join('');
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError') throw error;
      if (error.name === 'NotAllowedError') {
        throw new Error('请点击「翻译」来启动语言包下载。', { cause: error });
      }
      if (error.name === 'QuotaExceededError') {
        throw new Error('这段文字超出了浏览器的单次翻译限制。请分段重试。', { cause: error });
      }
      const message = translator
        ? '浏览器暂时无法完成这段翻译。请重试，或将较长的内容分段翻译。'
        : '内置翻译暂时不可用。首次使用需要联网下载语言包，请在桌面 Chrome 中联网重试。';
      throw new Error(message, { cause: error });
    } finally {
      translator?.destroy?.();
    }
  }

  window.duoyuTranslate = { availability, translate };
})();
