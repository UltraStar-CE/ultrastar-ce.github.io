'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../docs/download.js'), 'utf8');
const releasePage = 'https://github.com/UltraStar-CE/USCE/releases/latest';
const assetRoot = 'https://github.com/UltraStar-CE/USCE/releases/download/';

function release(version, names) {
  return {
    tag_name: 'v' + version,
    draft: false,
    prerelease: false,
    assets: names.map(name => ({
      name, state: 'uploaded', browser_download_url: assetRoot + 'v' + version + '/' + name,
    })),
  };
}

async function show(latest, navigator, fail = false) {
  const button = {
    href: releasePage,
    textContent: 'Latest release',
    addEventListener(event, handler) {
      assert.equal(event, 'click');
      this.click = handler;
    },
  };
  const details = {hidden: true, open: false};
  const list = {items: [], append(item) { this.items.push(item.link); }};
  const apt = {href: 'https://github.com/UltraStar-CE/apt#installation', textContent: 'Install via APT'};
  const nodes = {'latest-download': button, 'all-downloads': details, 'download-list': list, 'apt-install': apt,
    'flatpak-install': {href: './flatpak/'}};
  await vm.runInNewContext(script, {
    document: {
      getElementById: id => nodes[id],
      createElement: () => ({append(link) { this.link = link; }}),
    },
    navigator,
    fetch: async (url, options) => {
      assert.equal(url, 'https://api.github.com/repos/UltraStar-CE/USCE/releases/latest');
      assert.equal(options.credentials, 'omit');
      return {ok: !fail, json: async () => latest};
    },
  });
  return {button, details, links: list.items};
}

test('switches the Windows suggestion and every available link when the stable release changes', async () => {
  for (const version of ['2026.12.0', '2026.12.1']) {
    const stable = release(version, [
      `USCE-windows-installer-${version}.exe`, `USCE-windows-portable-${version}.zip`,
      `USCE-mac-ARM-${version}.dmg`, `USCE-linux-${version}.AppImage`, 'SHA256SUMS',
    ]);
    const page = await show(stable, {userAgent: 'Windows NT 10.0; Win64; x64'});
    assert.equal(page.button.href, stable.assets[0].browser_download_url);
    assert.equal(page.details.hidden, false);
    assert.deepEqual(page.links.map(link => link.href), stable.assets.slice(0, 4).map(asset => asset.browser_download_url));
  }
});

test('offers both Mac builds when the browser hides the architecture', async () => {
  const stable = release('2026.12.1', ['USCE-mac-ARM-2026.12.1.dmg', 'USCE-mac-x86-2026.12.1.dmg']);
  const mac = {userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'};
  const page = await show(stable, mac);
  assert.equal(page.button.href, '#all-downloads');
  page.button.click();
  assert.equal(page.details.open, true);
  assert.equal(page.links.length, 2);

  mac.userAgentData = {platform: 'macOS', getHighEntropyValues: async () => ({architecture: 'arm', bitness: '64'})};
  assert.equal((await show(stable, mac)).button.href, stable.assets[0].browser_download_url);
});

test('selects the appropriate Linux package when available', async () => {
  const stable = release('2026.12.1', [
    'USCE-linux-2026.12.1.AppImage', 'USCE-linux-deb-2026.12.1.deb',
    'USCE-linux-flatpak-x86_64-2026.12.1.flatpak', 'USCE-linux-flatpak-aarch64.flatpak',
    'USCE-linux-aarch64-2026.12.1.AppImage', 'USCE-linux-deb-arm64-2026.12.1.deb',
    'USCE-linux-binary-amd64-2026.12.1.tar.gz', 'USCE-linux-binary-arm64-2026.12.1.tar.gz',
  ]);
  for (const [userAgent, url] of [
    ['X11; Linux x86_64', stable.assets[0].browser_download_url],
    ['X11; Ubuntu/22.04; Linux x86_64', 'https://github.com/UltraStar-CE/apt#installation'],
    ['X11; Linux aarch64', './flatpak/'],
  ]) {
    const page = await show(stable, {userAgent});
    assert.equal(page.button.href, url);
    assert.deepEqual(page.links.map(link => link.href).sort(),
      stable.assets.map(asset => asset.browser_download_url).sort());
  }
  const arm = release('2026.12.1', ['USCE-linux-aarch64-2026.12.1.AppImage']);
  const fallback = await show(arm, {userAgent: 'X11; Linux aarch64'});
  assert.equal(fallback.button.href, arm.assets[0].browser_download_url);
});

test('leaves the release fallback for mobile and skips unavailable or off-site downloads', async () => {
  const stable = release('2026.12.1', [
    'USCE-mac-ARM-2026.12.1.dmg', 'USCE-mac-x86-2026.12.1.dmg', 'USCE-linux-2026.12.1.AppImage',
  ]);
  stable.assets[0].browser_download_url = 'https://example.invalid/file.dmg';
  stable.assets[1].state = 'starter';
  const phone = {userAgent: 'Mozilla/5.0 (Linux; Android 15)'};
  const page = await show(stable, phone);
  assert.equal(page.button.href, releasePage);
  assert.deepEqual(page.links.map(link => link.href), [stable.assets[2].browser_download_url]);
  assert.equal((await show(stable, phone, true)).details.hidden, true);
  assert.equal((await show({...stable, prerelease: true}, phone)).details.hidden, true);
  assert.equal((await show({...stable, draft: true}, phone)).details.hidden, true);
});
