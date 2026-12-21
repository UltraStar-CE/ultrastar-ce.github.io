(() => {
  const releaseApi = 'https://api.github.com/repos/UltraStar-CE/USCE/releases/latest';
  const releaseDownloads = 'https://github.com/UltraStar-CE/USCE/releases/download';

  function operatingSystem(ua, hints, touchPoints) {
    if (hints?.mobile || /Android|iPhone|iPad|iPod|CrOS/i.test(ua) ||
        (/Macintosh/i.test(ua) && touchPoints > 1)) return '';
    const platform = hints?.platform || ua;
    if (/Windows/i.test(platform)) return 'windows';
    if (/macOS|Macintosh/i.test(platform)) return 'mac';
    if (/Linux/i.test(platform)) return 'linux';
    return '';
  }

  function architecture(ua, os, hints) {
    const {architecture, bitness, wow64} = hints;
    if (wow64) return 'x64';
    if (bitness === '32') return '32';
    if (architecture === 'arm') {
      return bitness === '64' || os === 'mac' ? 'arm64' : '';
    }
    if (architecture === 'x86' && (bitness === '64' || os === 'mac')) return 'x64';
    if (/\b(arm64|aarch64)\b/i.test(ua)) return 'arm64';
    // macOS browsers can report "Intel" in the user agent on Apple Silicon.
    if (os !== 'mac' && /\b(Win64|WOW64|x86_64|amd64)\b/i.test(ua)) return 'x64';
    return '';
  }

  function publishedDownloads(release) {
    const version = /^v([0-9]{4}\.(?:[1-9]|1[0-2])\.[0-9]+)$/.exec(release.tag_name)?.[1];
    if (!version || release.prerelease || release.draft || !Array.isArray(release.assets)) return [];

    const packages = [
      ['windows', `USCE-windows-installer-${version}.exe`, 'Windows installer (x64)'],
      ['windows-portable', `USCE-windows-portable-${version}.zip`, 'Windows portable ZIP (x64)'],
      ['mac-arm', `USCE-mac-ARM-${version}.dmg`, 'macOS (Apple Silicon)'],
      ['mac-x86', `USCE-mac-x86-${version}.dmg`, 'macOS (Intel)'],
      ['appimage', `USCE-linux-${version}.AppImage`, 'Linux AppImage (x64)'],
      ['appimage-arm64', `USCE-linux-aarch64-${version}.AppImage`, 'Linux AppImage (ARM64)'],
      ['archive', `USCE-linux-binary-amd64-${version}.tar.gz`, 'Linux binary archive (amd64, Ubuntu 22.04)'],
      ['archive-arm64', `USCE-linux-binary-arm64-${version}.tar.gz`, 'Linux binary archive (ARM64, Ubuntu 24.04)'],
      ['deb', `USCE-linux-deb-${version}.deb`, 'Ubuntu 22.04 DEB (amd64)'],
      ['deb-arm64', `USCE-linux-deb-arm64-${version}.deb`, 'Ubuntu 24.04 DEB (ARM64)'],
      ['flatpak-x64', `USCE-linux-flatpak-x86_64-${version}.flatpak`, 'Linux Flatpak bundle (x86-64)'],
      ['flatpak-arm64', `USCE-linux-flatpak-aarch64-${version}.flatpak`, 'Linux Flatpak bundle (ARM64)'],
    ];
    const assets = new Map(release.assets.filter(asset => asset.state === 'uploaded')
      .map(asset => [asset.name, asset.browser_download_url]));
    return packages.flatMap(([id, name, label]) => {
      const candidates = id.startsWith('flatpak-') ? [name, name.replace(`-${version}.flatpak`, '.flatpak')] : [name];
      const found = candidates.find(candidate =>
        assets.get(candidate) === `${releaseDownloads}/${release.tag_name}/${candidate}`);
      return found ? [{id, label, url: assets.get(found)}] : [];
    });
  }

  function preferredDownloads(os, arch, ua) {
    if (os === 'windows' && arch === 'x64') {
      return ['windows'];
    }
    if (os === 'mac' && arch === 'arm64') {
      return ['mac-arm'];
    }
    if (os === 'mac' && arch === 'x64') {
      return ['mac-x86'];
    }
    if (os === 'linux' && arch === 'arm64') {
      return ['flatpak-arm64', 'appimage-arm64'];
    }
    if (os === 'linux' && arch === 'x64') {
      // The DEB is built for Ubuntu 22.04. A generic Ubuntu UA has no version.
      const options = ['appimage', 'flatpak-x64'];
      if (/\bUbuntu[ /]22\.04\b/i.test(ua)) options.unshift('deb');
      return options;
    }
    return [];
  }

  async function showDownloads() {
    const button = document.getElementById('latest-download');
    const allDownloads = document.getElementById('all-downloads');
    const downloadList = document.getElementById('download-list');
    const ua = navigator.userAgent;
    const clientHints = navigator.userAgentData;
    const os = operatingSystem(ua, clientHints, navigator.maxTouchPoints);

    try {
      const response = await fetch(releaseApi, {credentials: 'omit'});
      if (!response.ok) return;
      const downloads = publishedDownloads(await response.json());
      if (!downloads.length) return;
      for (const {label, url} of downloads) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = url;
        link.textContent = label;
        item.append(link);
        downloadList.append(item);
      }
      allDownloads.hidden = false;

      if (!os) return;
      const hints = await clientHints?.getHighEntropyValues?.(['architecture', 'bitness', 'wow64'])
        .catch(() => ({})) || {};
      const arch = architecture(ua, os, hints);
      const match = preferredDownloads(os, arch, ua)
        .map(id => downloads.find(asset => asset.id === id)).find(Boolean);
      if (match?.id === 'deb') {
        const apt = document.getElementById('apt-install');
        button.href = apt.href;
        button.textContent = apt.textContent;
      } else if (match?.id.startsWith('flatpak-')) {
        button.href = document.getElementById('flatpak-install').href;
        button.textContent = 'Install Flatpak';
      } else if (match) {
        button.href = match.url;
        button.textContent = `Download ${match.label}`;
      } else if (os === 'mac' && !arch && downloads.some(asset => asset.id.startsWith('mac-'))) {
        // Some browsers hide the CPU architecture on both kinds of Mac.
        button.href = '#all-downloads';
        button.textContent = 'Choose a Mac download';
        button.addEventListener('click', () => { allDownloads.open = true; });
      }
    } catch {
      // The original release link remains available when detection or the request fails.
    }
  }

  return showDownloads();
})();
