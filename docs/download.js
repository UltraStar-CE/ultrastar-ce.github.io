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

  function downloads(os, arch, ua, version) {
    if (os === 'windows' && arch === 'x64') {
      return [[`USCE-windows-installer-${version}.exe`, 'Download for Windows']];
    }
    if (os === 'mac' && arch === 'arm64') {
      return [[`USCE-mac-ARM-${version}.dmg`, 'Download for Apple Silicon']];
    }
    if (os === 'mac' && arch === 'x64') {
      return [[`USCE-mac-x86-${version}.dmg`, 'Download for Intel Mac']];
    }
    if (os === 'linux' && arch === 'arm64') {
      return [['USCE-linux-flatpak-aarch64.flatpak', 'Download ARM64 Flatpak']];
    }
    if (os === 'linux' && arch === 'x64') {
      const options = [
        [`USCE-linux-${version}.AppImage`, 'Download Linux AppImage'],
        ['USCE-linux-flatpak-x86_64.flatpak', 'Download x86-64 Flatpak'],
      ];
      // The DEB is built for Ubuntu 22.04. A generic Ubuntu UA has no version.
      if (/\bUbuntu[ /]22\.04\b/i.test(ua)) {
        options.unshift([`USCE-linux-deb-${version}.deb`, 'Download Ubuntu 22.04 DEB']);
      }
      return options;
    }
    return [];
  }

  async function suggestDownload() {
    const button = document.getElementById('latest-download');
    const allDownloads = document.getElementById('all-downloads');
    const ua = navigator.userAgent;
    const clientHints = navigator.userAgentData;
    const os = operatingSystem(ua, clientHints, navigator.maxTouchPoints);
    if (!os) return;

    try {
      const hints = await clientHints?.getHighEntropyValues?.(['architecture', 'bitness', 'wow64'])
        .catch(() => ({})) || {};
      const arch = architecture(ua, os, hints);
      if (arch !== 'x64' && arch !== 'arm64') return;

      const response = await fetch(releaseApi, {credentials: 'omit'});
      if (!response.ok) return;
      const release = await response.json();
      const version = /^v([0-9]{4}\.(?:[1-9]|1[0-2])\.[0-9]+)$/.exec(release.tag_name)?.[1];
      if (!version || release.prerelease || release.draft || !Array.isArray(release.assets)) return;

      const assets = new Set(release.assets.filter(asset => asset.state === 'uploaded').map(asset => asset.name));
      const match = downloads(os, arch, ua, version).find(([name]) => assets.has(name));
      if (!match) return;
      const [name, label] = match;
      button.href = `${releaseDownloads}/v${version}/${name}`;
      button.textContent = label;
      allDownloads.hidden = false;
    } catch {
      // The original release link remains available when detection or the request fails.
    }
  }

  suggestDownload();
})();
