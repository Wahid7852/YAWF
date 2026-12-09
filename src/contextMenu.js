'use strict';

/**
 * Pure: builds the right-click menu template for Electron's 'context-menu' params.
 * Electron only fires that event when the page did not handle the click itself, so
 * WhatsApp's own message/chat menus are untouched. `actions` supplies the side effects.
 */
function buildTemplate(params, t, { replaceMisspelling, addToDictionary, copyLink, openLink }) {
  const items = [];
  if (params.isEditable && params.misspelledWord) {
    for (const s of (params.dictionarySuggestions || []).slice(0, 5)) {
      items.push({ label: s, click: () => replaceMisspelling(s) });
    }
    items.push({ label: t('ctx.addToDictionary'), click: () => addToDictionary(params.misspelledWord) });
    items.push({ type: 'separator' });
  }
  const f = params.editFlags || {};
  if (params.isEditable) items.push({ label: t('ctx.cut'), role: 'cut', enabled: !!f.canCut });
  if (params.isEditable || params.selectionText) items.push({ label: t('ctx.copy'), role: 'copy', enabled: !!f.canCopy });
  if (params.isEditable) {
    items.push({ label: t('ctx.paste'), role: 'paste', enabled: !!f.canPaste });
    items.push({ label: t('ctx.selectAll'), role: 'selectAll' });
  }
  if (/^https?:\/\//.test(params.linkURL || '')) {
    if (items.length) items.push({ type: 'separator' });
    items.push({ label: t('ctx.openLink'), click: () => openLink(params.linkURL) });
    items.push({ label: t('ctx.copyLink'), click: () => copyLink(params.linkURL) });
  }
  return items;
}

function attachContextMenu(win, t, { Menu, shell, clipboard }) {
  win.webContents.on('context-menu', (_e, params) => {
    const wc = win.webContents;
    const template = buildTemplate(params, t, {
      replaceMisspelling: (s) => wc.replaceMisspelling(s),
      addToDictionary: (w) => wc.session.addWordToSpellCheckerDictionary(w),
      copyLink: (u) => clipboard.writeText(u),
      openLink: (u) => shell.openExternal(u),
    });
    if (template.length) Menu.buildFromTemplate(template).popup({ window: win });
  });
}

module.exports = { buildTemplate, attachContextMenu };
